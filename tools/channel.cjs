// 仅更新用于区别正式版和测试版的清单字段，保留功能需要的其他配置。
const fs = require('node:fs');
const path = require('node:path');
const channel = process.argv[2];
if (!['main', 'develop'].includes(channel)) throw Error('请选择 main 或 develop');
const dev = channel === 'develop';
const file = path.resolve(__dirname, '..', 'manifest.json');
const m = JSON.parse(fs.readFileSync(file, 'utf8'));
m.name = dev ? 'ResumePilot_test' : '正式版';
m.action.default_title = dev ? 'ResumePilot_test · 测试版' : 'ResumePilot · 正式版';
m.description = dev
  ? 'ResumePilot 测试版。使用独立的测试资料，建议只录入虚构信息。'
  : 'ResumePilot 正式版。管理本地简历，按需填充网申表单，保留已有内容，支持替换与撤销。';
for (const size of Object.keys(m.icons))
  m.icons[size] = (dev ? 'tools/test-icons/' : 'assets/') + size + '.png';
if (dev) m.version_name = m.version + '-dev';
else delete m.version_name;
fs.writeFileSync(file, JSON.stringify(m, null, 2) + '\n');
console.log(m.name, m.version_name || m.version);
