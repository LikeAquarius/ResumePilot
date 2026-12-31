import { keys, schema, read } from './data.js';
import { $, el, icon, ask } from './ui.js';
import { setupImport } from './import-ui.js';

let saved = await read(),
  data = structuredClone(saved),
  section = 'base',
  dirty = false;
let importPending = false;
const backupKey = 'beforeLastImport';
// 浏览器存储返回对象时可能重排属性，只有字段值或数组顺序变化才算其他窗口修改。
function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b))
    return false;
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((key) => Object.hasOwn(b, key) && sameData(a[key], b[key]))
  );
}
const restore = $('restoreImport');
restore.hidden = !(await chrome.storage.local.get(backupKey))[backupKey];
setupImport(
  () => data,
  (draft, count) => {
    data = draft;
    importPending = true;
    section = 'base';
    changed();
    status('已加入 ' + count + ' 项，请核对后保存', true);
    render();
    window.scrollTo(0, 0);
  }
);
restore.onclick = async () => {
  if (
    !(await ask('载入上次导入前的简历？', '这会替换当前草稿。核对后保存才会生效，也可取消修改。', '载入草稿'))
  )
    return;
  const backup = (await chrome.storage.local.get(backupKey))[backupKey];
  if (!backup) return status('找不到恢复记录', true);
  data = backup;
  section = 'base';
  importPending = true;
  changed();
  render();
  status('已载入备份，请核对后保存', true);
};
const hints = {
  name: '填写姓名',
  gender: '如 男、女',
  phone: '常用手机号码',
  email: 'name@example.com',
  city: '如 深圳',
  target: '如 硬件工程师',
  location: '如 深圳、广州',
  salary: '如 12K–18K',
  website: 'https://',
  skills: '列出熟悉的工具、技术与应用经验',
  intro: '概括你的专业背景、优势与求职方向',
  aliases: '多个名称用逗号分隔，如 个人作品链接，作品集地址',
};
function status(text, warn = false) {
  $('status').textContent = text;
  $('status').dataset.tone = warn ? 'warn' : '';
}
function changed() {
  dirty = true;
  $('reset').disabled = $('save').disabled = false;
  status('有未保存的修改', true);
}
function clean(message) {
  dirty = false;
  $('reset').disabled = $('save').disabled = true;
  status(message);
}
function navigation() {
  $('nav').replaceChildren();
  for (const k of keys) {
    const b = el('button');
    b.append(icon(k), schema[k].title);
    b.setAttribute('aria-current', String(section === k));
    if (k !== 'base' && data[k].length) b.append(el('small', '', data[k].length));
    b.onclick = () => {
      section = k;
      render();
      window.scrollTo(0, 0);
    };
    $('nav').append(b);
  }
}
function inputs(row, fields) {
  const grid = el('div', 'fields');
  for (const [key, title, type] of fields) {
    const wrap = el('label', type === 'area' ? 'wide' : '', title);
    const field = el(type === 'area' ? 'textarea' : 'input');
    if (type !== 'area') field.type = type;
    field.value = row[key] || '';
    field.placeholder =
      section === 'base'
        ? hints[key] || ''
        : section === 'custom' && key === 'name'
          ? '如 作品集'
          : key === 'aliases'
            ? hints.aliases
            : '';
    field.autocomplete = 'off';
    field.dataset.key = key;
    field.oninput = () => {
      row[key] = field.value;
      changed();
    };
    wrap.append(field);
    grid.append(wrap);
  }
  return grid;
}
function tool(name, title, callback, disabled = false) {
  const b = el('button');
  b.title = title;
  b.setAttribute('aria-label', title);
  b.append(icon(name));
  b.disabled = disabled;
  b.onclick = callback;
  return b;
}
function move(i, offset) {
  const list = data[section];
  list.splice(i + offset, 0, ...list.splice(i, 1));
  changed();
  render();
  $('panel').children[i + offset].scrollIntoView({ block: 'center' });
}
function render() {
  navigation();
  const s = schema[section];
  $('heading').textContent = s.title;
  $('hint').textContent = s.hint || '按显示顺序填入网页。取消勾选可保留记录并跳过填充。';
  $('add').hidden = section === 'base' || !data[section].length;
  const panel = $('panel');
  panel.replaceChildren();
  if (section === 'base') {
    for (const [title, fields] of [
      ['个人资料', s.fields.slice(0, 6)],
      ['求职偏好与链接', s.fields.slice(6, 10)],
      ['技能与简介', s.fields.slice(10)],
    ]) {
      const card = el('section', 'card');
      card.append(el('h2', 'subhead', title), inputs(data.base, fields));
      panel.append(card);
    }
    return;
  }
  const list = data[section];
  if (!list.length) {
    const empty = el('div', 'card empty'),
      add = el('button', 'primary', '添加' + s.title);
    add.onclick = addRecord;
    empty.append(
      icon(section),
      el('h2', '', '还没有' + s.title),
      el('p', '', '添加后可在网申页面直接使用。'),
      add
    );
    panel.append(empty);
  }
  list.forEach((row, i) => {
    const card = el('section', 'card'),
      head = el('div', 'record'),
      enable = el('label'),
      box = el('input'),
      actions = el('div', 'actions');
    box.type = 'checkbox';
    box.checked = row.enabled !== false;
    box.onchange = () => {
      row.enabled = box.checked;
      changed();
    };
    enable.append(box, '参与填充');
    actions.append(
      tool('up', '上移', () => move(i, -1), i === 0),
      tool('down', '下移', () => move(i, 1), i === list.length - 1),
      tool('delete', '删除', async () => {
        if (await ask('删除这条记录？', row[s.fields[0][0]] || s.title + ' ' + (i + 1), '删除')) {
          list.splice(i, 1);
          changed();
          render();
        }
      })
    );
    head.append(el('strong', '', s.title + ' ' + String(i + 1).padStart(2, '0')), enable, actions);
    card.append(head, inputs(row, s.fields));
    panel.append(card);
  });
}
function addRecord() {
  data[section].push({ enabled: true });
  changed();
  render();
  const card = $('panel').lastElementChild;
  card.scrollIntoView({ block: 'center' });
  card.querySelector('[data-key]').focus({ preventScroll: true });
}
$('add').onclick = addRecord;
$('reset').onclick = async () => {
  if (!(await ask('放弃未保存的修改？', '所有分类将恢复为上次保存的内容。', '放弃修改'))) return;
  saved = await read();
  data = structuredClone(saved);
  importPending = false;
  clean('已恢复');
  render();
};
$('save').onclick = async () => {
  try {
    const invalid = data.custom.findIndex((r) => !r.name?.trim() || !r.value?.trim());
    if (invalid !== -1) {
      section = 'custom';
      render();
      const target = $('panel').children[invalid];
      target.querySelector(!data.custom[invalid].name?.trim() ? 'input[data-key]' : 'textarea').focus();
      return status('请补全字段名称和内容', true);
    }
    const current = await read();
    if (!sameData(current, saved)) {
      if (
        !(await ask(
          '其他窗口已更新资料',
          '继续会覆盖其他窗口的修改。可取消并选择「取消修改」重新载入。',
          '覆盖保存'
        ))
      )
        return;
    }
    const snapshot = structuredClone(data);
    const before = JSON.stringify(data);
    for (const k of keys.slice(1)) {
      snapshot[k] = snapshot[k].filter((r) => schema[k].fields.some(([key]) => r[key]?.trim()));
    }
    const patch = { resume: snapshot };
    if (importPending) patch[backupKey] = current;
    await chrome.storage.local.set(patch);
    if (importPending) restore.hidden = false;
    importPending = false;
    saved = snapshot;
    if (before !== JSON.stringify(data)) return changed();
    data = structuredClone(snapshot);
    clean('已保存到本机');
    render();
  } catch {
    status('保存失败，请检查本地存储空间', true);
  }
};
window.addEventListener('beforeunload', (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (document.querySelector('dialog[open]')) return;
    $('save').click();
  }
});
render();
