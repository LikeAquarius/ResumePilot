// 可选开发测试。只使用临时用户目录和环回地址，不读取日常浏览器资料。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
const original = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const variant = original.action.default_popup.startsWith('正式版/') ? 'legacy' : original.name;
assert(['ResumePilot · 简历领航员', '正式版', 'ResumePilot_test'].includes(original.name));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rp-test-'));
const profile = path.join(temp, 'profile');
const testBuild = path.join(temp, 'extension');
const fixture =
  '<!doctype html><meta charset="utf-8"><title>网申测试</title>' +
  '<label>真实姓名<input id="real"></label><label>联系电话<input id="phone"></label>' +
  '<label>邮箱<input id="email" value="old@example.com"></label>' +
  '<label>个人作品链接<input id="portfolio"></label><label>接受出差<input type="checkbox" id="travel"></label>' +
  '<label>我同意协议<input type="checkbox" id="agree"></label>' +
  '<label>姓名<input type="password"></label><label>验证码<input name="mobile"></label>' +
  '<label>紧急联系人姓名<input name="name"></label><label>手机号码<input hidden></label>' +
  '<label>编号<input id="other"></label><label>自我评价<textarea maxlength="4"></textarea></label>' +
  '<label>主管联系方式<input type="tel" id="bossPhone" name="mobilePhone" required></label>' +
  '<fieldset><legend>项目经历</legend><label>项目名称<input id="project"></label></fieldset>' +
  '<fieldset><legend>紧急联系人</legend><label>姓名<input id="contact"></label><label>手机<input type="tel" id="relative"></label></fieldset>' +
  '<label>备用邮箱<input type="email" id="extra"></label><input autocomplete="one-time-code" name="phone">';
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' });
  res.end(fixture);
});
let browser;
async function start(dir) {
  browser = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1200, height: 870 },
    args: ['--disable-extensions-except=' + dir, '--load-extension=' + dir],
  });
  browser.setDefaultTimeout(5500);
  const page = await browser.newPage();
  await page.goto('chrome://extensions');
  const item = page.locator('extensions-item').filter({ hasText: original.name }).first();
  const base = new URL(
    '.',
    'chrome-extension://' + (await item.getAttribute('id')) + '/' + original.action.default_popup
  ).href;
  return { page, base };
}
async function run() {
  console.log('测试目标', variant);
  assert.deepEqual(original.permissions, [
    'activeTab',
    'scripting',
    'storage',
    'sidePanel',
    ...(variant === 'ResumePilot_test' ? ['debugger'] : []),
  ]);
  assert(!original.host_permissions);
  let { page, base } = await start(root);
  await page.goto(base + 'popup.html');
  await page.locator('#count').filter({ hasText: '尚未' }).waitFor();
  if (variant === 'ResumePilot_test') assert.equal(await page.innerText('#badge'), '测试版');
  await page.click('#fill');
  assert.match(await page.innerText('#notice'), /管理简历/);
  await page.goto(base + 'demo.html');
  await page.click('#fill');
  assert.equal(await page.locator('input[type=tel]').inputValue(), '13800000000');
  assert.equal(await page.locator('select').first().inputValue(), '深圳');
  assert.equal(await page.locator('input[type=date]').inputValue(), '2001-04-18');
  assert(await page.locator('input[value="2"]').isChecked());
  assert.equal(await page.locator('input[type=email]').inputValue(), 'existing@example.com');
  await page.locator('input[type=tel]').fill('手动输入');
  await page.click('#undo');
  assert.equal(await page.locator('input[type=tel]').inputValue(), '手动输入');
  assert.equal(await page.locator('select').first().inputValue(), '');
  assert.equal(await page.locator('input:checked').count(), 0);
  console.log('通过：原始扩展加载、空资料、日期、下拉框、单选、撤销保留手动内容');
  await page.goto(base + 'editor.html');
  const field = (key, index = 0) => page.locator('[data-key="' + key + '"]').nth(index);
  const nav = (title) => page.locator('#nav').getByText(title).first().click();
  await field('name').fill('测试用户');
  await field('phone').fill('13800000000');
  await field('email').fill('new@example.com');
  await field('intro').fill('长于四个字的内容');
  await nav('项目经历');
  await page.click('.empty button');
  await field('name').fill('项目甲');
  await page.click('#add');
  await field('name', 1).fill('项目乙');
  await page.locator('button[title=上移]').nth(1).click();
  assert.equal(await field('name').inputValue(), '项目乙');
  await page.click('#add');
  await field('name', 2).fill('未启用项目');
  await page.locator('.record input').nth(2).uncheck();
  await nav('自定义字段');
  for (const [i, [name, aliases, value]] of [
    ['出差意愿', '接受出差', '是'],
    ['作品集', '个人作品链接', 'https://example.com'],
    ['我同意协议', '', '是'],
    ['验证码', '', '不应填入'],
  ].entries()) {
    await page.click(i ? '#add' : '.empty button');
    await field('name', i).fill(name);
    await field('aliases', i).fill(aliases);
    await field('value', i).fill(value);
  }
  await page.click('#save');
  await page.getByText('已保存到本机').waitFor();
  await page.locator('button[title=删除]').first().click();
  await page.click('#accept');
  await page.locator('.record').nth(3).waitFor({ state: 'detached' });
  assert.equal(await page.locator('.record').count(), 3);
  await page.click('#reset');
  await page.click('#accept');
  await page.getByText('已恢复').waitFor();
  assert.equal(await page.locator('.record').count(), 4);
  await browser.close();
  ({ page, base } = await start(root));
  await page.goto(base + 'editor.html');
  assert.equal(await field('phone').inputValue(), '13800000000');
  const data = await page.evaluate(async () => (await chrome.storage.local.get('resume')).resume);
  assert.equal(data.project[2].enabled, false);
  console.log('通过：新建、排序、停用、删除、取消、重启后保留资料');
  await browser.close();

  // 无头浏览器无法点击工具栏。只给临时副本授予测试页面权限，发布版保持 activeTab。
  fs.mkdirSync(testBuild);
  const prefix = variant === 'legacy' ? '正式版' : '';
  const files = ['src', 'assets', 'editor.html', 'popup.html', 'demo.html', 'panel.html', 'desk.html'];
  if (variant === 'ResumePilot_test') files.push('tools/test-icons');
  if (fs.existsSync(path.join(root, prefix, 'vendor'))) files.push('vendor');
  for (const name of files) {
    fs.cpSync(path.join(root, prefix, name), path.join(testBuild, prefix, name), { recursive: true });
  }
  fs.writeFileSync(
    path.join(testBuild, 'manifest.json'),
    JSON.stringify({ ...original, host_permissions: ['http://127.0.0.1/*'] })
  );
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  ({ page, base } = await start(testBuild));
  await page.goto(base + 'editor.html');
  await page.evaluate((resume) => chrome.storage.local.set({ resume }), data);
  const target = await browser.newPage();
  await target.goto('http://127.0.0.1:' + server.address().port + '/');
  // 用扩展页扮演弹窗，保持表单所在标签为活动页。
  async function popup() {
    await target.bringToFront();
    await page.goto(base + 'popup.html');
    await page.locator('#count').filter({ hasText: '可填' }).waitFor();
  }
  await popup();
  await page.click('#fill');
  await page.locator('#report').waitFor();
  const value = (s) => target.locator(s).inputValue();
  assert.equal(await value('#real'), '测试用户');
  assert.equal(await value('#phone'), '13800000000');
  assert.equal(await value('#email'), 'old@example.com');
  assert.equal(await value('#project'), '项目乙');
  if (fs.existsSync(path.join(root, prefix, 'src/import-ui.js'))) assert.equal(await value('#bossPhone'), '');
  assert.equal(await value('#portfolio'), 'https://example.com');
  assert(await target.isChecked('#travel'));
  assert(!(await target.isChecked('#agree')));
  for (const s of [
    'input[type=password]',
    'input[name=mobile]',
    'input[name=name]',
    'input[hidden]',
    'textarea',
    '#other',
    '#contact',
    '#relative',
    '#extra',
    'input[autocomplete=one-time-code]',
  ])
    assert.equal(await value(s), '');
  await page.getByText('需处理').click();
  assert.match(await page.innerText('#results'), /还有 1 段/);
  await target.fill('#phone', '13900000000');
  await page.goto(base + 'editor.html');
  await popup();
  await page.locator('#undo:enabled').waitFor();
  await page.click('#undo');
  await page.locator('#notice').filter({ hasText: '已撤销' }).waitFor();
  assert.equal(await value('#phone'), '13900000000');
  assert.equal(await value('#real'), '');
  console.log('通过：注入测试页、自定义别名、复选框、敏感字段、超长保护、分组提示、重开弹窗后撤销');
  await page.click('#fill');
  await page.getByText('已保留').click();
  const phoneRow = page.locator('.row').filter({ hasText: '联系电话' });
  await phoneRow.getByText('替换').click();
  await page.getByText('预览').click();
  await page.locator('dialog[open]').waitFor();
  assert.match(await page.innerText('#detail'), /13900000000.*\n.*13800000000/);
  await page.click('#accept');
  await target.waitForFunction(() => document.querySelector('#phone').value === '13800000000');
  await page.click('#undo');
  await target.waitForFunction(() => document.querySelector('#phone').value === '13900000000');
  await target.evaluate(() => {
    const f = document.querySelector('fieldset').cloneNode(true);
    f.querySelector('input').id = 'second';
    f.querySelector('input').value = '';
    document.body.append(f);
  });
  await page.click('#fill');
  await target.waitForFunction(() => document.querySelector('#second').value === '项目甲');
  assert.equal(await value('#project'), '项目乙');
  console.log('通过：替换预览、确认替换、恢复原值、新增分组后再次填充');
  await page.goto(base + 'editor.html');
  await field('phone').fill('13700000000');
  await nav('自定义字段');
  await page.locator('button[title=删除]').nth(1).click();
  await page.click('#accept');
  await page.locator('.record').nth(3).waitFor({ state: 'detached' });
  await page.click('#save');
  await page.getByText('已保存到本机').waitFor();
  assert.equal(await value('#phone'), '13900000000');
  await target.reload();
  await popup();
  await page.click('#fill');
  await target.waitForFunction(() => document.querySelector('#phone').value === '13700000000');
  assert.equal(await value('#portfolio'), '');
  console.log('通过：更新手机号、删除自定义资料后立即生效，保留已打开的申请表');
  if (fs.existsSync(path.join(root, prefix, 'src/import-ui.js'))) {
    await page.getByText('需处理').click();
    await page.locator('.row').filter({ hasText: '主管联系方式' }).getByText('指定').click();
    await page.locator('.choose textarea').fill('13900000001');
    await page.getByText('预览').click();
    await page.click('#accept');
    await target.waitForFunction(() => document.querySelector('#bossPhone').value === '13900000001');
    assert.equal(
      await page.evaluate(async () => (await chrome.storage.local.get('resume')).resume.base.phone),
      '13700000000'
    );
    console.log('通过：未知必填问题不会因控件名误填，单次答案不写回资料');
  }
  if (fs.existsSync(path.join(root, prefix, 'src/master.js'))) {
    const documentMenu = fs
      .readFileSync(path.join(root, prefix, 'editor.html'), 'utf8')
      .includes('id="selectAll"');
    await page.evaluate(async () => {
      const { resume } = await chrome.storage.local.get('resume');
      Object.assign(resume.base, {
        gender: '女',
        nationality: '示例国',
        idType: '身份证',
        idNumber: 'TEST-000X',
        hukou: '示例地',
        workYears: '9',
        workYearsPending: true,
      });
      resume.education = [{ end: '2032-02' }];
      await chrome.storage.local.set({ resume });
    });
    await target.setContent(
      [
        '<h2>基本信息</h2><label>国籍<input id="country"></label><label>户籍<input id="home"></label>',
        '<label>证件类型<select id="kind"><option value="">请选择</option><option value="01">居民身份证</option><option value="02">护照</option></select></label>',
        '<form><label>证件类型<select id="ambiguous"><option value="">请选择</option><option value="01">居民身份证</option><option value="02">中华人民共和国居民身份证</option></select></label><label>证件号码<input id="ambiguousDoc"></label></form>',
        '<label>身份证号码<input id="doc"></label><label>证件号码<input id="existing" value="kept"></label>',
        '<label>工作年限<input id="years"></label><label>毕业时间<input type="date" id="grad"></label>',
        '<label>身份证后六位<input name="idNumber" id="partial"></label><label>验证码<input name="idNumber" id="code"></label>',
        '<fieldset><legend>性别</legend><label><input type="radio" name="sex">男</label><label><input id="female" type="radio" name="sex">女</label></fieldset>',
        '<fieldset><legend>紧急联系人</legend><label>证件号码<input id="emergency"></label></fieldset>',
      ].join('')
    );
    await popup();
    assert.equal(await page.innerText('#consentLabel'), '本次填写身份证号');
    if (await page.locator('#diagnose').count()) {
      await page.click('#diagnose');
      await page.locator('#diagPanel').waitFor();
      assert.match(await page.innerText('#diagList'), /证件类型.*原生下拉/);
      const download = page.waitForEvent('download');
      await page.click('#downloadDiag');
      const report = JSON.parse(fs.readFileSync(await (await download).path(), 'utf8'));
      assert.equal(report.fields.filter((x) => x.type === '原生下拉').length, 2);
      assert(report.fields.some((x) => x.field === '户口所在地' && x.type === '输入框'));
      assert.doesNotMatch(JSON.stringify(report), /TEST-000X|示例国|kept|127\.0\.0\.1|ambiguous/);
      assert.equal(await value('#country'), '');
      assert.equal(await value('#kind'), '');
      console.log('通过：网页诊断仅读取控件状态，脱敏报告可下载');
    }
    await page.click('#fill');
    await target.waitForFunction(() => document.querySelector('#country').value === '示例国');
    await page.waitForFunction(() => !document.querySelector('#fill').disabled);
    assert(await target.isChecked('#female'));
    assert.equal(await value('#kind'), '01');
    assert.equal(await value('#home'), '示例地');
    for (const key of ['doc', 'grad', 'years']) assert.equal(await value('#' + key), '');
    await page.evaluate(async () => {
      const { resume } = await chrome.storage.local.get('resume');
      resume.education[0].graduationDay = '2032-02-29';
      await chrome.storage.local.set({ resume });
    });
    await page.check('#includePrivate');
    await page.click('#fill');
    await target.waitForFunction(() => document.querySelector('#doc').value === 'TEST-000X');
    await page.waitForFunction(() => !document.querySelector('#fill').disabled);
    assert.equal(await value('#home'), '示例地');
    if (documentMenu) assert.equal(await value('#kind'), '01');
    assert.equal(await value('#ambiguous'), '');
    if (fs.existsSync(path.join(root, prefix, 'src/controls.js')))
      assert.equal(await value('#ambiguousDoc'), '');
    assert.equal(await value('#grad'), '2032-02-29');
    assert.equal(await value('#existing'), 'kept');
    for (const key of ['years', 'partial', 'emergency', 'code']) assert.equal(await value('#' + key), '');
    assert(!(await page.isChecked('#includePrivate')));
    await page.click('#undo');
    await target.waitForFunction(() => !document.querySelector('#doc').value);
    assert.equal(await value('#kind'), '01');
    await page.click('#fill');
    await target.waitForFunction(() => document.querySelector('#grad').value === '2032-02-29');
    assert.equal(await value('#doc'), '');
    await page.waitForFunction(() => !document.querySelector('#fill').disabled);
    await page.evaluate(async () => {
      const { resume } = await chrome.storage.local.get('resume');
      Object.assign(resume.base, { idNumber: '', origin: '示例籍贯', politics: '示例面貌' });
      await chrome.storage.local.set({ resume });
    });
    await popup();
    assert(await page.isHidden('#privateChoice'));
    await target.setContent(
      '<label>籍贯<input id="origin"></label><label>政治面貌<input id="politics"></label>'
    );
    await page.click('#fill');
    await target.waitForFunction(() => document.querySelector('#origin').value === '示例籍贯');
    await page.waitForFunction(() => !document.querySelector('#fill').disabled);
    assert.equal(await value('#politics'), '示例面貌');
    await page.evaluate(async () => {
      const { resume } = await chrome.storage.local.get('resume');
      Object.assign(resume.base, { idType: '护照', idNumber: 'FAKE-PASS' });
      await chrome.storage.local.set({ resume });
    });
    await target.setContent(
      '<label>证件号码<input id="generic"></label><label>身份证号<input id="onlyId"></label><form><label>证件类型<select><option>身份证</option></select></label><label>证件号<input id="wrong"></label></form>'
    );
    await popup();
    assert(await page.isHidden('#privateChoice'));
    await page.click('#fill');
    await page.waitForFunction(() => !document.querySelector('#fill').disabled);
    assert.equal(await value('#generic'), 'FAKE-PASS');
    assert.equal(await value('#onlyId'), '');
    assert.equal(await value('#wrong'), '');
    console.log('通过：普通资料无需勾选、身份证号单次授权、无号码隐藏开关、保留原值与第三方保护');
  }
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close();
    server.close();
    if (path.dirname(temp) === path.resolve(os.tmpdir()) && path.basename(temp).startsWith('rp-test-')) {
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
    }
  });
