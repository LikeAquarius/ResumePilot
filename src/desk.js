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
import { encode, decode, download } from './backup.js';
async function profiles() {
  const lib = await db.library(),
    name = input('输入新简历名称'),
    list = box('list');
  async function change(action, id, params) {
    await db.editLibrary(action, id, params);
    await render();
    note('简历库已更新。当前简历用于填充，默认简历会在下次启动浏览器时选中。');
  }
  const view = box(
    '',
    heading('我的简历', '个人资料、证件与教育经历默认共享。求职意向、项目、实习、照片和自我评价各自独立。'),
    box(
      'card',
      box(
        'tools',
        el('h2', '', '简历库 · ' + lib.items.length),
        box(
          'inline',
          name,
          button('新建简历', () => change('new', lib.active, { title: name.value }), 'primary')
        )
      ),
      list
    )
  );
  for (const item of lib.items) {
    const id = item.id,
      info = desc(
        item.title,
        [
          id === lib.preferred ? '★ 默认' : '',
          item.own.length ? '独立字段 ' + item.own.length + ' 项' : '使用公共资料',
        ]
          .filter(Boolean)
          .join(' · ')
      );
    const settings = el('details'),
      summary = el('summary', '', '设置独立字段'),
      checks = box('inline');
    const toggles = db.sharedFields.map(([key, title]) => {
      const i = input('', 'checkbox');
      i.checked = item.own.includes(key);
      const l = label(title, i);
      l.className = 'check';
      checks.append(l);
      return [key, i];
    });
    settings.append(
      summary,
      el('p', '', '勾选后单独维护，取消勾选会恢复公共值。'),
      checks,
      button('保存共享设置', async () => {
        if (await ask('更新共享设置？', '取消独立的字段将被公共值替换，操作前保留快照。', '确认更新'))
          await change('override', id, { own: toggles.filter(([, i]) => i.checked).map(([k]) => k) });
      })
    );
    const row = box(
      'entry',
      info,
      id === lib.active ? pill('使用中') : button('切换', () => change('switch', id)),
      button('编辑', async () => {
        if (id !== lib.active) await db.editLibrary('switch', id);
        location.href = 'editor.html';
      }),
      button('复制', async () => {
        const title = prompt('新简历名称', item.title + ' 副本');
        if (title) await change('copy', id, { title });
      }),
      button('重命名', async () => {
        const title = prompt('修改名称', item.title);
        if (title && title !== item.title) await change('rename', id, { title });
      })
    );
    if (id !== lib.preferred) row.append(button('设为默认', () => change('default', id)));
    if (lib.items.length > 1)
      row.append(
        button('删除', async () => {
          if (await ask('删除这份简历？', item.title + '。删除前保留上一个快照。', '删除'))
            await change('remove', id);
        })
      );
    row.append(settings);
    list.append(row);
  }
  return view;
}
async function backups() {
  const password = input('至少 8 位，留空为明文', 'password'),
    picker = input('', 'file');
  password.autocomplete = 'new-password';
  picker.accept = '.json';
  const { snapshot, migrationBackup } = await chrome.storage.local.get(['snapshot', 'migrationBackup']);
  async function restore(data) {
    if (
      await ask(
        '恢复本机数据？',
        '将替换当前简历库、词库和投递记录，操作前保留一个本地快照。请先保存并关闭其他编辑页。',
        '恢复'
      )
    ) {
      await db.restoreBackup(data);
      await render();
      note('恢复完成。请重新打开已打开的编辑页。');
    }
  }
  const view = box(
    '',
    heading('备份与恢复', '包含简历、照片、字段规则和投递记录。备份文件只保存在你选择的位置。'),
    box(
      'card',
      el('h2', '', '本地文件'),
      el('p', '', '建议设置密码。明文文件含个人信息，密码遗失无法恢复加密备份。'),
      box(
        'inline',
        label('备份或恢复密码', password),
        button(
          '导出备份',
          async () => {
            if (
              !password.value &&
              !(await ask('导出明文备份？', '文件中可能包含完整证件号码、照片和地址。', '导出明文'))
            )
              return;
            download(
              'ResumePilot-' + new Date().toISOString().slice(0, 10) + '.json',
              await encode(await db.archive(), password.value)
            );
            password.value = '';
          },
          'primary'
        )
      ),
      box(
        'inline',
        label('选择备份文件', picker),
        button('恢复文件', async () => {
          if (!picker.files[0]) throw Error('请先选择文件');
          await restore(await decode(picker.files[0], password.value));
        })
      )
    )
  );
  const history = box(
    'card',
    el('h2', '', '自动快照'),
    el('p', '', '删除简历、恢复备份或更改共享范围前保留最近一次快照。导入前的草稿可在编辑页恢复。')
  );
  if (snapshot)
    history.append(
      box(
        'entry',
        desc('上次变更前', new Date(snapshot.time).toLocaleString()),
        button('恢复快照', () => restore(snapshot))
      )
    );
  if (migrationBackup)
    history.append(
      box(
        'entry',
        desc('升级前的简历', '仅恢复为一份新副本，不修改原有简历'),
        button('找回副本', async () => {
          await db.recoverLegacy();
          location.hash = 'profiles';
        })
      )
    );
  view.append(history);
  return view;
}
async function tracking() {
  const records = await db.jobs(),
    lib = await db.library();
  const search = input('搜索公司、职位和备注'),
    filter = select([['', '全部状态'], ...db.stages.map((x) => [x, x])]);
  const list = box('list'),
    form = box('card'),
    total = el('h2');
  form.hidden = true;
  function edit(job = {}) {
    const company = input('公司名称', 'text', job.company),
      role = input('职位', 'text', job.role),
      status = select(
        db.stages.map((x) => [x, x]),
        job.status || '待投递'
      );
    const names = new Set(lib.items.map((x) => x.title));
    if (job.profile) names.add(job.profile);
    const profile = select(
      [...names].map((x) => [x, x]),
      job.profile || db.active(lib).title
    );
    const url = input('https://', 'url', job.url),
      applied = input('', 'date', job.applied),
      next = input('', 'datetime-local', job.next),
      memo = input('联系人、进度等', 'text', job.note);
    form.replaceChildren(
      el('h2', '', job.id ? '修改记录' : '添加记录'),
      box(
        'inline',
        label('公司', company),
        label('岗位', role),
        label('投递状态', status),
        label('使用简历', profile)
      ),
      box('inline', label('投递日期', applied), label('笔试或面试时间', next), label('招聘链接', url)),
      box(
        'inline',
        label('备注', memo),
        button('取消', () => (form.hidden = true)),
        button(
          '保存记录',
          async () => {
            const item = {
              ...job,
              company: company.value.trim(),
              role: role.value.trim(),
              status: status.value,
              profile: profile.value,
              url: url.value.trim(),
              applied: applied.value,
              next: next.value,
              note: memo.value,
            };
            if (!item.company || !item.role) throw Error('请填写公司及岗位');
            const result = await db.saveJob(item);
            if (result.duplicate) {
              if (
                !(await ask(
                  '可能重复投递',
                  result.job.company + ' · ' + result.job.role + ' 已有记录，仍要保存吗？',
                  '仍然保存'
                ))
              )
                return;
              await db.saveJob(item, 'force');
            }
            await render();
            note('已保存投递记录');
          },
          'primary'
        )
      )
    );
    form.hidden = false;
    company.focus();
    form.scrollIntoView({ block: 'nearest' });
  }
  const filtered = () =>
    records.filter(
      (j) =>
        (!filter.value || filter.value === j.status) &&
        [j.company, j.role, j.note, j.profile]
          .join(' ')
          .toLowerCase()
          .includes(search.value.trim().toLowerCase())
    );
  function draw() {
    list.replaceChildren();
    const items = filtered();
    total.textContent = '投递列表 · ' + items.length;
    for (const j of items) {
      const info = desc(
        j.company + ' · ' + j.role,
        [j.applied || j.created, j.profile, j.next ? '日程 ' + j.next.replace('T', ' ') : '', j.note]
          .filter(Boolean)
          .join('  /  ')
      );
      if (/^https?:\/\//i.test(j.url)) {
        const a = el('a', '', '招聘页面 ↗');
        a.href = j.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        info.append(a);
      }
      list.append(
        box(
          'entry',
          info,
          pill(j.status),
          button('编辑', () => edit(j)),
          button('删除', async () => {
            if (await ask('删除本地记录？', j.company + ' · ' + j.role, '删除')) {
              await db.saveJob(j, 'remove');
              await render();
            }
          })
        )
      );
    }
    if (!items.length)
      list.append(el('p', 'entry', '暂无匹配的投递记录。可以添加收藏，或在招聘页使用自动填充。'));
  }
  search.oninput = filter.onchange = draw;
  draw();
  const stats = box('stats');
  for (const [name, count] of [
    ['全部记录', records.length],
    ['已投递', records.filter((j) => j.applied).length],
    ['笔试与面试', records.filter((j) => ['笔试', '一面', '二面', '终面'].includes(j.status)).length],
    ['Offer', records.filter((j) => j.status === 'Offer').length],
  ])
    stats.append(desc(count, name));
  return box(
    '',
    box(
      'tools',
      heading('投递记录', '填充成功后记录为「填写中」。请在网站提交后自行确认投递状态。'),
      button('＋ 添加记录', () => edit(), 'primary')
    ),
    stats,
    form,
    box(
      'card',
      box(
        'tools',
        total,
        box(
          'tools',
          search,
          filter,
          button('导出 Excel', async () => {
            const { exportJobs } = await import('./jobs-export.js');
            exportJobs(filtered());
          })
        )
      ),
      list
    )
  );
}
const pages = { rules: dictionary, profiles, backups, jobs: tracking };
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
