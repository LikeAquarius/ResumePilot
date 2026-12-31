import { schema, keys, privateKeys } from './data.js';
import { $, el, ask, documentTypeSelect } from './ui.js';
import { parseResume, assignTargets } from './resume-parser.js';
import { extract } from './documents.js';

export function setupImport(getData, apply) {
  const dialog = $('importer'),
    list = $('mapRows'),
    start = $('importStart');
  let source,
    counts,
    controls = [],
    filtered = false,
    turn = 0;
  let last = null;
  let photoChoice, checkYears;
  const setting = $('showReview');
  chrome.storage.local.get('showImportReview').then((result) => {
    setting.checked = result.showImportReview !== false;
  });
  setting.onchange = async () => {
    try {
      await chrome.storage.local.set({ showImportReview: setting.checked });
    } catch {
      notify('无法保存开关设置，仅本次生效。');
    }
  };
  const forget = () => {
    last = null;
    $('quickInfo').hidden = true;
  };
  $('dismissQuick').onclick = forget;
  $('reviewLast').onclick = () => {
    if (!last) return;
    reset();
    dialog.showModal();
    preview(last.text, last.name, last.warning, true, last.parsed);
  };
  const notify = (text = '') => {
    $('importNotice').textContent = text;
  };
  function reset() {
    turn++;
    $('importTitle').textContent = '导入简历';
    $('importSub').textContent = '仅在本机读取，文件不会上传';
    start.hidden = false;
    $('importFoot').hidden = $('importReview').hidden = true;
    $('resumeFile').value = $('pasteText').value = $('rawText').value = '';
    controls = [];
    photoChoice = null;
    source = null;
    list.replaceChildren();
    notify();
    $('parseText').disabled = $('pickFile').disabled = false;
  }
  $('openImport').onclick = () => {
    reset();
    dialog.showModal();
  };
  $('importClose').onclick = () => dialog.close();
  dialog.onclose = () => {
    if (!dialog.open) reset();
  };
  $('reselect').onclick = reset;
  $('pickFile').onclick = () => $('resumeFile').click();
  $('resumeFile').onchange = (e) => load(e.target.files[0]);
  dialog.ondragover = (e) => e.preventDefault();
  dialog.ondrop = (e) => {
    e.preventDefault();
    if (!start.hidden && !$('pickFile').disabled) load(e.dataTransfer.files[0]);
  };
  $('parseText').onclick = () => preview($('pasteText').value, '粘贴的文字');
  async function load(file) {
    if (!file) return;
    const request = ++turn;
    notify('正在本地提取文字…');
    $('parseText').disabled = $('pickFile').disabled = true;
    try {
      const parsed = await extract(file);
      if (turn === request) preview(parsed.text, file.name, parsed.warning, false, parsed);
    } catch (e) {
      if (turn === request) notify(e.message);
    } finally {
      if (turn === request) {
        $('resumeFile').value = '';
        $('parseText').disabled = $('pickFile').disabled = false;
      }
    }
  }
  function preview(text, name, warning = '', force = false, parsed = {}) {
    if (!text.trim()) return notify('请先选择一份简历或粘贴文字。');
    let rows;
    try {
      rows = parsed.rows ? structuredClone(parsed.rows) : parseResume(text);
      checkYears = !!parsed.checkYears;
      for (const row of rows) if (row.k === 'base' && privateKeys.has(row.key)) row.review = true;
    } catch (e) {
      return notify(e.message);
    }
    source = structuredClone(getData());
    counts = assignTargets(rows, source);
    if (!force && !setting.checked) {
      // 快速模式不创建核对列表。只补充可信、唯一且格式有效的空白项。
      const draft = structuredClone(source);
      const seen = new Map();
      for (const row of rows) seen.set(row.target, (seen.get(row.target) || 0) + 1);
      let added = 0,
        pending = Number(!!parsed.photo && parsed.photo !== source.photo);
      for (const row of rows) {
        const { target, value } = row;
        if (target && oldValue(target) === value) continue;
        if (!target || row.review || oldValue(target) || seen.get(target) !== 1) {
          pending++;
          continue;
        }
        const [k, index, key] = target.split('.');
        const type = schema[k].fields.find((f) => f[0] === key)[2];
        if (type !== 'area') {
          const probe = el('input');
          probe.type = type;
          probe.value = value;
          if (probe.value !== value || !probe.validity.valid) {
            pending++;
            continue;
          }
        }
        if (k === 'base') {
          draft.base[key] = value;
          if (key === 'workYears') draft.base.workYearsPending = checkYears;
        } else {
          const group = rows.filter((r) => r.k === k && r.index === row.index);
          const main = group.find((r) => r.key === schema[k].fields[0][0]);
          if (!main || main.review || seen.get(main.target) !== 1) {
            pending++;
            continue;
          }
          if (!draft[k][index]) draft[k][index] = { enabled: true };
          draft[k][index][key] = value;
        }
        added++;
      }
      for (const k of keys.slice(1)) draft[k] = draft[k].filter(Boolean);
      last = { text, name, warning, parsed };
      dialog.close();
      if (added) apply(draft, added);
      $('quickInfo').hidden = false;
      $('quickText').textContent =
        '已加入草稿 ' + added + ' 项，待处理 ' + pending + ' 项。' + warning + ' 本次原文仅保留在当前页面。';
      window.scrollTo(0, 0);
      return;
    }
    $('importTitle').textContent = '核对导入内容';
    $('importSub').textContent = name + ' · 本地解析';
    $('rawText').value = text;
    start.hidden = true;
    $('importFoot').hidden = $('importReview').hidden = false;
    list.replaceChildren();
    controls = [];
    filtered = false;
    if (parsed.photo && parsed.photo !== source.photo) {
      const card = el('label', 'candidate portrait'),
        box = el('input'),
        img = el('img');
      box.type = 'checkbox';
      box.id = 'importPhoto';
      box.onchange = update;
      img.src = parsed.photo;
      img.alt = '照片预览';
      card.append(box, img, source.photo ? '替换本机照片' : '保存照片到本机，网页上传需手动选择');
      list.append(card);
      photoChoice = { box, value: parsed.photo };
    }
    for (const row of rows) append(row);
    update();
    list.scrollTop = 0;
    if (parsed.rows && rows.some((r) => privateKeys.has(r.key))) warning += '隐私项请勾选后导入。';
    notify(warning || (!rows.length ? '未识别出字段，请选中左侧文字手动添加。' : ''));
  }
  function targets(select) {
    select.append(new Option('请选择归属', ''), new Option('自定义字段（停用）', 'custom'));
    for (const k of keys.filter((k) => k !== 'custom')) {
      const group = el('optgroup');
      group.label = schema[k].title;
      const len = k === 'base' ? 1 : Math.max(1, counts[k]);
      for (let i = 0; i < len; i++) {
        const prefix =
          k === 'base'
            ? ''
            : schema[k].title + ' ' + (i + 1) + (i >= source[k].length ? '（新增）' : '') + ' · ';
        for (const [key, title] of schema[k].fields)
          group.append(new Option(prefix + title, [k, i, key].join('.')));
      }
      select.append(group);
    }
  }
  function oldValue(target) {
    const [k, index, key] = target.split('.');
    return k === 'base' ? source.base[key] || '' : source[k]?.[index]?.[key] || '';
  }
  function append(row) {
    const card = el('div', 'candidate'),
      top = el('div', 'candidate-head');
    const box = el('input'),
      select = el('select'),
      flag = el('span'),
      note = el('div', 'existing');
    const custom = el('input');
    custom.placeholder = '为这段内容起个名称，如 英语成绩';
    custom.value = row.label || '';
    custom.setAttribute('aria-label', '自定义字段名称');
    select.setAttribute('aria-label', '字段归属');
    targets(select);
    select.value = row.target || '';
    function valueField(value) {
      const input = select.value === 'base.0.idType' ? documentTypeSelect(value) : el('textarea');
      if (input.tagName === 'TEXTAREA') {
        input.rows = value.length > 36 || value.includes('\n') ? 3 : 1;
        input.value = value;
      }
      input.setAttribute('aria-label', input.tagName === 'SELECT' ? '证件类型' : '导入值');
      input.oninput = () => {
        inspect(false);
        update();
      };
      return input;
    }
    let field = valueField(row.value);
    box.type = 'checkbox';
    box.setAttribute('aria-label', '导入此项');
    const control = { card, box, select, field, custom, flag, note, row };
    controls.push(control);
    function inspect(initial) {
      const target = select.value,
        prior = oldValue(target);
      const same = !!prior && prior.trim() === field.value.trim();
      const sensitive = privateKeys.has(target.split('.')[2]);
      field.classList.toggle('conceal', target === 'base.0.idNumber');
      const conflict = !!prior && !same;
      custom.hidden = target !== 'custom';
      note.hidden = !prior;
      note.textContent = prior
        ? '现有值 · ' + (target === 'base.0.idNumber' ? '••••' + prior.slice(-4) : prior)
        : '';
      control.review = !target || !!row.review || conflict || target === 'custom' || row.target !== target;
      flag.textContent = !target
        ? '未归类'
        : same
          ? '已存在'
          : conflict
            ? '有冲突'
            : target === 'custom'
              ? '停用'
              : sensitive
                ? '隐私'
                : control.review
                  ? '待确认'
                  : '新增';
      card.dataset.kind = same ? 'same' : control.review ? 'review' : 'ready';
      box.disabled = !target || same;
      if (initial || box.disabled) box.checked = !box.disabled && !control.review;
    }
    inspect(true);
    select.onchange = () => {
      if ((select.value === 'base.0.idType') !== (field.tagName === 'SELECT')) {
        const replacement = valueField(field.value);
        field.replaceWith(replacement);
        control.field = field = replacement;
      }
      inspect(true);
      update();
    };
    box.onchange = update;
    top.append(box, select, flag);
    card.append(top, custom, field, note);
    if (row.source && row.source !== row.value) {
      const from = el('details');
      from.append(el('summary', '', '查看来源'), el('div', '', row.source));
      card.append(from);
    }
    list.append(card);
    return control;
  }
  function selectableBoxes() {
    const boxes = controls.filter((c) => !c.card.hidden && !c.box.disabled).map((c) => c.box);
    if (photoChoice) boxes.push(photoChoice.box);
    return boxes;
  }
  const selectAll = $('selectAll');
  selectAll.onchange = () => {
    for (const box of selectableBoxes()) box.checked = selectAll.checked;
    update();
  };
  function update() {
    const count = controls.filter((c) => c.box.checked).length + Number(!!photoChoice?.box.checked);
    const pending =
      controls.filter((c) => !c.box.checked && c.card.dataset.kind === 'review').length +
      Number(!!photoChoice && !photoChoice.box.checked);
    $('summary').textContent = '已选 ' + count + ' 项 · 待核对 ' + pending + ' 项';
    $('applyImport').disabled = !count;
    $('applyImport').textContent = '加入草稿 (' + count + ')';
    $('focusReview').textContent = filtered ? '显示全部' : '只看待确认';
    for (const c of controls) c.card.hidden = filtered && c.card.dataset.kind !== 'review';
    const boxes = selectableBoxes();
    const checked = boxes.filter((box) => box.checked).length;
    selectAll.disabled = !boxes.length;
    selectAll.checked = !!boxes.length && checked === boxes.length;
    selectAll.indeterminate = checked > 0 && checked < boxes.length;
    $('selectionLabel').textContent = selectAll.checked ? '取消全选' : filtered ? '全选当前' : '全选';
  }
  $('focusReview').onclick = () => {
    filtered = !filtered;
    update();
    list.scrollTop = 0;
  };
  $('takeText').onclick = () => {
    const raw = $('rawText'),
      value = raw.value.slice(raw.selectionStart, raw.selectionEnd).trim();
    if (!value) return notify('请先在原文中选中要添加的内容。');
    if (controls.length >= 320) return notify('本次项目较多，请分次导入。');
    const c = append({ value, review: true });
    update();
    c.select.focus();
    notify('请选择归属，核对后勾选此项。');
  };
  $('applyImport').onclick = async () => {
    const draft = structuredClone(source),
      used = new Set(),
      customs = new Set(draft.custom.map((r) => r.name?.trim()));
    const changes = [];
    let added = 0;
    if (photoChoice?.box.checked) {
      if (source.photo) changes.push('替换本机照片');
      draft.photo = photoChoice.value;
      added++;
    }
    for (const c of controls) {
      if (!c.box.checked) continue;
      const stop = (reason) => {
        filtered = false;
        update();
        c.field.focus();
        notify(reason);
      };
      const target = c.select.value,
        value = c.field.value.trim();
      if (!value) return stop('选中项不能留空，请填写内容或取消勾选。');
      if (target === 'custom') {
        const name = c.custom.value.trim();
        if (!name || customs.has(name)) return stop('请为自定义字段填写不重复的名称。');
        draft.custom.push({ name, value, enabled: false });
        customs.add(name);
      } else {
        const [k, index, key] = target.split('.');
        const [, title, type] = schema[k].fields.find(([id]) => id === key);
        if (used.has(target)) return stop('“' + title + '”选中了多个值，请只保留一个或合并文字。');
        used.add(target);
        if (type !== 'area') {
          const probe = el('input');
          probe.type = type;
          probe.value = value;
          if (probe.value !== value || !probe.validity.valid)
            return stop(
              '“' +
                title +
                '”格式不符，请修正或取消勾选。' +
                (type === 'month' ? ' 使用 YYYY-MM。' : type === 'date' ? ' 使用 YYYY-MM-DD。' : '')
            );
        }
        const prior = oldValue(target);
        if (prior) changes.push(title + '：' + prior + ' → ' + value);
        if (k === 'base') {
          draft.base[key] = value;
          if (key === 'workYears') draft.base.workYearsPending = checkYears;
        } else {
          if (!draft[k][index]) draft[k][index] = { enabled: true };
          draft[k][index][key] = value;
        }
      }
      added++;
    }
    for (const k of keys.slice(1)) draft[k] = draft[k].filter(Boolean);
    if (
      changes.length &&
      !(await ask('确认替换 ' + changes.length + ' 项现有值？', changes.join('\n'), '替换到草稿'))
    )
      return;
    if (!added) return;
    forget();
    dialog.close();
    apply(draft, added);
  };
}
