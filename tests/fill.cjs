const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const assert = require('node:assert/strict');
(async () => {
  const { blank, compile } = await import(pathToFileURL(path.resolve('src/data.js')));
  const b = await chromium.launch({ headless: true, channel: 'chromium' });
  try {
    const p = await b.newPage();
    await p.route('**/*', (r) => r.fulfill({ body: '<body></body>', contentType: 'text/html' }));
    await p.goto('https://jobs.example.test/apply');
    for (const file of ['controls', 'engine']) await p.addScriptTag({ path: 'src/' + file + '.js' });
    const data = blank();
    Object.assign(data.base, {
      name: '示例',
      email: 'qa@example.test',
      phone: '13800000000',
      birth: '2000-02-29',
      gender: '女',
      hukou: '示例户口',
      origin: '示例籍贯',
    });
    const run = (op = 'scan', arg = compile(data)) => p.evaluate(([a, d]) => resumePilot(a, d), [op, arg]);
    await p.setContent(
      '<div><input placeholder="推荐码"></div><input type="file"><h2>个人信息</h2><section><div><div>姓名 *</div><div><input autocomplete=new-password placeholder="姓名" id="nm"></div></div><input readonly placeholder="+86"><label>手机号码<input type=tel value="13900000000"></label><input type=email placeholder="邮箱" autocomplete=new-password id="em"><div><div>性别</div><div><div><input readonly placeholder="请选择" id="gender"></div></div></div><div role=listbox hidden><span role=option>女</span></div><input readonly placeholder="出生日期 (年龄)" id="bd"><div class="el-picker-panel" hidden><span data-date="2000-02-29">29</span></div><input type=password placeholder="姓名"><input name="verification" placeholder="邮箱"><input autocomplete="one-time-code" name="phone"><label><input type=checkbox checked>同步更新在线简历</label></section>'
    );
    await p.evaluate(() => {
      for (const [id, selector, value] of [
        ['gender', '[role=listbox]', '女'],
        ['bd', '.el-picker-panel', '2000-02-29'],
      ]) {
        const e = document.getElementById(id),
          menu = document.querySelector(selector);
        e.onclick = () => (menu.hidden = false);
        menu.firstChild.onclick = () => {
          e.value = value;
          menu.hidden = true;
        };
      }
    });
    const r = await run();
    assert.equal(r.rows.filter((x) => x.state === 'filled').length, 4, JSON.stringify(r.rows));
    assert.equal(r.rows.filter((x) => x.state === 'kept').length, 1);
    assert(!r.rows.some((x) => /推荐码|请选择|同步更新|86/.test(x.label)));
    for (const [selector, value] of [
      ['#nm', '示例'],
      ['#em', 'qa@example.test'],
      ['#bd', '2000-02-29'],
      ['#gender', '女'],
      ['[name=verification]', ''],
      ['[name=phone]', ''],
      ['[type=password]', ''],
    ])
      assert.equal(await p.inputValue(selector), value);
    console.log('通过：福瑞泰克截图模拟表单，姓名、邮箱、性别、生日、辅助项过滤、密码及验证码保护');
    await p.setContent(
      '<div><label>性别<select id="late"><option value="">请选择</option></select></label></div><label>姓名<input id="kept" value="原值"></label>'
    );
    const failure = await run(),
      field = failure.rows.find((x) => x.retry);
    assert.equal(field.retry, 'base.0.gender');
    await p.evaluate(() => document.querySelector('select').append(new Option('女', 'f')));
    const second = await run('retry', {
      id: field.id,
      entry: compile(data).entries.find((x) => x.id === field.retry),
      token: failure.token,
    });
    assert.equal(second.rows.find((x) => x.id === field.id).state, 'filled');
    assert.equal(await p.inputValue('#late'), 'f');
    assert.equal(await p.inputValue('#kept'), '原值');
    await p.setContent(
      '<section><h2>项目经历</h2><div class="record"><label>项目名称<input></label></div><button type="button">新增项目经历</button></section>'
    );
    await p.evaluate(() => {
      const btn = document.querySelector('button');
      btn.onclick = () => btn.before(document.querySelector('.record').cloneNode(true));
    });
    data.project = [{ name: '甲' }, { name: '乙' }];
    await run();
    assert.deepEqual(await p.locator('input').evaluateAll((xs) => xs.map((n) => n.value)), ['甲', '乙']);
    console.log('通过：单字段重试、保留原值、明确边界内新增经历');
    await p.goto('https://app.mokahr.com/test-fixture');
    for (const file of ['controls', 'engine']) await p.addScriptTag({ path: 'src/' + file + '.js' });
    await p.setContent(
      '<input aria-label="填写姓名" placeholder="姓名" autocomplete="disable-password-hints" id="user"><input autocomplete="disable-password-hints" placeholder="邮箱" id="mail"><input autocomplete="current-password" placeholder="邮箱" id="bad"><label>备用邮箱<input autocomplete="disable-password-hints" placeholder="邮箱" id="backup"></label><div><div>性别</div><div class="select-x"><input placeholder="请选择" id="sex"><div id="opts" hidden><div>男</div><div>女</div></div></div></div>'
    );
    await p.evaluate(() => {
      const e = document.querySelector('#sex'),
        m = document.querySelector('#opts');
      e.onclick = () => (m.hidden = false);
      m.lastChild.onclick = () => {
        e.value = '女';
        m.hidden = true;
      };
    });
    const moka = await run();
    assert.equal(await p.inputValue('#user'), '示例');
    assert.equal(await p.inputValue('#mail'), 'qa@example.test');
    assert.equal(await p.inputValue('#bad'), '');
    assert.equal(await p.inputValue('#backup'), '');
    assert.equal(await p.inputValue('#sex'), '女', JSON.stringify(moka.rows));
    console.log('通过：Moka 提示属性、动态性别列表、备用邮箱及密码保护');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
