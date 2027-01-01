import { $, el, ask } from './ui.js';
import * as db from './workspace.js';
let timer;
function note(s) {
  $('note').textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($('note').textContent = ''), 5500);
}
const run = (fn) => async () => {
  try {
    await fn();
  } catch (e) {
    note(e.message || '操作未完成，请检查存储空间');
  }
};
function button(text, fn, cls = 'small') {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = run(fn);
  return b;
}
function box(cls, ...children) {
  const b = el('div', cls);
  b.append(...children);
  return b;
}
function input(placeholder = '', type = 'text', value = '') {
  const i = el('input');
  i.type = type;
  i.placeholder = placeholder;
  i.value = value;
  return i;
}
function select(options, value) {
  const s = el('select');
  for (const [v, t] of options) s.append(new Option(t, v));
  if (value != null) s.value = value;
  return s;
}
function label(title, i) {
  const l = el('label', '', title);
  l.append(i);
  return l;
}
const heading = (title, help) => box('', el('h1', '', title), el('p', '', help));
const desc = (title, help) => box('', el('strong', '', title), el('p', '', help));
const pill = (t) => el('span', 'pill', t);
async function dictionary() {
  const rules = await db.getRules(),
    target = select(db.catalog.map((x) => [x.field, x.title])),
    name = input('例如 家庭户口登记区域'),
    host = input('留空适用所有网站'),
    search = input('搜索字段或别名'),
    list = box('list'),
    builtins = box('list');
  let previous;
  const clear = () => {
    name.value = '';
    host.value = '';
    previous = undefined;
    save.textContent = '添加规则';
  };
  const save = button(
    '添加规则',
    async () => {
      const section = target.value.split('.')[0];
      await db.putRule(
        {
          field: target.value,
          host: host.value.trim().toLowerCase() || '*',
          section,
          label: name.value.trim(),
          source: 'manual',
        },
        previous
      );
      await render();
      note('已保存对应关系，下次填充生效');
    },
    'primary'
  );
  const view = box(
    '',
    heading('字段词库', '优先使用当前网站的规则。家乡、户籍、籍贯和生源地分别核对，记忆仅保存对应关系。'),
    box(
      'card',
      el('h2', '', '添加或修改对应关系'),
      box(
        'inline',
        label('网页字段', name),
        label('使用简历字段', target),
        label('网站域名', host),
        save,
        button('清空', clear)
      )
    ),
    box('card', box('tools', el('h2', '', '我的规则 · ' + rules.length), search), list),
    box('card', el('h2', '', '内置同义词'), builtins)
  );
  search.oninput = () => {
    const match = (text) => text.toLowerCase().includes(search.value.trim().toLowerCase());
    list.replaceChildren();
    builtins.replaceChildren();
    for (const r of rules) {
      const title = db.catalog.find((x) => x.field === r.field)?.title;
      if (!title || !match(title + r.label + r.host)) continue;
      list.append(
        box(
          'entry',
          desc(r.label + ' → ' + title, r.host === '*' ? '所有网站' : r.host),
          pill(r.source === 'manual' ? '自定义' : '已学习'),
          button('修改', () => {
            name.value = r.label;
            target.value = r.field;
            host.value = r.host === '*' ? '' : r.host;
            previous = r.id;
            save.textContent = '保存修改';
            name.focus();
          }),
          button('删除', async () => {
            if (await ask('删除规则？', r.label, '删除')) {
              await db.removeRule(r.id);
              await render();
            }
          })
        )
      );
    }
    if (!list.childElementCount)
      list.append(el('p', 'entry', '没有匹配的规则。在填充结果中指定字段时，可勾选「记住匹配」。'));
    for (const x of db.catalog)
      if (match(x.title + x.aliases.join(' ')))
        builtins.append(
          box(
            'entry',
            desc(x.title, x.aliases.join('、') || '仅匹配标准名称'),
            button('加别名', () => {
              clear();
              target.value = x.field;
              name.focus();
            })
          )
        );
  };
  search.oninput();
  return view;
}
const pages = { rules: dictionary };
let epoch = 0;
async function render() {
  const now = ++epoch,
    key = Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'rules';
  for (const a of $('pages').children) a.classList.toggle('active', a.hash === '#' + key);
  const content = await pages[key]();
  if (epoch === now) $('view').replaceChildren(content);
}
window.onhashchange = run(render);
await run(render)();
