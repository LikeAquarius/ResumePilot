// 纯离线。用模拟控件检验省市联动与脱敏诊断，禁止访问真实招聘网站。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const dir = path.dirname(
  path.join(root, JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'))).options_page)
);
async function run() {
  const { compile, blank } = await import(pathToFileURL(path.join(dir, 'src/data.js')));
  const browser = await chromium.launch({ channel: 'chromium', headless: true });
  try {
    const p = await browser.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' })
    );
    await p.goto('https://wecruit.hotjob.cn/private-path?secret=never-export');
    for (const file of ['controls', 'engine'])
      await p.addScriptTag({ path: path.join(dir, 'src/' + file + '.js') });
    const resume = blank();
    const ordinary = {
      ethnicity: '民族甲',
      marital: '未婚',
      politics: '群众',
      origin: '广东省深圳市',
      hukou: '测试地',
      address: '测试路',
      height: '160',
      weight: '60',
      idType: '身份证',
    };
    Object.assign(resume.base, ordinary, { idNumber: 'TEST-ID-123' });
    for (const [key, value] of Object.entries(ordinary)) {
      const item = compile(resume).entries.find((x) => x.key === key && x.k === 'base');
      assert.equal(item.value, value);
      assert.equal(item.sensitive, false);
    }
    for (const [idType, idNumber] of [
      ['身份证', 'TEST-ID-123'],
      ['', 'TEST-ID-123'],
      ['其他', 'TEST-ID-123'],
      ['护照', '00000000000000000X'],
      ['护照', '000000000000000'],
    ]) {
      Object.assign(resume.base, { idType, idNumber });
      assert(!JSON.stringify(compile(resume)).includes(idNumber));
      assert.equal(compile(resume, true).entries.find((x) => x.key === 'idNumber').value, idNumber);
      assert(!JSON.stringify(compile(resume)).includes(idNumber));
    }
    resume.base = {};
    resume.base.origin = '广东省深圳市';
    const scan = (allow = false) =>
      p.evaluate((d) => globalThis.resumePilot('scan', d), compile(resume, allow));
    const diag = () => p.evaluate((d) => globalThis.resumePilot('diagnose', d), compile(blank()));
    const province =
      '<select id="province"><option value="">请选择</option><option>广东省</option><option>江苏省</option></select>';
    const city = '<select id="city"><option value="">请选择</option><option>深圳市</option></select>';
    const box = (child) => '<div class="form-item"><label>籍贯 *</label>' + province + child + '</div>';
    const disabled = '<select disabled id="city"><option value="">待加载</option></select>';
    const check = async () => {
      const result = await scan();
      assert.equal(result.rows.filter((r) => r.state === 'filled').length, 2, JSON.stringify(result));
      assert.equal(await p.inputValue('#city'), '深圳市');
    };
    for (const delay of [0, 180]) {
      await p.setContent(box(disabled));
      await p.evaluate(
        ({ city, delay }) => {
          document.querySelector('#province').onchange = () => {
            const replace = () => (document.querySelector('#city').outerHTML = city);
            if (delay) setTimeout(replace, delay);
            else replace();
          };
        },
        { city, delay }
      );
      assert.equal((await diag()).fields[0].private, false);
      assert.equal(await p.inputValue('#province'), '');
      await check();
      const status = () => p.evaluate(() => globalThis.resumePilot('status'));
      const before = await status();
      await diag();
      assert.deepEqual(await status(), before);
      assert.equal((await scan()).rows.filter((x) => x.state === 'kept').length, 2);
    }
    await p.setContent(box('').replace('请选择', '请选择省份'));
    await p.evaluate(
      (html) =>
        (document.querySelector('#province').onchange = () => {
          setTimeout(() => document.querySelector('.form-item').insertAdjacentHTML('beforeend', html), 110);
        }),
      city
    );
    resume.base.origin = '广东深圳';
    await check();
    await p.setContent(box(city));
    resume.base.origin = '广东省深圳';
    await check();
    resume.base.origin = '广东省深圳市';
    resume.base.location = '广东省深圳市';
    await p.setContent(box(city).replace('籍贯', '期望城市'));
    assert.equal((await scan(false)).rows.filter((r) => r.state === 'filled').length, 2);
    assert.equal(await p.inputValue('#city'), '深圳市');
    await p.setContent(box(disabled));
    await p.evaluate(
      (html) =>
        (document.querySelector('#province').onchange = () => {
          document.querySelector('.form-item').outerHTML = html;
          document.querySelector('#province').value = '广东省';
        }),
      box(city)
    );
    await check();
    await p.setContent(box(city));
    await p.selectOption('#province', '江苏省');
    await scan();
    assert.equal(await p.inputValue('#city'), '');
    await p.setContent(box(disabled));
    await p.evaluate(
      (html) =>
        (document.querySelector('#province').onchange = () => {
          document.querySelector('.form-item').outerHTML = html + html;
          for (const n of document.querySelectorAll('#province')) n.value = '广东省';
        }),
      box(city)
    );
    await scan();
    assert.deepEqual(await p.locator('#city').evaluateAll((nodes) => nodes.map((n) => n.value)), ['', '']);
    console.log('通过：即时和延迟替换、整行重绘、重复地区防误填、已有省份、籍贯免勾选');
    const combo = (id) =>
      '<div class="ant-select"><div role="combobox" class="ant-select-selection" aria-controls="' +
      id +
      '"><span class="ant-select-selection__placeholder">请选择</span><input class="ant-select-search__field" style="opacity:0"></div></div>';
    await p.setContent(
      '<form><div><div>籍贯*</div><div>' +
        combo('p') +
        combo('c') +
        '</div></div><button>提交</button></form><div role="listbox"><div role="option">广东省</div></div><input type=password value="never-export"><input readonly aria-label="secret-class" value="never-export">'
    );
    await p.evaluate(() => {
      window.actions = [];
      document.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        actions.push('submit');
      };
      document.querySelector('[role=option]').onclick = () => actions.push('wrong');
      const init = (id, text) => {
        const node = document.querySelector('[aria-controls=' + id + ']');
        node.onmousedown = () => {
          actions.push('open-' + id);
          const menu = document.createElement('ul');
          menu.className = 'ant-select-dropdown-menu';
          menu.id = id;
          document.body.append(menu);
          const input = node.querySelector('input');
          function show() {
            menu.innerHTML = '<li role="option" class="ant-select-dropdown-menu-item">' + text + '</li>';
            menu.firstChild.onclick = () => {
              actions.push('choose-' + id);
              node.innerHTML = '<span class="ant-select-selection-selected-value">' + text + '</span>';
              menu.remove();
              if (id === 'p') {
                const old = document.querySelector('[aria-controls=c]');
                old.parentElement.classList.add('ant-select-disabled');
                setTimeout(() => {
                  old.parentElement.classList.remove('ant-select-disabled');
                  old.outerHTML = old.outerHTML;
                  init('c', '深圳市');
                }, 145);
              }
            };
          }
          if (id === 'p') show();
          else {
            menu.innerHTML = '<li>按名称查找</li>';
            input.oninput = () => {
              if (input.value === text) setTimeout(show, 80);
            };
          }
        };
      };
      init('p', '广东省');
    });
    const metadata = await diag();
    assert.equal(metadata.site, 'Hotjob');
    assert.deepEqual(
      metadata.fields.slice(0, 2).map((x) => x.level),
      ['省', '市']
    );
    assert.doesNotMatch(
      JSON.stringify(metadata),
      /secret|private-path|never-export|广东|深圳|wecruit|hotjob.cn/i
    );
    assert.deepEqual(await p.evaluate(() => actions), []);
    const report = await scan();
    assert.deepEqual(
      await p.evaluate(() => actions),
      ['open-p', 'choose-p', 'open-c', 'choose-c'],
      JSON.stringify(report)
    );
    assert.equal(report.rows.filter((r) => r.state === 'filled').length, 2);
    assert.doesNotMatch(JSON.stringify(await diag()), /secret|never-export|广东|深圳/);
    assert.deepEqual(errors, []);
    console.log('通过：模拟 Hotjob 组合框、搜索后选择、忽略无关菜单、未提交、脱敏报告与撤销记录隔离');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
