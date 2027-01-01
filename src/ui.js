// 两个分支使用同一套界面代码，测试标识由插件清单决定。
if (
  globalThis.chrome?.runtime?.getManifest?.().name === 'ResumePilot_test' ||
  document.body.dataset.channel === 'test'
) {
  document.title = document.title.replace('正式版', 'ResumePilot_test');
  document.body.classList.add('test-channel');
  const brand = document.querySelector('.brand');
  if (brand) {
    brand.lastChild.textContent = 'ResumePilot_test';
    if (location.protocol === 'chrome-extension:') {
      brand.querySelector('img').src = 'tools/test-icons/logo.svg';
      document.querySelector('link[rel="icon"]').href = 'tools/test-icons/logo.svg';
    }
  }
  for (const node of document.querySelectorAll('.caption, #badge')) {
    node.textContent = node.textContent.replace('正式版', '测试版');
  }
}
const paths = {
  pin: 'M8 3h8l-1 8 4 3v2H5v-2l4-3-1-8 M12 16v6',
  campus: 'M3 21h18 M5 21V8l7-5 7 5v13 M9 21v-6h6v6 M10 10h4',
  variants: 'M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5',
  base: 'M20 21v-2a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  education: 'm2 9 10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v7',
  work: 'M9 7V4h6v3 M4 7h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V9q0-2 2-2 M2 12q10 5 20 0 M12 13v3',
  intern: 'M7 4H4v17h16V4h-3 M9 2h6v5H9z M8 12h8 M8 16h5',
  project: 'M3 5h7l2 3h9v12H3z M3 11h18',
  award: 'M6 3h12v5q0 7-6 7T6 8z M6 5H2q0 7 5 7 M18 5h4q0 7-5 7 M12 15v5 M8 21h8',
  cert: 'M19 9A7 7 0 1 1 5 9a7 7 0 0 1 14 0 M8 15l-1 7 5-3 5 3-1-7 M9 9l2 2 4-4',
  custom: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 17.5h7 M17.5 14v7',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  check: 'm5 12 4 4L20 5',
  plus: 'M12 5v14 M5 12h14',
  open: 'M6 18 18 6 M7 6h11v11',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 16v-4 M12 8h.01',
  up: 'm6 10 6-6 6 6 M12 4v16',
  down: 'm6 14 6 6 6-6 M12 20V4',
  delete: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  test: 'M3 4h18v16H3z M3 9h18 M7 6.5h.1 M8 14h8',
  fill: 'm4 20 13-13 2 2L6 22z M6 3v6 M3 6h6 M17 15v6 M14 18h6 M18 2h3',
  undo: 'M4 5v7h7 M4 12a8 8 0 1 1 2 7',
};
export const $ = (id) => document.getElementById(id);
export function el(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
export function documentTypeSelect(current) {
  const field = el('select');
  const choices = new Set([
    '身份证',
    '护照',
    '港澳居民来往内地通行证',
    '台湾居民来往大陆通行证',
    '港澳居民居住证',
    '台湾居民居住证',
    '外国人永久居留身份证',
    '军官证',
    '其他',
    current,
  ]);
  field.append(new Option('请选择证件类型', ''));
  for (const value of choices) if (value) field.append(new Option(value, value));
  field.value = current || '';
  return field;
}
export function icon(key) {
  const ns = 'http://www.w3.org/2000/svg';
  const node = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24',
    stroke: 'currentColor',
    fill: 'none',
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    node.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[key]);
  node.append(path);
  return node;
}
for (const n of document.querySelectorAll('[data-icon]')) n.append(icon(n.dataset.icon));
export function ask(title, detail, accept) {
  const d = $('confirm');
  $('question').textContent = title;
  $('detail').textContent = detail;
  $('accept').textContent = accept;
  d.returnValue = '';
  d.showModal();
  return new Promise((resolve) =>
    d.addEventListener('close', () => resolve(d.returnValue === 'yes'), { once: true })
  );
}
