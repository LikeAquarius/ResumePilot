// 独立临时扩展与离线虚构表单。仅临时清单授予测试域名权限。
const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-desk-'));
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
    ctx.setDefaultTimeout(5000);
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
        origin: '测试地区',
        email: 'qa@example.test',
        target: '工程',
        idType: '身份证',
        idNumber: 'TEST-ID',
      });
      await chrome.storage.local.set({ resume: r });
    });
    await p.goto(base + 'desk.html#profiles');
    await p.getByPlaceholder('输入新简历名称').fill('研发版');
    await p.getByText('新建简历', { exact: true }).click();
    await p.getByText('研发版', { exact: true }).waitFor();
    assert.deepEqual(
      await p.evaluate(async () => {
        const d = await import('./src/workspace.js'),
          lib = await d.library(),
          item = d.active(lib),
          copy = structuredClone(item.data);
        const before = [copy.base.name, !!copy.base.target];
        copy.base.name = '共享姓名';
        copy.base.target = '新方向';
        await d.saveEditor(item.id, copy, item.data, false);
        await d.editLibrary('override', item.id, { own: ['name'] });
        const own = d.active(await d.library()),
          next = structuredClone(own.data);
        next.base.name = '独立姓名';
        await d.saveEditor(item.id, next, own.data, false);
        await d.editLibrary('switch', 'main');
        const main = d.active(await d.library());
        let rejected = false;
        try {
          await d.saveEditor(item.id, copy, item.data, false);
        } catch {
          rejected = true;
        }
        await d.editLibrary('switch', item.id);
        const reload = d.active(await d.library());
        return [
          ...before,
          main.data.base.name,
          main.data.base.target,
          reload.data.base.name,
          reload.data.base.target,
          rejected,
        ];
      }),
      ['示例', false, '共享姓名', '工程', '独立姓名', '新方向', true]
    );
    console.log('通过：旧资料迁移、共享字段、独立覆盖和防止跨简历保存');
    const job = await ctx.newPage();
    await job.route('**/*', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><meta charset=utf-8><h1 class="job-title">测试岗位</h1><div class=company-name>示例公司</div><h2>个人信息</h2><label>姓名<input id=nm></label><label>家乡<input id=home></label><label>身份证号<input id=doc></label>',
      })
    );
    await job.goto('https://one.example.test/job?jobId=5&secret=hidden');
    await job.bringToFront();
    await p.goto(base + 'panel.html');
    await p.locator('#profilePicker option').first().waitFor({ state: 'attached' });
    assert.equal(await p.getAttribute('#pin', 'aria-pressed'), 'true');
    await p.click('#fill');
    await p.locator('#tracked button').waitFor();
    assert.equal(await job.inputValue('#nm'), '独立姓名');
    assert.equal(await job.inputValue('#home'), '');
    assert.equal(await job.inputValue('#doc'), '');
    await p.getByText('需处理').click();
    const home = p.locator('.row').filter({ hasText: '家乡' });
    await home.getByText('定位').click();
    await home.getByText('指定').click();
    await p.locator('.choose select').first().selectOption('base.0.origin');
    assert(await p.locator('.memory input').isChecked());
    await p.getByText('预览', { exact: true }).click();
    await p.click('#accept');
    await p.getByText(/已记住字段/).waitFor();
    assert.equal(await job.inputValue('#home'), '测试地区');
    const rules = await p.evaluate(async () => (await chrome.storage.local.get('rules')).rules);
    assert.equal(rules[0].host, 'one.example.test');
    assert(!JSON.stringify(rules).includes('测试地区'));
    await job.fill('#home', '');
    await p.click('#fill');
    await job.waitForFunction(() => document.querySelector('#home').value === '测试地区');
    await p.waitForFunction(() => !document.querySelector('#fill').disabled);
    await p.locator('#tracked button').click();
    await p.click('#accept');
    await p
      .locator('#tracked')
      .getByText(/已投递/)
      .waitFor();
    await p.check('#includePrivate');
    await job.goto('https://two.example.test/job');
    await p.waitForFunction(() => !document.querySelector('#includePrivate').checked);
    await p.click('#fill');
    await p.waitForFunction(() => !document.querySelector('#fill').disabled);
    assert.equal(await job.inputValue('#home'), '');
    assert.equal(await job.inputValue('#doc'), '');
    await p.goto(base + 'desk.html#jobs');
    await p.locator('.entry').first().waitFor();
    const list = await p.evaluate(async () => (await chrome.storage.local.get('jobs')).jobs);
    assert.equal(list.length, 1);
    assert.equal(list[0].status, '已投递');
    assert(!list[0].url.includes('secret'));
    const dl = p.waitForEvent('download');
    await p.getByText('导出 Excel').click();
    const saved = await (await dl).path();
    assert.equal(fs.readFileSync(saved).subarray(0, 2).toString(), 'PK');
    console.log('通过：侧栏、切页撤销授权、记忆按站点隔离、定位、投递去重及 Excel');
    await p.goto(base + 'desk.html#backups');
    await p.locator('input[type=password]').waitFor();
    assert.deepEqual(
      await p.evaluate(async () => {
        const d = await import('./src/workspace.js'),
          b = await import('./src/backup.js');
        const raw = await d.archive(),
          encrypted = await b.encode(raw, 'local-test-123'),
          blob = new Blob([encrypted]);
        let failed = false;
        try {
          await b.decode(blob, 'wrong');
        } catch {
          failed = true;
        }
        const before = await b.decode(blob, 'local-test-123');
        await d.removeRule(before.values.rules[0].id);
        await d.restoreBackup(before);
        return [
          !encrypted.includes('TEST-ID'),
          failed,
          (await d.getRules()).length,
          (await d.jobs()).length,
          (await d.library()).items.length,
        ];
      }),
      [true, true, 1, 1, 2]
    );
    assert.deepEqual(errors, []);
    console.log('通过：加密导出、错误密码、简历库、学习规则和投递记录恢复');
  } finally {
    await ctx.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
