const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
const appRoot = path.dirname(path.join(root, manifest.options_page));
async function run() {
  const { zipSync, strToU8 } = await import(pathToFileURL(path.join(appRoot, 'vendor/fflate.mjs')));
  const docx = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
    ),
    '_rels/.rels': strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
    ),
    'word/document.xml': strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        [
          '姓名：测试用户',
          '手机号码：13800000000',
          '现居城市：深圳',
          '英语六级：501',
          '教育经历',
          '学校名称：示例理工大学',
          '所学专业：电子工程',
          '项目经历',
          '项目名称：模拟项目甲',
          '项目角色：硬件设计',
          '项目名称：模拟项目乙',
        ]
          .map((t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>')
          .join('') +
        '</w:body></w:document>'
    ),
  });
  const browser = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + root, '--load-extension=' + root],
    viewport: { width: 1280, height: 850 },
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text());
  });
  page.on('request', (request) => {
    if (/^https?:/.test(request.url()) && page.url().startsWith('chrome-extension:'))
      errors.push('Unexpected external request');
  });
  page.setDefaultTimeout(6000);
  const waitReview = async () => {
    await page.locator('#importReview').waitFor({ timeout: 9000 });
    if (process.env.RP_SCREEN)
      await page.screenshot({
        path: path.join(
          process.env.RP_SCREEN,
          'review-' + (await page.innerText('#importSub')).split(' ')[0] + '.png'
        ),
      });
  };
  const choose = async (name, buffer) => {
    await page.locator('#nav button').first().waitFor();
    await page.click('#openImport');
    await page.locator('#importer[open]').waitFor();
    await page.setInputFiles('#resumeFile', {
      name,
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(buffer),
    });
  };
  const save = async () => {
    await page.click('#save');
    await page.getByText('已保存到本机', { exact: true }).waitFor();
  };
  const get = () => page.evaluate(async () => (await chrome.storage.local.get('resume')).resume);
  const field = (key) => page.locator('[data-key="' + key + '"]').first();
  try {
    await page.setContent(
      '<meta charset="utf-8"><p>姓名：李明</p><p>邮箱：local@example.com</p><p>求职意向：硬件工程师</p>'
    );
    const pdf = await page.pdf();
    await page.setContent('<div style="background:red;width:30px;height:50px"></div>');
    const blankPdf = await page.pdf({ printBackground: true });
    await page.goto('chrome://extensions/');
    const app = page.locator('extensions-item').filter({ hasText: manifest.name }).first();
    const id = await app.getAttribute('id');
    await page.goto('chrome-extension://' + id + '/' + manifest.options_page);
    await field('phone').fill('13900000000');
    await save();
    await choose('sample.docx', docx);
    await waitReview();
    assert.match(await page.inputValue('#rawText'), /硬件设计/);
    const conflict = page.locator('.candidate').filter({ hasText: '有冲突' }).first();
    assert(!(await conflict.locator('input[type=checkbox]').isChecked()));
    const unknown = page.locator('.candidate').filter({ hasText: '未归类' }).first();
    const hasBulk = await page.locator('#selectAll').count();
    if (hasBulk) {
      await page.click('#selectAll');
      assert(await conflict.locator('input[type=checkbox]').isChecked());
      assert(!(await unknown.locator('input[type=checkbox]').isChecked()));
      await page.click('#applyImport');
      await page.locator('#confirm[open]').waitFor();
      await page.click('#confirm button[value=cancel]');
      await conflict.locator('input[type=checkbox]').uncheck();
    }
    await unknown.locator('select').selectOption('custom');
    const custom = page.locator('.candidate').filter({ hasText: '英语六级：501' }).first();
    await custom.locator('input[type=checkbox]').check();
    await page.click('#applyImport');
    assert.equal((await get()).base.name, undefined);
    assert.equal(await field('phone').inputValue(), '13900000000');
    await save();
    let data = await get();
    assert.equal(data.base.name, '测试用户');
    assert.equal(data.education[0].school, '示例理工大学');
    assert.deepEqual(
      data.project.map((r) => r.name),
      ['模拟项目甲', '模拟项目乙']
    );
    assert.equal(data.custom[0].enabled, false);
    console.log('通过：DOCX、多段项目、同字段冲突、停用待整理资料及保存前隔离');
    await choose('repeated.docx', docx);
    await waitReview();
    assert(await page.locator('#applyImport').isDisabled());
    await page.click('#importClose');
    await page.click('#restoreImport');
    await page.click('#accept');
    await page.locator('#status').filter({ hasText: '已载入备份' }).waitFor();
    await save();
    assert.equal((await get()).base.name, undefined);
    console.log('通过：重复导入不会自动新增，恢复导入前的简历');
    await choose('sample.pdf', pdf);
    await waitReview();
    assert.match(await page.inputValue('#rawText'), /local@example.com/);
    await page.click('#applyImport');
    await save();
    data = await get();
    assert.equal(data.base.email, 'local@example.com');
    assert.equal(data.base.name, '李明');
    console.log('通过：真实文字 PDF，中文姓名和邮箱提取');
    await page.click('#openImport');
    await page.uncheck('#showReview');
    await page.waitForFunction(
      async () => (await chrome.storage.local.get('showImportReview')).showImportReview === false
    );
    await page.click('#importClose');
    await page.reload();
    await page.click('#openImport');
    assert(!(await page.isChecked('#showReview')));
    await page.fill('#pasteText', '姓名：新名字  手机号码：13700000000  期望城市：杭州\n毕业排名：12');
    await page.click('#parseText');
    assert(!(await page.locator('#importer').isVisible()));
    assert.equal(await field('name').inputValue(), '李明');
    assert.equal(await field('location').inputValue(), '杭州');
    assert.equal((await get()).base.location, undefined);
    await page.click('#reviewLast');
    await waitReview();
    await conflict.locator('input[type=checkbox]').check();
    await page.click('#applyImport');
    await page.click('#accept');
    await page.waitForFunction(() => document.querySelector('[data-key=name]').value === '新名字');
    assert.equal(await field('phone').inputValue(), '13900000000');
    await save();
    console.log('通过：关闭确认界面后跨刷新保留设置，仅明确空项进入草稿，可重新核对冲突');
    await choose('quick.docx', docx);
    await page.locator('#importer').waitFor({ state: 'hidden' });
    assert.equal(await field('name').inputValue(), '新名字');
    assert.equal(await field('city').inputValue(), '深圳');
    await page.click('#reset');
    await page.click('#accept');
    await page.locator('#status').filter({ hasText: '已恢复' }).waitFor();
    await choose('quick.pdf', pdf);
    await page.locator('#importer').waitFor({ state: 'hidden' });
    assert.equal(await field('name').inputValue(), '新名字');
    await page.click('#openImport');
    await page.fill(
      '#pasteText',
      '姓名：张女士\n期望薪资：8K\n期望薪资：10K\n紧急联系人：李先生 电话：13800000000'
    );
    await page.click('#parseText');
    assert.equal(await field('salary').inputValue(), '');
    assert.equal(await field('phone').inputValue(), '13900000000');
    console.log('通过：文件导入也遵守确认开关，重复字段、第三方信息都不会自动写入');
    await choose('empty.pdf', blankPdf);
    await page.locator('#importNotice').filter({ hasText: 'OCR' }).waitFor();
    await page.click('#importClose');
    await choose('bad.docx', Buffer.from('invalid'));
    await page.locator('#importNotice').filter({ hasText: '未能读取' }).waitFor();
    assert.equal((await get()).base.name, '新名字');
    assert.deepEqual(errors, []);
    console.log('通过：空白 PDF、损坏 DOCX 不影响已保存资料，未观测到远程请求');
    if (fs.existsSync(path.join(appRoot, 'src/master.js'))) {
      await page.click('#importClose');
      await page.evaluate(() => chrome.storage.local.clear());
      page.once('dialog', (dialog) => dialog.accept());
      await page.reload();
      await page.locator('#quickInfo').waitFor({ state: 'hidden' });
      const para = (t) => '<w:p><w:r><w:t>' + t + '</w:t></w:r></w:p>';
      const table = (rows) =>
        '<w:tbl>' +
        rows
          .map(
            (cells) => '<w:tr>' + cells.map((cell) => '<w:tc>' + para(cell) + '</w:tc>').join('') + '</w:tr>'
          )
          .join('') +
        '</w:tbl>';
      const photo = await page.evaluate(() => document.createElement('canvas').toDataURL('image/png'));
      const master = zipSync({
        'word/media/photo.png': Buffer.from(photo.split(',')[1], 'base64'),
        'word/_rels/document.xml.rels': strToU8(
          '<Relationships><Relationship Id="photo" Target="media/photo.png"/></Relationships>'
        ),
        'word/document.xml': strToU8(
          '<w:document xmlns:w="urn:word"><w:body>' +
            table([
              ['表单字段', '填写内容', '说明'],
              ['移动电话', '13800000000', '旧值 13900000000'],
              ...(hasBulk ? [['证件类型', '示例旧证件']] : []),
              ['证件号码', 'TEST-000X'],
              ['照片', '<a:blip xmlns:a="urn:drawing" xmlns:r="urn:rels" r:embed="photo"/>'],
              ['身高 / 体重', '160cm / 60kg'],
              ['工作年限', '9年'],
              ['毕业院校', '测试大学'],
            ]) +
            table([
              ['项目', '内容'],
              ['学校与学院', '测试大学　示例学院'],
              ['起止时间', '2028.09—2032.06'],
              ['平均绩点', '无'],
            ]) +
            [
              '一、项目经历',
              '共两个项目',
              '项目一　虚构项目　成员　2029.01—2029.02',
              '模拟项目说明',
              '二、自我评价',
              '方向甲：甲简介',
              '方向乙：乙简介',
              '三、待确认的信息',
              '核实工作年限，备注号码 13900000000',
            ]
              .map(para)
              .join('') +
            '</w:body></w:document>'
        ),
      });
      await choose('sample.docx', master);
      await waitReview();
      assert(!(await page.inputValue('#rawText')).includes('13900000000'));
      assert.match(await page.innerText('#importNotice'), /项目数量/);
      const privacy = page.locator('.candidate').filter({ hasText: '隐私' });
      assert.equal(await privacy.count(), 1);
      assert.equal(await privacy.locator('input:checked').count(), 0);
      assert(!(await page.isChecked('#importPhoto')));
      if (hasBulk) {
        const types = page.locator('#mapRows select[aria-label="证件类型"]');
        assert.equal(await types.inputValue(), '示例旧证件');
        await types.selectOption('护照');
        assert(await page.locator('#selectAll').evaluate((box) => box.indeterminate));
        await page.click('#selectAll');
        assert(await page.isChecked('#importPhoto'));
        assert.equal(await page.locator('#mapRows input[type=checkbox]:enabled:not(:checked)').count(), 0);
        await page.click('#focusReview');
        await page.click('#selectAll');
        assert(!(await page.isChecked('#importPhoto')));
        assert.equal(await privacy.locator('input:checked').count(), 0);
        assert((await page.locator('.candidate[data-kind=ready] input:checked').count()) > 0);
        await page.click('#focusReview');
        await page.click('#selectAll');
        await page.click('#selectAll');
        assert(await page.isDisabled('#applyImport'));
        await page.click('#selectAll');
      } else {
        await page.check('#importPhoto');
        for (const box of await privacy.locator('input[type=checkbox]').all()) {
          assert(!(await box.isChecked()));
          await box.check();
        }
      }
      await page.click('#applyImport');
      await save();
      const r = await get();
      assert.equal(r.photo, photo);
      assert(
        await page.evaluate(async () => {
          const { compile, read } = await import('./src/data.js');
          const data = await read();
          const ordinary = JSON.stringify(compile(data));
          return (
            ordinary.includes(data.base.idNumber) === (data.base.idType === '护照') &&
            !JSON.stringify(compile({...data,base:{...data.base,idType:'身份证'}})).includes(data.base.idNumber) &&
            !ordinary.includes(data.photo) &&
            !JSON.stringify(compile(data, true)).includes(data.photo)
          );
        })
      );
      assert.equal(r.base.idNumber, 'TEST-000X');
      if (hasBulk) {
        assert.equal(r.base.idType, '护照');
        await field('idType').selectOption('身份证');
        await save();
        assert.equal((await get()).base.idType, '身份证');
        await field('idType').selectOption('');
        await save();
        assert.equal((await get()).base.idType, '');
        console.log('通过：全选、取消全选、筛选范围、冲突保护、证件类型导入与编辑');
      }
      assert.equal(r.base.phone, '13800000000');
      assert.equal(r.base.height, '160');
      assert(r.base.workYearsPending);
      assert.equal(r.education.length, 1);
      assert.equal(r.education[0].end, '2032-06');
      assert(!r.education[0].gpa);
      assert.equal(r.project.length, 1);
      assert.equal(r.variants.length, 2);
      assert(!r.base.intro);
      await page.locator('#nav').getByText('自评版本').click();
      await page.getByText('设为自我评价').last().click();
      assert.equal(await field('intro').inputValue(), '乙简介');
      await save();
      await page.click('#openImport');
      await page.uncheck('#showReview');
      await page.fill('#pasteText', '证件类型：身份证\n户籍：示例城市');
      await page.click('#parseText');
      assert.equal(await field('hukou').inputValue(), '示例城市');
      assert.equal(await field('idType').inputValue(), '身份证');
      assert.deepEqual(errors, []);
      console.log('通过：母版列筛选、隐私核对、年月拆分、工作年限待核对和自评版本切换');
    }
  } catch (e) {
    console.log(
      '调试',
      errors,
      await page
        .locator('#importNotice')
        .textContent()
        .catch(() => ''),
      await page
        .locator('#rawText')
        .inputValue()
        .catch(() => ''),
      await page
        .locator('#status')
        .textContent()
        .catch(() => ''),
      await page
        .locator('#question')
        .textContent()
        .catch(() => '')
    );
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
