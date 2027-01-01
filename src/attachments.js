import { $, ask, el } from './ui.js';
const limit = 10 * 1024 * 1024;
const formats = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
// 写入文件副本，扩展不保留原文件路径或后续读取权限。
async function store(op, ...args) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('resume-attachments', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('files', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    const tx = db.transaction('files', op === 'getAll' ? 'readonly' : 'readwrite');
    const req = tx.objectStore('files')[op](...args);
    return await new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
// 两次执行都在同一个顶层隔离环境。确认后再次检查文件框、页面、格式和原有文件。
function fileTarget(token, ext, mime, payload) {
  const matches = [...document.querySelectorAll('input[type=file]')].filter((input) => {
    const labels = [...(input.labels || [])].map((label) => label.innerText).join(' ');
    const labelled = (input.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.innerText)
      .join(' ');
    const own = [labels, labelled, input.getAttribute('aria-label'), input.title, input.id, input.name].join(
      ' '
    );
    const near =
      input.closest('.form-item,.ant-form-item,.el-form-item,.upload,.ant-upload,.upload-resume,[data-field]')
        ?.innerText ||
      input.parentElement?.innerText ||
      '';
    const info = own + ' ' + (near.length <= 96 ? near : '');
    if (/头像|照片|证件|证书|作品|成绩单|求职信|photo|image|avatar|cover.?letter|portfolio/i.test(info))
      return false;
    return /简历|resume|(?:^|[^a-z])cv(?:[^a-z]|$)/i.test(info);
  });
  const error = '未找到唯一的简历上传框，请在网站手动上传。';
  if (!/^https?:$/.test(location.protocol) || document.hidden || matches.length !== 1) return { error };
  const input = matches[0];
  if (
    input.multiple ||
    input.webkitdirectory ||
    input.matches(':disabled') ||
    input.closest('[inert],[aria-disabled=true]')
  )
    return { error };
  if (input.files.length) return { error: '网页已选择文件，未覆盖。' };
  const accept = input.accept
    .toLowerCase()
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (accept.length && !accept.some((v) => ['.' + ext, mime, 'application/*', '*/*'].includes(v)))
    return { error: '该上传框不接受这个文件格式。' };
  if (!payload) {
    globalThis.resumeFileTarget = { token, input, url: location.href };
    return { origin: location.origin };
  }
  const old = globalThis.resumeFileTarget;
  delete globalThis.resumeFileTarget;
  if (old?.token !== token || old.input !== input || old.url !== location.href)
    return { error: '网页或控件已变化，请重新确认。' };
  const bytes = Uint8Array.from(atob(payload.data), (c) => c.charCodeAt(0));
  const file = new File([bytes], payload.name, { type: mime, lastModified: payload.modified });
  const data = new DataTransfer();
  data.items.add(file);
  input.files = data.files;
  if (input.files.length !== 1 || input.files[0].size !== bytes.length)
    return { error: '网页未接受文件，请手动核对。' };
  for (const type of ['input', 'change'])
    input.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
  return { ok: true };
}
const notice = (text) => {
  $('fileNotice').textContent = text;
};
function encode(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}
async function upload(record, context) {
  if ($('fill').disabled) return notice('请等填充任务结束后再上传。');
  const { tabId, generation } = context();
  const token = crypto.randomUUID();
  const { file, ext } = record;
  const args = [token, ext, formats[ext]];
  const current = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.id === tabId && context().generation === generation && !$('fill').disabled;
  };
  const changed = '网页已变化或填充任务正在运行，请重试。';
  if (!(await current())) return notice(changed);
  const [target] = await chrome.scripting.executeScript({ target: { tabId }, func: fileTarget, args });
  if (target?.result?.error) return notice(target.result.error);
  if (!target?.result?.origin || !target.documentId || !(await current())) return notice(changed);
  if (
    !(await ask(
      '允许本次上传？',
      target.result.origin +
        ' 将收到「' +
        file.name +
        '」。网站可能立即上传、解析或覆盖表单内容，无法通过插件撤销。',
      '允许上传'
    ))
  )
    return notice('已取消，未交给网站。');
  const data = await encode(file);
  if (!(await current())) return notice(changed);
  const [sent] = await chrome.scripting.executeScript({
    target: { tabId, documentIds: [target.documentId] },
    func: fileTarget,
    args: [...args, { data, name: file.name, modified: file.lastModified }],
  });
  notice(
    sent?.result?.ok
      ? '文件已交给网页，请核对网站的上传和解析结果。'
      : sent?.result?.error || '请在网页核对上传结果。'
  );
}
export function setup(context) {
  let busy = false;
  const guard = (fn) => async () => {
    if (busy) return;
    busy = true;
    notice('');
    try {
      await fn();
    } catch {
      notice('操作未完成。请核对网页、文件与本地存储状态。');
    } finally {
      busy = false;
    }
  };
  async function render() {
    const files = await store('getAll');
    $('fileCount').textContent = files.length ? '· ' + files.length : '';
    $('fileList').replaceChildren();
    for (const record of files.sort((a, b) => b.time - a.time)) {
      const row = el('div', 'control-line'),
        title = el('span', '', record.file.name);
      title.append(
        el(
          'small',
          '',
          Math.ceil(record.file.size / 1024) + ' KB · ' + new Date(record.time).toLocaleDateString()
        )
      );
      const send = el('button', '', '上传'),
        del = el('button', '', '删除');
      send.onclick = guard(() => upload(record, context));
      del.onclick = guard(async () => {
        if (
          !(await ask(
            '删除本地附件？',
            '仅删除测试版中的「' + record.file.name + '」副本，原文件不受影响。',
            '删除'
          ))
        )
          return;
        await store('delete', record.id);
        await render();
      });
      row.append(title, send, del);
      $('fileList').append(row);
    }
  }
  $('saveFile').onclick = () => $('pickFile').click();
  $('pickFile').onchange = guard(async () => {
    const source = $('pickFile').files[0];
    $('pickFile').value = '';
    if (!source) return;
    const ext = source.name.match(/\.(pdf|doc|docx)$/i)?.[1].toLowerCase();
    if (!ext || !source.size || source.size > limit || /[\u202a-\u202e\u2066-\u2069]/.test(source.name))
      return notice('请添加非空且不超过 10 MB 的 PDF、DOC 或 DOCX 文件。');
    const file = new File([await source.arrayBuffer()], source.name, {
      type: formats[ext],
      lastModified: source.lastModified,
    });
    await store('add', { id: crypto.randomUUID(), file, ext, time: Date.now() });
    await render();
    notice('已保存本地副本，尚未上传。');
  });
  $('attachments').ontoggle = () => {
    if ($('attachments').open) render().catch(() => notice('无法加载附件。'));
  };
  render().catch(() => notice('无法加载附件。'));
}
