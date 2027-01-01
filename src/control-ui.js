import { $ } from './ui.js';
const names = ['dropdown', 'dates', 'regions', 'retryAuto', 'review'];
const hints = {
  normal: '按网页规则填写，不连接调试器。',
  hybrid: '先按网页规则选择，失败时可调用浏览器调试器。请保持页面打开。',
  browser: '对复杂控件优先使用浏览器点击。普通输入框仍按网页规则填写。',
};
export async function setup(tab, message) {
  const saved = (await chrome.storage.local.get('controlSettings')).controlSettings || {};
  const read = () => Object.fromEntries([['mode', $('mode').value], ...names.map((k) => [k, $(k).checked])]);
  $('mode').value = Object.hasOwn(hints, saved.mode) ? saved.mode : 'hybrid';
  $('modeHint').textContent = hints[$('mode').value];
  for (const k of ['mode', ...names]) {
    if (k !== 'mode') $('' + k).checked = saved[k] !== false;
    $(k).onchange = () => {
      $('modeHint').textContent = hints[$('mode').value];
      chrome.storage.local.set({ controlSettings: read() }).catch(() => message('设置未保存', true));
    };
  }
  $('optionsButton').onclick = () => {
    const show = $('controlOptions').hidden;
    $('controlOptions').hidden = !show;
    $('optionsButton').setAttribute('aria-expanded', String(show));
  };
  const send = (op, args = {}) =>
    chrome.runtime.sendMessage({ channel: 'resume-control', op, tabId: tab(), ...args });
  let timer,
    paused = false,
    serial = 0,
    local = false;
  function display(state) {
    const running = !!state?.running;
    $('controlProgress').hidden = !running;
    for (const k of ['profilePicker', 'mode', 'diagnose', 'includePrivate', ...names])
      $(k).disabled = running;
    $('fill').disabled = running || local;
    if (!running) return;
    paused = state.paused;
    $('pause').textContent = paused ? '继续' : '暂停';
    $('step').textContent =
      (paused ? '已暂停' : state.attached ? '浏览器控制中' : '匹配中') +
      (state.total ? ' ' + state.step + ' / ' + state.total : '');
    $('meter').max = state.total || 1;
    $('meter').value = state.step;
    $('controlLog').hidden = false;
    $('controlLog').textContent =
      '本次任务 · ' +
      (state.attached ? '已连接当前页' : '网页识别') +
      ' · 浏览器点击 ' +
      state.clicks +
      ' 次';
  }
  async function sync(op = 'status') {
    clearTimeout(timer);
    const ticket = ++serial;
    const state = await send(op).catch(() => null);
    if (ticket !== serial) return;
    const wasRunning = !$('controlProgress').hidden;
    display(state);
    if (state?.running) timer = setTimeout(() => sync(), 250);
    else if (wasRunning) {
      $('controlLog').textContent = op === 'stop' ? '任务停止，已填内容保留。' : '任务已结束';
      if (!local) {
        try {
          const [result] = await chrome.scripting.executeScript({
            target: { tabId: tab() },
            func: () => globalThis.resumePilot?.('status'),
          });
          if (ticket === serial && result?.result)
            window.dispatchEvent(new CustomEvent('resume-report', { detail: result.result }));
        } catch {
          /* 页面已离开 */
        }
      }
    }
  }
  $('pause').onclick = () => sync(paused ? 'resume' : 'pause');
  $('stop').onclick = () => sync('stop');
  await sync();
  return {
    reset() {
      ++serial;
      clearTimeout(timer);
      display(null);
      $('controlLog').hidden = true;
      sync();
    },
    async start(documentId, tabId) {
      const options = read();
      const state = await send('start', { tabId, documentId, mode: options.mode });
      if (!state?.key)
        throw Object.assign(Error(state?.error || '启动失败，请刷新网页。'), { control: true });
      local = true;
      display(state);
      sync();
      return { ...options, key: state.key };
    },
    async finish(task, tabId) {
      await send('finish', { tabId, key: task.key }).catch(() => {});
      local = false;
      if (tabId === tab()) {
        ++serial;
        clearTimeout(timer);
        display(null);
        $('controlLog').textContent = '本次任务已结束';
      }
    },
  };
}
