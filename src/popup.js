import { read, compile, blank, needsIdConsent } from './data.js';
import { $, el, icon, ask } from './ui.js';

const demo = document.body.classList.contains('demo');
const workspace = demo ? null : await import('./workspace.js');
const profile = blank();
if (demo) {
  Object.assign(profile.base, {
    name: '林知夏',
    gender: '女',
    phone: '13800000000',
    email: 'lin@example.com',
    city: '深圳',
    birth: '2001-04-18',
    intro: '喜欢从电路设计到调试验证的完整过程。',
  });
  profile.custom.push({ name: '作品集', aliases: '个人作品链接', value: 'https://example.com/projects' });
  profile.project.push(
    { name: '可调数字电源', role: '硬件设计', detail: '搭建测试电路，记录负载变化下的输出电压。' },
    { name: '温度记录仪' }
  );
  $('demo').hidden = true;
  $('badge').textContent = '虚构资料';
}
const panel = document.body.classList.contains('panel');
let controller;
let selectedProfile;
let items,
  tabId,
  hasPrivate,
  documentToken,
  generation = 0,
  windowId;
function resetPage() {
  controller?.reset();
  $('tracked').hidden = true;
  generation++;
  documentToken = undefined;
  $('includePrivate').checked = false;
  $('report').hidden = true;
  $('tabs').replaceChildren();
  $('results').replaceChildren();
  $('undo').disabled = true;
  $('confirm').close();
  hideReport();
  message();
}
if (!demo) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  tabId = tab?.id;
  windowId = tab?.windowId;
  controller = await (await import('./control-ui.js')).setup(() => tabId, message);
  (await import('./attachments.js')).setup(() => ({ tabId, generation }));
  window.addEventListener('resume-report', ({ detail }) => {
    if (detail.profileId === selectedProfile?.id) show(detail);
  });
  const pin = $('pin');
  pin.hidden = !chrome.sidePanel?.open;
  if (panel) {
    pin.title = '恢复普通弹窗';
    pin.setAttribute('aria-label', pin.title);
    pin.setAttribute('aria-pressed', 'true');
    chrome.tabs.onActivated.addListener((info) => {
      if (info.windowId !== windowId) return;
      tabId = info.tabId;
      resetPage();
      message('已切换网页。如无法填充，请在目标页点击测试版图标授权。');
    });
    chrome.tabs.onUpdated.addListener((id, change) => {
      if (id === tabId && (change.status === 'loading' || change.url)) resetPage();
    });
  }
  pin.onclick = async () => {
    try {
      if (panel) {
        await chrome.storage.local.set({ pinned: false });
        await chrome.action.setPopup({ popup: 'popup.html' });
        if (chrome.sidePanel.close) await chrome.sidePanel.close({ windowId });
        else window.close();
      } else {
        const opening = chrome.sidePanel.open({ windowId });
        await Promise.all([opening, chrome.storage.local.set({ pinned: true })]);
        window.close();
      }
    } catch {
      await chrome.storage.local.set({ pinned: false });
      message('已恢复弹窗模式。可使用浏览器侧栏的关闭按钮。', true);
    }
  };
}
async function refresh() {
  const lib = demo ? null : await workspace.library();
  if (lib) {
    selectedProfile = workspace.active(lib);
    const picker = $('profilePicker');
    picker.replaceChildren(
      ...lib.items.map(
        (item) =>
          new Option(
            (item.id === lib.preferred ? '★ ' : '') + item.title,
            item.id,
            false,
            item.id === lib.active
          )
      )
    );
    picker.onchange = safe(async () => {
      resetPage();
      await workspace.editLibrary('switch', picker.value);
      await refresh();
    });
  }
  const resume = demo ? profile : selectedProfile.data;
  const { entries } = compile(resume);
  // 证件号码仅通过自动匹配写入，不在任意字段的手动候选中展示。
  items = entries.filter((a) => a.value && a.key !== 'idNumber');
  const count = entries.filter((a) => a.value).length;
  hasPrivate = !!resume.base.idNumber?.trim() && needsIdConsent(resume.base);
  if (!demo) {
    $('privateChoice').hidden = !hasPrivate;
    $('consentLabel').textContent = resume.base.idType?.includes('身份证')
      ? '本次填写身份证号'
      : '本次填写证件号码（请核对类型和号码）';
  }
  $('person').textContent = resume.base.name || '我的简历';
  $('avatar').replaceChildren(resume.base.name?.trim()[0] || icon('base'));
  $('count').textContent =
    count || hasPrivate
      ? '可填 ' + count + ' 项资料' + (hasPrivate ? ' · 证件号码需勾选' : '')
      : '尚未添加资料';
  return resume;
}
function message(text = '', error = false) {
  $('notice').textContent = text;
  $('notice').classList.toggle('error', error);
}
async function run(action, arg) {
  if (['manual', 'undo', 'locate', 'retry'].includes(action)) arg = { ...arg, token: documentToken };
  if (demo) return globalThis.resumePilot(action, arg);
  const epoch = generation;
  const target = { tabId };
  if (panel) {
    const [current] = await chrome.tabs.query({ active: true, windowId });
    if (current?.id !== target.tabId || epoch !== generation) throw Error('tab changed');
  }
  if (action === 'scan' || action === 'diagnose') {
    // 兼容此前从仓库根目录加载的扩展，以及独立安装的正式版。
    const files = ['controls', 'engine'].map((name) =>
      decodeURIComponent(new URL('src/' + name + '.js', location.href).pathname.slice(1))
    );
    const [doc] = await chrome.scripting.executeScript({ target, files });
    if (epoch !== generation) throw Error('tab changed');
    target.documentIds = [doc.documentId];
    if (action === 'scan') arg.task = await controller.start(doc.documentId, target.tabId);
  }
  try {
    if (epoch !== generation) throw Error('tab changed');
    const [output] = await chrome.scripting.executeScript({
      target,
      func: (op, payload) => globalThis.resumePilot?.(op, payload),
      args: [action, arg ?? null],
    });
    if (epoch !== generation) throw Error('tab changed');
    if (!output?.result && action !== 'status') throw Error('page changed');
    return output?.result;
  } finally {
    if (action === 'scan' && arg.task) await controller.finish(arg.task, target.tabId);
  }
}
function safe(handler) {
  return async () => {
    try {
      await handler();
    } catch (err) {
      if (err.control) return message(err.message, true);
      message(
        panel
          ? '请在目标招聘页点击测试版工具栏图标，再回到侧栏操作。'
          : '此页无法操作。请打开普通招聘网页，或刷新页面后再试。',
        true
      );
    }
  };
}
async function choose(row, value, mapping) {
  const epoch = generation;
  const preview = await run('manual', { id: row.id, value });
  if (preview.error) return message(preview.error, true);
  if (
    !(await ask(
      row.label,
      '原内容：' + (preview.before || '空') + '\n新内容：' + preview.after,
      preview.before ? '确认替换' : '确认填入'
    ))
  )
    return;
  if (epoch !== generation) return;
  const reply = await run('manual', { id: row.id, value, confirm: preview.before });
  if (reply.error) return message(reply.error, true);
  show(reply);
  if (mapping) {
    await workspace.putRule(mapping);
    message('已记住字段对应关系。可在「词库」修改或删除。');
  }
}
function renderRows(rows) {
  const list = $('results');
  list.replaceChildren();
  for (const row of rows) {
    const line = el('div', 'row'),
      info = el('div');
    info.append(
      el('strong', '', (row.required && row.state === 'skip' ? '必填 · ' : '') + row.label),
      el('p', '', row.reason)
    );
    line.append(info);
    list.append(line);
    if (row.id && !demo) {
      const locate = el('button', 'jump', '定位');
      locate.title = [row.kind, row.candidate].filter(Boolean).join(' · ');
      locate.onclick = safe(async () => {
        const reply = await run('locate', { id: row.id });
        if (reply.error) message(reply.error, true);
      });
      line.append(locate);
      if (row.retry) {
        const retry = el('button', '', '重试');
        retry.onclick = safe(async () => {
          retry.disabled = true;
          try {
            const entry = items.find((x) => x.id === row.retry);
            const reply = await run('retry', { id: row.id, entry });
            if (reply.error) return message(reply.error, true);
            show(reply);
          } finally {
            retry.disabled = false;
          }
        });
        line.append(retry);
      }
    }
    if (!row.manual || !items.length) continue;
    const action = el('button', '', row.state !== 'skip' ? '替换' : '指定');
    line.append(action);
    action.onclick = () => {
      const existing = line.nextElementSibling;
      if (existing?.classList.contains('choose')) return existing.remove();
      const box = el('div', 'choose'),
        select = el('select'),
        btn = el('button', 'primary', '预览');
      select.setAttribute('aria-label', '选择资料项');
      select.append(new Option('选择简历资料', ''));
      for (const item of items)
        select.append(new Option(item.title, item.id, false, item.id === row.suggest));
      const once = el('textarea');
      if (row.editable) {
        once.placeholder = '仅本次填写，不保存到简历';
        once.setAttribute('aria-label', '本次填写内容');
        once.value = items.find((a) => a.id === select.value)?.value || '';
        select.onchange = () => {
          once.value = items.find((a) => a.id === select.value)?.value || '';
        };
      }
      const remember = el('input'),
        memory = el('label', 'memory'),
        scope = el('select');
      remember.type = 'checkbox';
      remember.checked = true;
      scope.append(new Option('仅当前网站', 'site'), new Option('所有网站', 'all'));
      memory.append(remember, '记住匹配', scope);
      function rule() {
        const chosen = items.find((x) => x.id === select.value);
        if (
          !row.learn ||
          demo ||
          !chosen ||
          chosen.k !== row.learn.section ||
          chosen.k === 'custom' ||
          chosen.key === 'idType' ||
          (row.editable && once.value !== chosen.value)
        )
          return;
        return {
          ...row.learn,
          host: scope.value === 'all' ? '*' : row.learn.host,
          field: chosen.k + '.' + chosen.key,
          source: 'learned',
        };
      }
      const toggle = () => {
        memory.hidden = !rule();
      };
      select.addEventListener('change', toggle);
      once.addEventListener('input', toggle);
      toggle();
      btn.onclick = safe(async () => {
        const chosen = items.find((a) => a.id === select.value);
        if (row.editable) {
          const value = once.value.trim();
          if (!value) return message('请填写本次内容或选择简历资料。', true);
          if (row.limit >= 0 && value.length > row.limit)
            return message('请缩短至 ' + row.limit + ' 字以内。', true);
          await choose(row, value, remember.checked && rule());
        } else if (chosen) await choose(row, chosen.value, remember.checked && rule());
        else message('请先选择一项资料。', true);
      });
      box.append(select, btn);
      if (row.editable)
        box.append(
          once,
          el('small', '', '只用于本次申请' + (row.limit >= 0 ? ' · 上限 ' + row.limit + ' 字' : ''))
        );
      box.append(memory);
      line.after(box);
      box.scrollIntoView({ block: 'nearest' });
    };
  }
  if (!rows.length) list.append(el('p', '', '没有此类字段'));
}
function show(report) {
  if (report.error) return message(report.error, true);
  if (!demo && report.log) {
    $('controlLog').hidden = false;
    $('controlLog').textContent = report.log;
  }
  documentToken = report.token;
  const { rows, undo } = report;
  const done = rows.filter((x) => x.state !== 'skip').length;
  message(
    [rows.length && !demo ? '已填写或保留 ' + done + ' / ' + rows.length + ' 项' : '', report.message]
      .filter(Boolean)
      .join(' · ')
  );
  $('undo').disabled = !undo;
  $('report').hidden = !rows.length;
  $('tabs').replaceChildren();
  for (const [key, title] of [
    ['filled', '已填充'],
    ['kept', '已保留'],
    ['skip', '需处理'],
  ]) {
    const entries = rows.filter((row) => row.state === key);
    const tab = el('button', '', title + ' ' + entries.length);
    $('tabs').append(tab);
    tab.onclick = () => {
      for (const b of $('tabs').children) b.setAttribute('aria-pressed', String(b === tab));
      renderRows(entries);
    };
  }
  const index = ['filled', 'kept', 'skip'].findIndex((k) => rows.some((row) => row.state === k));
  if (index !== -1) $('tabs').children[index].click();
}
function hideReport() {
  if (demo) return;
  $('diagPanel').hidden = true;
  $('diagnose').setAttribute('aria-expanded', 'false');
  $('diagnose').textContent = '网页诊断';
  $('downloadDiag').onclick = null;
}
if (!demo)
  $('diagnose').onclick = safe(async () => {
    if (!$('diagPanel').hidden) return hideReport();
    const report = await run('diagnose', compile(blank()));
    $('diagTitle').textContent = report.site + ' · 检测到 ' + report.fields.length + ' 个相关控件';
    $('diagList').replaceChildren(
      ...report.fields.map((f) =>
        el(
          'div',
          '',
          [f.field, f.level, f.type, f.state, f.hint, f.private ? '按证件类型核对' : '']
            .filter(Boolean)
            .join(' · ')
        )
      )
    );
    $('downloadDiag').onclick = () => {
      const link = document.createElement('a');
      link.download = 'ResumePilot-diagnostic.json';
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
      );
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    $('diagPanel').hidden = false;
    $('diagnose').setAttribute('aria-expanded', 'true');
    $('diagnose').textContent = '收起诊断';
  });
