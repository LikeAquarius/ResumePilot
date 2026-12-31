// 只用临时浏览器资料，验证两套工作目录在同一浏览器内的数据隔离。
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const folders = ['正式版', 'ResumePilot_test'];
const paths = folders.map((name) => path.join(root, name)).join(',');
async function verify() {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: ['--disable-extensions-except=' + paths, '--load-extension=' + paths],
  });
  try {
    context.setDefaultTimeout(8000);
    const page = await context.newPage();
    await page.goto('chrome://extensions/');
    const ids = [];
    for (const channel of folders) {
      const item = page.locator('extensions-item').filter({ hasText: channel });
      ids.push(await item.getAttribute('id'));
    }
    assert.notEqual(ids[0], ids[1]);
    for (const [step, i] of [0, 1, 0, 1].entries()) {
      const value = '模拟用户' + i;
      await page.goto('chrome-extension://' + ids[i] + '/editor.html');
      await page.locator('#nav button').first().waitFor();
      const name = page.locator('[data-key="name"]');
      const runtime = await page.evaluate(() => chrome.runtime.getManifest());
      assert.equal(runtime.name, folders[i]);
      assert.equal(await page.locator('body').evaluate((b) => b.classList.contains('test-channel')), i === 1);
      if (step < 2) {
        assert.equal(await name.inputValue(), '');
        await name.fill(value);
        await page.click('#save');
        await page.getByText('已保存到本机').waitFor();
      }
      assert.equal(await name.inputValue(), value);
    }
    console.log('通过：同一浏览器中两套插件的 ID、界面标识与模拟资料相互独立。');
  } finally {
    await context.close();
  }
}
verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
