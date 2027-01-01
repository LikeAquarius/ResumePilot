// 只接受本扩展面板发起的单次任务。页面脚本不能指定调试方法或注入坐标。
const ui = ['popup.html', 'panel.html'].map((file) => chrome.runtime.getURL(file));
let active;
function snapshot(job) {
  if (!job || job.stopped) return { running: false };
  return {
    running: true,
    paused: job.paused,
    attached: job.attached,
    step: job.step,
    total: job.total,
    clicks: job.clicks,
    mode: job.mode,
  };
}
async function close(job) {
  if (!job || active !== job) return;
  if (job.stopped) return job.closing;
  job.stopped = true;
  clearTimeout(job.timer);
  job.closing = (async () => {
    try {
      await job.connecting;
      if (job.attached) await chrome.debugger.detach(job.target);
    } catch {
      /* 关闭标签页或用户取消调试时已经断开。 */
    } finally {
      if (active === job) active = undefined;
    }
  })();
  return job.closing;
}
async function current(job) {
  if (job.stopped || active !== job) return false;
  const tab = await chrome.tabs.get(job.target.tabId);
  if (!tab.active || tab.windowId !== job.windowId || tab.url !== job.url || tab.pendingUrl) {
    await close(job);
    return false;
  }
  return !job.stopped && active === job;
}
async function start(m) {
  if (
    active ||
    !Number.isInteger(m.tabId) ||
    !m.documentId ||
    !['normal', 'hybrid', 'browser'].includes(m.mode)
  )
    return { error: '已有任务或页面已变化' };
  const tab = await chrome.tabs.get(m.tabId);
  if (active || !tab.active || !/^https?:\/\//i.test(tab.url) || tab.pendingUrl)
    return { error: '请在当前招聘网页启动' };
  const job = (active = {
    target: { tabId: m.tabId },
    windowId: tab.windowId,
    url: tab.url,
    documentId: m.documentId,
    key: crypto.randomUUID(),
    mode: m.mode,
    paused: false,
    attached: false,
    step: 0,
    total: 0,
    clicks: 0,
  });
  job.timer = setTimeout(() => close(job), 180000);
  return { key: job.key, ...snapshot(job) };
}
async function prepare(job) {
  if (job.mode === 'normal' || job.failed || !chrome.debugger) return { unavailable: true };
  if (!job.connecting) {
    job.connecting = chrome.debugger.attach(job.target, '1.3').then(() => {
      job.attached = true;
    });
  }
  try {
    await job.connecting;
  } catch {
    job.failed = true;
    return { unavailable: true };
  }
  return snapshot(job);
}
async function gesture(job, kind) {
  if (!job.attached || job.paused || job.sending) return { skipped: true };
  job.sending = true;
  try {
    const verify = async () => {
      if (!(await current(job))) return;
      const [result] = await chrome.scripting.executeScript({
        target: { ...job.target, documentIds: [job.documentId] },
        func: (key, kind) => globalThis.resumeControls?.verify(key, kind),
        args: [job.key, kind],
      });
      if (!job.stopped && !job.paused && result?.documentId === job.documentId) return result.result;
    };
    const hit = await verify();
    if (!hit) return { skipped: true };
    if (kind === 'type') {
      if (typeof hit.text !== 'string' || !hit.text || hit.text.length > 120) return { skipped: true };
      await chrome.debugger.sendCommand(job.target, 'Input.insertText', { text: hit.text });
    } else {
      const { x, y } = hit;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return { skipped: true };
      const mouse = (type, extra) =>
        chrome.debugger.sendCommand(job.target, 'Input.dispatchMouseEvent', { type, x, y, ...extra });
      await mouse('mouseMoved', {});
      const next = await verify();
      if (!next || x !== next.x || y !== next.y) return { skipped: true };
      await mouse('mousePressed', { button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mouseReleased', { button: 'left', buttons: 0, clickCount: 1 });
      job.clicks++;
    }
    return { ok: true };
  } finally {
    job.sending = false;
  }
}
async function handle(m, s) {
  const job = active;
  if (s.id !== chrome.runtime.id) return {};
  if (ui.includes(s.url)) {
    if (m.op === 'start') return start(m);
    if (!job || m.tabId !== job.target.tabId) return snapshot();
    if (m.op === 'status') return snapshot(job);
    if (m.op === 'stop' || (m.op === 'finish' && m.key === job.key)) await close(job);
    if (m.op === 'pause' || m.op === 'resume') job.paused = m.op === 'pause';
    return snapshot(job);
  }
  if (
    !job ||
    s.tab?.id !== job.target.tabId ||
    s.frameId !== 0 ||
    s.documentId !== job.documentId ||
    s.url !== job.url ||
    m.key !== job.key
  )
    return snapshot();
  if (m.op === 'finish') {
    await close(job);
    return snapshot();
  }
  if (!(await current(job))) return snapshot();
  if (m.op === 'check') {
    if (Number.isInteger(m.step)) {
      job.step = m.step;
      job.total = m.total;
    }
    return snapshot(job);
  }
  if (m.op === 'prepare') return prepare(job);
  if (m.op === 'click' || m.op === 'type') return gesture(job, m.op);
  return {};
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.channel !== 'resume-control') return;
  const job = active;
  handle(message, sender).then(respond, async () => {
    await close(job);
    respond({ running: false });
  });
  return true;
});
chrome.tabs.onActivated.addListener(({ windowId, tabId }) => {
  if (active?.windowId === windowId && active.target.tabId !== tabId) close(active);
});
chrome.windows.onFocusChanged.addListener((id) => {
  if (active && id !== chrome.windows.WINDOW_ID_NONE && id !== active.windowId) close(active);
});
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id === active?.target.tabId && (change.status === 'loading' || change.url)) close(active);
});
chrome.tabs.onRemoved.addListener((id) => {
  if (id === active?.target.tabId) close(active);
});
chrome.tabs.onDetached.addListener((id) => {
  if (id === active?.target.tabId) close(active);
});
chrome.debugger?.onDetach.addListener((target) => {
  if (target.tabId !== undefined && target.tabId === active?.target.tabId) {
    active.attached = false;
    close(active);
  }
});