$('fill').onclick = safe(async () => {
  hideReport();
  if (!demo) $('tracked').hidden = true;
  $('fill').disabled = true;
  try {
    const epoch = generation;
    const initialId = selectedProfile?.id;
    const once = !demo && hasPrivate && $('includePrivate').checked;
    if (!demo) $('includePrivate').checked = false;
    const resume = await refresh();
    if (epoch !== generation || initialId !== selectedProfile?.id) return;
    if (!items.length && !hasPrivate) return message('请先打开「管理简历」，填写并保存资料。', true);
    message('正在匹配并核对表单，请保持页面打开…');
    const mappings = demo ? [] : await workspace.getRules();
    if (epoch !== generation) return;
    const report = await run('scan', { ...compile(resume, once), mappings, profileId: initialId });
    show(report);
    if (report.stopped) return;
    if (!demo && report.rows?.some((x) => x.state === 'filled')) {
      try {
        const info = await run('jobInfo', { token: report.token });
        if (!info.url || epoch !== generation) return;
        const { job, duplicate } = await workspace.saveJob(
          { ...info, profile: selectedProfile.title, status: '填写中' },
          'auto'
        );
        if (epoch !== generation) return;
        const line = $('tracked'),
          label = el('span', '', (duplicate ? '已有记录 · ' : '') + job.status + ' · ' + job.role);
        label.title = job.company + ' · ' + job.role;
        line.replaceChildren(label);
        line.hidden = false;
        if (job.status === '填写中') {
          const mark = el('button', '', '标记已投递');
          mark.onclick = safe(async () => {
            if (
              !(await ask(
                '已在招聘网站提交？',
                job.company + ' · ' + job.role + '。只更新本地记录，不操作网页。',
                '标记已投递'
              ))
            )
              return;
            const current = (await workspace.jobs()).find((x) => x.id === job.id);
            if (current?.status !== '填写中') return message('投递记录已变化，请前往投递记录核对。');
            await workspace.saveJob({ ...current, status: '已投递' }, 'force');
            label.textContent = '已投递 · ' + job.role;
            mark.remove();
          });
          line.append(mark);
        }
      } catch {
        message('表单已处理，投递记录未更新，请手动核对。', true);
      }
    }
  } finally {
    $('fill').disabled = false;
  }
});
$('undo').onclick = safe(async () => {
  hideReport();
  show(await run('undo'));
});
await refresh();
if (!items.length && !hasPrivate) message('从「管理简历」开始，或先用虚构资料试填。');
if (!demo) {
  try {
    const previous = await run('status');
    if (previous?.profileId === selectedProfile.id && (previous.rows.length || previous.undo)) show(previous);
  } catch {
    /* 受限页面在用户点击时提示。 */
  }
}
if (!demo)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.library) return;
    resetPage();
    refresh().catch(() => message('简历读取失败', true));
  });
