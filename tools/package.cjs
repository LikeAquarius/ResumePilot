// 从不可变的正式标签取出允许发布的文件，不读取工作区内的简历或测试资料。
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(__dirname, '..');
const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw Error('用法：node tools/package.cjs v1.0.0');
const git = (...args) =>
  execFileSync('git', args, { cwd: root, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, TZ: 'UTC' } });
const commit = git('rev-parse', '--verify', 'refs/tags/' + tag + '^{commit}')
  .toString()
  .trim();
git('merge-base', '--is-ancestor', commit, 'main');
const manifest = JSON.parse(git('show', commit + ':manifest.json'));
if (
  'v' + manifest.version !== tag ||
  manifest.action.default_popup !== 'popup.html' ||
  !['正式版', 'ResumePilot · 简历领航员'].includes(manifest.name) ||
  manifest.version_name?.includes('dev')
) {
  throw Error('标签与正式版清单不一致');
}
const files = [
  'manifest.json',
  'editor.html',
  'popup.html',
  'demo.html',
  ...['16.png', '32.png', '48.png', '128.png', 'logo.svg'].map((x) => 'assets/' + x),
  ...['common.css', 'popup.css', 'editor.css', 'data.js', 'ui.js', 'engine.js', 'popup.js', 'editor.js'].map(
    (x) => 'src/' + x
  ),
];
const tree = git('ls-tree', '-r', '--name-only', commit, '--', 'src', 'assets', 'vendor')
  .toString()
  .trim()
  .split('\n');
if (tree.includes('src/master.js')) files.push('src/master.js');
for (const file of ['src/excel.js', 'src/controls.js']) if (tree.includes(file)) files.push(file);
if (tree.includes('src/import-ui.js')) {
  files.push(
    'src/import-ui.js',
    'src/import.css',
    'src/resume-parser.js',
    'src/documents.js',
    'vendor/pdf.min.mjs',
    'vendor/pdf.worker.min.mjs',
    'vendor/fflate.mjs',
    'vendor/README.md',
    'vendor/LICENSE-fflate.txt',
    'vendor/LICENSE-pdfjs.txt',
    'vendor/cmaps/LICENSE',
    ...tree.filter((file) => /^vendor\/cmaps\/[a-zA-Z0-9_-]+\.bcmap$/.test(file))
  );
}
for (const file of tree) if (!files.includes(file)) throw Error('检查新增文件后更新打包清单：' + file);
const zip = git('-c', 'core.autocrlf=false', 'archive', '--format=zip', commit, '--', ...files);
const sha = createHash('sha256').update(zip).digest('hex');
const out = path.resolve(process.argv[3] || path.join(root, 'release', tag));
fs.mkdirSync(out, { recursive: true });
const filename = 'ResumePilot-' + tag + '.zip';
function writeOnce(name, bytes) {
  const target = path.join(out, name);
  if (fs.existsSync(target)) {
    if (!fs.readFileSync(target).equals(bytes)) throw Error('已有不同内容的文件，请使用新目录：' + target);
  } else fs.writeFileSync(target, bytes, { flag: 'wx' });
}
writeOnce(filename, zip);
writeOnce(filename + '.sha256', Buffer.from(sha + '  ' + filename + '\n'));
console.log(JSON.stringify({ tag, commit, filename, out, sha, bytes: zip.length }, null, 2));
