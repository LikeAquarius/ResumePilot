// 在 release 目录生成可双击打开的独立示例，所有数据均来自演示代码。
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const dev = JSON.parse(read('manifest.json')).name === 'ResumePilot_test';
const inline = ['data', 'ui', 'controls', 'engine', 'popup']
  .map((file) =>
    read('src/' + file + '.js')
      .replace(/^import .*;$/gm, '')
      .replace(/^export /gm, '')
  )
  .join('\n;\n');
const html = read('demo.html')
  .replace(/<link rel="stylesheet" href="(.*?)" \/>/g, (_, name) => '<style>' + read(name) + '</style>')
  .replace('<body class="demo">', dev ? '<body class="demo" data-channel="test">' : '<body class="demo">')
  .replaceAll(
    'assets/logo.svg',
    'data:image/svg+xml;base64,' +
      Buffer.from(read(dev ? 'tools/test-icons/logo.svg' : 'assets/logo.svg')).toString('base64')
  )
  .replace(/<script [^>]*><\/script>/g, '')
  .replace(/<a href="editor.html"[^>]*>[\s\S]*?<\/a>/, '<span class="badge">离线演示</span>')
  .replace('</body>', () => '<script type="module">\n' + inline + '\n</script></body>');
const release = path.join(root, 'release');
fs.mkdirSync(release, { recursive: true });
fs.writeFileSync(path.join(release, dev ? 'ResumePilot_test-试填示例.html' : '试填示例.html'), html);
