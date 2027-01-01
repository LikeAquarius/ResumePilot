// 独立临时扩展与离线虚构表单。仅临时清单授予测试域名权限。
const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-control-'));
  for (const name of [
    'src',
    'tools/test-icons',
    'assets',
    'vendor',
    'popup.html',
    'desk.html',
    'editor.html',
    'demo.html',
    'panel.html',
  ])
    fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
  assert(!manifest.host_permissions);
  assert.equal(manifest.name, 'ResumePilot_test');
  fs.writeFileSync(
    path.join(dir, 'manifest.json'),
    JSON.stringify({ ...manifest, host_permissions: ['https://*.example.test/*'] })
  );
  const ctx = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  try {
    ctx.setDefaultTimeout(8500);
    const p = await ctx.newPage(),
      errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
    const base =
      new URL(sw.url()).origin === 'null'
        ? 'chrome-extension://' + new URL(sw.url()).host + '/'
        : new URL(sw.url()).origin + '/';
    await p.goto(base + 'editor.html');
    await p.locator('#nav button').first().waitFor();
    await p.evaluate(async () => {
      const { blank } = await import('./src/data.js');
      const r = blank();
      Object.assign(r.base, {
        name: '示例',
        gender: '女',
        birth: '2001-04-18',
        city: '广东省深圳市',
        email: 'qa@example.test',
        target: '工程',
        idType: '身份证',
        idNumber: 'TEST-ID',
      });
      await chrome.storage.local.set({ resume: r });
    });

    const job = await ctx.newPage();
    await job.route('**/*', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html><meta charset=utf-8>' })
    );
    await job.goto('https://one.example.test/apply#/form');
    await job.bringToFront();
    await p.goto(base + 'panel.html');
    await p.waitForSelector('#profilePicker option', { state: 'attached' });
    const fixture = async (extra = '') =>
      job.setContent(`<form onsubmit="event.preventDefault();window.submits++">
      <label>姓名<input id="nm"></label>
      <label>性别<input id="g" readonly role="combobox" aria-controls="menu"></label>
      <div role=listbox id=menu hidden><div role=option>男</div><div role=option>女</div></div>
      ${extra}
      <label>邮箱<input id="mail"></label>
      <label>身份证号<input id="idno"></label>
      <button type=submit>提交</button>
    </form><script>
    window.submits=0;window.hits=[];
    for(const [i,d] of [['g','menu'],['dob','dates'],['province','provinces'],['city','cities']]){
      const input=document.getElementById(i),list=document.getElementById(d);
      if(!input) continue;
      input.onclick=event=>{if(event.isTrusted){hits.push(i);list.hidden=false;}};
      list.onclick=event=>{
        if(!event.isTrusted || event.target===list) return;
        input.value=event.target.title || event.target.textContent;
        list.hidden=true;
        if(i==='province') setTimeout(()=>{document.querySelector('#city').disabled=false},120);
      };
    }
    </script>`);
    const run = async (mode) => {
      await p.selectOption('#mode', mode);
      await p.click('#fill');
      await p.waitForSelector('#fill:enabled');
      console.log(mode, await p.innerText('#notice'), await p.innerText('#controlLog'));
      assert.equal(await job.inputValue('#idno'), '');
      assert.equal(await job.evaluate(() => window.submits), 0);
    };
    await fixture();
    await run('normal');
    assert.equal(await job.inputValue('#g'), '');
    assert.equal(await job.inputValue('#nm'), '示例');
    await run('hybrid');
    assert.equal(await job.inputValue('#g'), '女');
    assert.match(await p.innerText('#controlLog'), /浏览器点击 2 次/);
    await fixture(
      '<label>出生日期<input id=dob readonly></label><div hidden class="ant-picker-dropdown" id=dates><table><tr><td title="2001-04-18">18</td></tr></table></div><div class=form-item><span class=label>现居住地</span><input readonly role=combobox id=province aria-controls=provinces><input readonly disabled role=combobox id=city aria-controls=cities></div><div hidden role=listbox id=provinces><div role=option>广东省</div></div><div hidden role=listbox id=cities><div role=option>深圳市</div></div>'
    );
    await run('browser');
    assert.equal(await job.inputValue('#dob'), '2001-04-18');
    assert.equal(await job.inputValue('#province'), '广东省');
    assert.equal(await job.inputValue('#city'), '深圳市');
    await fixture(
      '<div class=form-item><span class=label>现居住地</span><select><option selected>广东省</option></select><input id=searchCity role=combobox aria-controls=cityList></div><div id=cityList role=listbox hidden><div role=option>深圳市</div></div>'
    );
    await job.evaluate(() => {
      const input = document.querySelector('#searchCity'),
        list = document.querySelector('#cityList');
      input.oninput = (event) => {
        if (event.isTrusted && input.value === '深圳市') list.hidden = false;
      };
      list.onclick = (event) => {
        if (!event.isTrusted) return;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        list.hidden = true;
        input.dataset.selected = 'true';
      };
    });
    await run('browser');
    assert.equal(await job.getAttribute('#searchCity', 'data-selected'), 'true');
    console.log('通过：搜索框只对可信输入显示选项，点击后确认选择');
    await fixture('<button style="position:fixed;inset:0;z-index:80" type="submit">遮挡按钮</button>');
    await run('browser');
    assert.equal(await job.inputValue('#g'), '');
    assert.deepEqual(await job.evaluate(() => window.hits), []);
    await fixture();
    await job.evaluate(() => {
      document.getElementById('g').onclick = () => {
        window.waiting = true;
      };
    });
    await p.click('#fill');
    await job.waitForFunction(() => window.waiting);
    await p.bringToFront();
    await p.waitForSelector('#fill:enabled');
    await job.bringToFront();
    await p.waitForTimeout(1400);
    assert.equal(await job.inputValue('#mail'), '');
    assert.equal(
      await p.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const status = await chrome.runtime.sendMessage({
          channel: 'resume-control',
          op: 'status',
          tabId: tab.id,
        });
        return status.running;
      }),
      false
    );
    console.log('通过：遮挡按钮不误点，切换标签停止');
    await fixture();
    await p.selectOption('#mode', 'hybrid');
    await p.click('#fill');
    await job.waitForFunction(() => document.getElementById('nm').value);
    await p.click('#pause');
    await p.getByText('继续', { exact: true }).waitFor();
    await p.waitForTimeout(1400);
    assert.equal(await job.inputValue('#mail'), '');
    await p.click('#pause');
    await p.waitForSelector('#fill:enabled');
    assert.equal(await job.inputValue('#g'), '女');
    await fixture();
    await p.click('#fill');
    await job.waitForFunction(() => document.getElementById('nm').value);
    await p.click('#stop');
    await p.waitForSelector('#fill:enabled');
    assert.equal(await job.inputValue('#mail'), '');
    await p.click('#undo');
    await job.waitForFunction(() => !document.getElementById('nm').value);
    assert.deepEqual(errors, []);
    console.log('通过：浏览器可信事件、混合重试、日期、省市联动、暂停继续、停止撤销及禁止提交');
    await job.setContent(
      '<label>简历上传<input type=file hidden accept=".pdf" id=attachment></label><label>照片<input type=file id=photo></label>'
    );
    await p.click('#attachments summary');
    await p.setViewportSize({ width: 320, height: 700 });
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      '窄侧栏不应横向溢出'
    );
    await p.setInputFiles('#pickFile', {
      name: '示例.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-FIXTURE'),
    });
    await p.locator('#fileList span').waitFor();
    await p.reload();
    await p.waitForSelector('#profilePicker option', { state: 'attached' });
    await p.click('#attachments summary');
    const send = p.getByRole('button', { name: '上传', exact: true });
    await send.click();
    await p.locator('dialog[open]').waitFor();
    assert.match(await p.innerText('#detail'), /one.example.test.*示例.pdf/);
    await p.click('button[value=cancel]');
    const count = () => job.locator('#attachment').evaluate((input) => input.files.length);
    assert.equal(await count(), 0);
    await send.click();
    await p.locator('dialog[open]').waitFor();
    await job.locator('#attachment').evaluate((input) => input.replaceWith(input.cloneNode()));
    await p.click('#accept');
    await p.locator('#fileNotice').filter({ hasText: '控件已变化' }).waitFor();
    assert.equal(await count(), 0);
    await send.click();
    await p.click('#accept');
    await p.locator('#fileNotice').filter({ hasText: '已交给网页' }).waitFor();
    assert.equal(await count(), 1);
    assert.equal(await job.locator('#photo').evaluate((input) => input.files.length), 0);
    assert.equal(await job.locator('#attachment').evaluate((input) => input.files[0].text()), '%PDF-FIXTURE');
    await send.click();
    await p.locator('#fileNotice').filter({ hasText: '未覆盖' }).waitFor();
    await p.locator('#fileList button').last().click();
    await p.click('#accept');
    await p.locator('#fileList span').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log('通过：附件本地持久化、取消、目标更换拦截、单次授权、保留文件与删除');
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
