// 仅维护从上级目录加载过的旧安装。新安装可直接选择正式版。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const wrapper = path.join(root, '..', 'manifest.json');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const manifest = read(path.join(root, 'manifest.json'));
if (
  path.basename(root) !== '正式版' ||
  manifest.name !== '正式版' ||
  !fs.existsSync(wrapper) ||
  read(wrapper).action?.default_popup !== '正式版/popup.html'
) {
  throw Error('仅适用于已有的 ResumePilot 根目录兼容入口');
}
for (const key of Object.keys(manifest.icons)) manifest.icons[key] = '正式版/' + manifest.icons[key];
manifest.action.default_popup = '正式版/' + manifest.action.default_popup;
manifest.options_page = '正式版/' + manifest.options_page;
if (JSON.stringify(read(wrapper)) !== JSON.stringify(manifest)) {
  if (process.argv[2] !== '--write') throw Error('入口清单已过期，检查后执行 node tools/compat.cjs --write');
  fs.writeFileSync(wrapper, JSON.stringify(manifest, null, 2) + '\n');
}
console.log('原入口与正式版清单一致。');
