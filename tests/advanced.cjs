// 离线测试只使用临时浏览器、本地 XML 片段和虚构记录。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const dir = path.dirname(path.join(root, manifest.options_page));
async function fixture(custom) {
  const { zipSync, strToU8 } = await import(pathToFileURL(path.join(dir, 'vendor/fflate.mjs')));
  function xml(rows) {
    return strToU8(
      '<worksheet><sheetData>' +
        rows
          .map(
            (row, i) =>
              '<row r="' +
              (i + 1) +
              '">' +
              row
                .map((c, j) => {
                  const start = '<c r="' + String.fromCharCode(65 + j) + (i + 1) + '"';
                  return (
                    start +
                    (typeof c === 'string' ? ' t="inlineStr"><is><t>' + c + '</t></is>' : c.raw) +
                    '</c>'
                  );
                })
                .join('') +
              '</row>'
          )
          .join('') +
        '</sheetData></worksheet>'
    );
  }
  return zipSync({
    'xl/workbook.xml': strToU8(
      '<workbook xmlns:r="urn:r"><sheets><sheet name="基本信息" r:id="r1"/><sheet name="项目经历" r:id="r2"/><sheet name="隐私资料" state="hidden" r:id="r3"/></sheets></workbook>'
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<Relationships><Relationship Id="r1" Target="/xl/worksheets/sheet1.xml"/><Relationship Id="r2" Target="worksheets/sheet2.xml"/><Relationship Id="r3" Target="worksheets/sheet3.xml"/></Relationships>'
    ),
    'xl/sharedStrings.xml': strToU8('<sst><si><r><t>示例</t></r><r><t>用户</t></r></si></sst>'),
    'xl/worksheets/sheet1.xml': xml(
      custom || [
        ['字段', '内容', '备注'],
        ['姓名', { raw: ' t="s"><v>0</v>' }, '请勿读取'],
        ['出生日期', { raw: '><v>43831</v>' }],
        ['证件号码', '00123X'],
        ['证件号码', { raw: '><v>123456789012345678</v>' }],
        ['手机', { raw: '><f>1+1</f><v>2</v>' }],
        ['意向城市', '', '不能回填备注'],
      ]
    ),
    'xl/worksheets/sheet2.xml': xml([
      ['项目名称', '担任角色', '开始时间'],
      ['项目甲', '成员甲', '2021.02'],
      ['项目乙', '成员乙', '2022-03'],
    ]),
    'xl/worksheets/sheet3.xml': xml([['姓名', '隐藏内容']]),
  });
}
async function run() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
  });
  try {
    await context.setOffline(true);
    context.setDefaultTimeout(5000);
    const p = await context.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('chrome://extensions');
    const id = await p
      .locator('extensions-item')
      .filter({ hasText: manifest.name })
      .first()
      .getAttribute('id');
    await p.goto('chrome-extension://' + id + '/' + manifest.options_page);
    await p.locator('#nav button').first().waitFor();
    await p.click('#openImport');
    await p.setInputFiles('#resumeFile', {
      name: 'sample.xlsx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(await fixture()),
    });
    await p.locator('#importReview').waitFor();
    assert.doesNotMatch(await p.inputValue('#rawText'), /隐藏内容|请勿读取|不能回填备注|123456789012345678/);
    assert.match(await p.innerText('#importNotice'), /数值型证件/);
    assert.match(await p.innerText('#importNotice'), /公式/);
    assert.equal(
      await p.locator('.candidate').filter({ hasText: '隐私' }).locator('input:checked').count(),
      0
    );
    await p.click('#selectAll');
    await p.click('#applyImport');
    await p.click('#save');
    await p.getByText('已保存到本机').waitFor();
    const data = await p.evaluate(async () => (await chrome.storage.local.get('resume')).resume);
    assert.equal(data.base.name, '示例用户');
    assert.equal(data.base.idNumber, '00123X');
    assert.equal(data.base.birth, '2020-01-01');
    assert.deepEqual(
      data.project.map((v) => [v.name, v.role, v.start]),
      [
        ['项目甲', '成员甲', '2021-02'],
        ['项目乙', '成员乙', '2022-03'],
      ]
    );
    console.log('通过：Excel 多表、字段两列、多段项目、日期、隐私核对和公式跳过');
    await p.click('#openImport');
    await p.setInputFiles('#resumeFile', {
      name: 'people.xlsx',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(
        await fixture([
          ['姓名', '性别', '额外字段'],
          ['示例甲', '女', '甲'],
          ['示例乙', '男', '乙'],
        ])
      ),
    });
    await p.locator('#importNotice').filter({ hasText: '多行个人信息' }).waitFor();
    await p.click('#importClose');
    assert.equal(await p.inputValue('[data-key=name]'), '示例用户');
    const payload = await p.evaluate(async () => {
      const { compile, read } = await import('./src/data.js');
      const r = await read();
      Object.assign(r.base, {
        city: '广东省深圳市南山区',
        hukou: '江苏省南京市',
        idType: '身份证',
        email: 'user@example.com',
      });
      r.education = [
        { school: '甲大学', major: '专业甲' },
        { school: '乙大学', major: '专业乙' },
      ];
      return compile(r, true);
    });
    await p.goto('about:blank');
    await p.setContent(
      [
        '<div class="form-item"><span class="label">现居住地</span><select id="province"><option value="">请选择</option><option>广东</option></select><select id="city" disabled><option value="">请选择</option></select><select id="district"><option value="">请选择</option><option>南山区</option></select></div>',
        '<div class="form-item"><span class="label">户口所在地</span><select><option selected>河北省</option></select><select id="wrong"><option value="">请选择</option><option>南京市</option></select></div>',
        '<label>证件类型<input readonly role="combobox" aria-controls="list" id="type"></label><div hidden role="listbox" id="list"><div role="option">居民身份证</div><div role="option">护照</div></div>',
        '<label>出生日期<input id="day" readonly></label><div class="ant-picker-dropdown" hidden><table><tr><td title="2020-01-01">1</td></tr></table></div>',
        '<label>电子邮箱<input id="email"></label><label>紧急联系人姓名<input name="name" id="other"></label>',
        '<fieldset><legend>教育经历</legend><label>专业<input id="major"></label><label>毕业院校<input value="乙大学"></label></fieldset>',
        '<fieldset><legend>教育经历</legend><label>专业<input id="major2"></label><label>毕业院校<input></label></fieldset>',
        '<fieldset><legend>项目经历</legend><label>项目名称<input value="项目乙"></label><label>担任角色<input id="job"></label></fieldset>',
        '<fieldset><legend>项目经历</legend><label>项目名称<input value="其他项目"></label><label>担任角色<input id="skip"></label></fieldset>',
      ].join('')
    );
    await p.evaluate(() => {
      const q = (s) => document.querySelector(s);
      q('#province').onchange = () => {
        if (!q('#province').value) return;
        setTimeout(() => {
          q('#city').disabled = false;
          q('#city').add(new Option('深圳', '4403'));
        }, 100);
      };
      q('#type').onclick = () => (q('#list').hidden = false);
      q('[role=option]').onclick = () => {
        q('#type').value = '居民身份证';
        q('#list').hidden = true;
      };
      q('#day').onclick = () => (q('.ant-picker-dropdown').hidden = false);
      q('td').onclick = () => {
        q('#day').value = '2020-01-01';
        q('.ant-picker-dropdown').hidden = true;
      };
      q('#email').oninput = () => setTimeout(() => (q('#email').value = ''), 30);
    });
    for (const name of ['controls', 'engine'])
      await p.addScriptTag({ path: path.join(dir, 'src', name + '.js') });
    const report = await p.evaluate((d) => globalThis.resumePilot('scan', d), payload);
    const expected = {
      province: '广东',
      city: '4403',
      district: '南山区',
      wrong: '',
      type: '居民身份证',
      day: '2020-01-01',
      email: '',
      major: '专业乙',
      major2: '专业甲',
      job: '成员乙',
      skip: '',
      other: '',
    };
    for (const [key, v] of Object.entries(expected))
      assert.equal(
        await p.inputValue('#' + key),
        v,
        key + ' ' + JSON.stringify(report.rows.map((r) => [r.label, r.reason]))
      );
    assert(report.rows.some((r) => r.reason.includes('网页重置')));
    await p.evaluate(() => globalThis.resumePilot('undo'));
    assert.equal(await p.inputValue('#city'), '');
    assert.equal(await p.inputValue('#job'), '');
    await p.setContent(
      '<fieldset><legend>教育经历</legend><label>毕业院校<input role="combobox" aria-controls="schools" id="campus"></label><div hidden role="listbox" id="schools"><div role="option">甲大学</div></div></fieldset>'
    );
    await p.evaluate(() => {
      const input = document.querySelector('#campus'),
        list = document.querySelector('#schools');
      input.oninput = () => {
        if (input.value === '甲大学') setTimeout(() => (list.hidden = false), 90);
      };
      list.firstElementChild.onclick = () => {
        list.hidden = true;
        input.dataset.chosen = 'yes';
      };
    });
    await p.evaluate((d) => globalThis.resumePilot('scan', d), payload);
    assert.equal(await p.getAttribute('#campus', 'data-chosen'), 'yes');
    assert.equal(await p.inputValue('#campus'), '甲大学');
    assert.deepEqual(errors, []);
    console.log('通过：省市区异步联动、原有地区保护、自定义选择、日历、经历乱序、未知经历、网页重置和撤销');
  } finally {
    await context.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
