// 隔离环境内的选择器适配。只点与当前控件关联的选项，不点击提交、确定或无关按钮。
(() => {
  if (globalThis.resumeControls) return;
  const moka = /(^|\.)mokahr\.com$/i.test(location.hostname);
  const listSelector =
    '[role=listbox],.ant-select-dropdown,.el-select-dropdown,.rc-select-dropdown,.ant-select-dropdown-menu,.select-dropdown,.dropdown-menu,.arco-select-popup,.semi-select-option-list,.ant-cascader-menus,.ivu-select-dropdown' +
    (moka
      ? ', [class*="option-list" i],[class*="select-menu" i],[class*="select-dropdown" i],[class*="select-options" i],[class*="optionsContainer" i]'
      : '');
  const calendars =
    '.rc-calendar,.react-datepicker,.ant-calendar,.ant-picker-dropdown,.el-picker-panel,.ivu-date-picker-panel,.arco-picker-container,.date-picker-popup,[role=dialog][aria-label*="日期"]';
  const visible = (e) =>
    !!e?.isConnected &&
    !!e.getClientRects().length &&
    getComputedStyle(e).visibility !== 'hidden' &&
    !e.closest('[hidden],[inert],[aria-hidden=true]');
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  let task, stats;
  const stopped = new Error('任务停止');
  const send = (op, args = {}) =>
    chrome.runtime.sendMessage({ channel: 'resume-control', op, key: task.key, ...args });
  function configure(options) {
    task = options;
    stats = { clicks: 0, retries: 0 };
  }
  async function check(step, total) {
    if (!task) return;
    for (;;) {
      let state;
      try {
        state = await send('check', { step, total });
      } catch {
        throw stopped;
      }
      if (!state?.running) throw stopped;
      stats.clicks = state.clicks;
      if (!state.paused) return;
      await sleep(125);
    }
  }
  async function finish() {
    if (task)
      try {
        await send('finish');
      } catch {
        /* 页面已变化 */
      }
    task = undefined;
  }
  function log() {
    if (!task) return '';
    return [
      task.mode === 'normal' ? '普通模式' : task.mode === 'browser' ? '浏览器控制' : '智能混合',
      '浏览器点击 ' + stats.clicks + ' 次',
      '重试 ' + stats.retries + ' 次',
      stats.failed ? '调试连接不可用，请手动核对' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  async function waitFor(read, ms = 900) {
    const end = Date.now() + ms;
    do {
      const v = read();
      if (v) return v;
      await sleep(40);
    } while (Date.now() < end);
    return read();
  }
  function host(e) {
    if (e.tagName === 'SELECT') return null;
    const outer = e.closest(
      '.ant-select,.ant-calendar-picker,.ant-picker,.el-select,.el-date-editor,.rc-select,.arco-select,.semi-select,.ivu-select,.select-wrapper,.date-picker-wrapper'
    );
    return (
      outer ||
      (moka && e.placeholder === '请选择' && e.closest('[class*="select" i]')) ||
      e.closest('[role=combobox],.ant-select-selection,.rc-select-selection') ||
      (e.matches('input[aria-controls],input[aria-owns],input[aria-autocomplete=list]') ? e : null)
    );
  }
  function selection(e) {
    const parent = host(e);
    const selected = parent?.querySelector(
      '.ant-select-selection-item,.ant-select-selection-selected-value,.el-select__selected-item:not(.is-transparent):not(.el-select__placeholder), .rc-select-selection-item,.ivu-select-selected-value,.arco-select-view-value,.semi-select-selection-text,[data-selected-label]'
    );
    return (
      selected?.textContent ||
      (moka && parent?.querySelector('[class*="single-value" i],[class*="selected-value" i]')?.textContent) ||
      e.value ||
      parent?.querySelector('input:not([type=hidden])')?.value ||
      e.getAttribute('aria-valuetext') ||
      (e.matches('[role=combobox]:not(input)') &&
      !e.querySelector(
        'input,.ant-select-selection__placeholder,.ant-select-selection-placeholder,.rc-select-selection-placeholder'
      )
        ? e.textContent
        : '')
    )
      .trim()
      .replace(/^(请选择|请先选择|请搜索|请选择或输入|select\b).*$/i, '');
  }
  function regionParts(value) {
    const flat = value.replace(/[\s,，/／、>·-]/g, '');
    const direct = flat.match(/^(北京|上海|重庆|天津)市?(.*)$/);
    if (direct)
      return [direct[1] + '市', direct[1] + '市', direct[2].replace(/^(北京|上海|重庆|天津)市/, '')];
    const parts = flat.match(/^(.+?(?:省|自治区|特别行政区))(.+?(?:市|自治州|地区|盟))?(.*)$/);
    if (parts && parts[2]) return parts.slice(1);
    const list = value.split(/[\s,，/／、>·-]+/).filter(Boolean);
    if (list.length > 1) return list;
    if (parts) return [parts[1], parts[3]];
    const abbreviated = flat.match(
      /^(黑龙江|吉林|辽宁|内蒙古|河北|山西|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆|台湾)(.+)$/
    );
    return abbreviated && !/^[市区县]/.test(abbreviated[2]) ? abbreviated.slice(1) : [];
  }
  const short = (s) =>
    s.trim().replace(/(?:壮族自治区|维吾尔自治区|回族自治区|自治区|特别行政区|省|市)$/, '');
  const ids = ['身份证', '居民身份证', '中华人民共和国居民身份证'];
  function equivalent(a, b, key) {
    if (!a || !b) return false;
    if (key === 'idType') return ids.includes(a) && ids.includes(b);
    if (key === 'region') return short(a) === short(b);
    return false;
  }
  function matching(options, text, value, key, norm) {
    const exact = options.filter((o) => norm(text(o)) === norm(value));
    return exact.length ? exact : options.filter((o) => equivalent(text(o).trim(), value.trim(), key));
  }
  function safe(e) {
    return (
      visible(e) &&
      !e.closest(
        'a,[disabled],[aria-disabled=true],.is-disabled,.ant-select-item-option-disabled,.ant-select-dropdown-menu-item-disabled,.ant-picker-cell-disabled,.ant-calendar-disabled-cell,.el-date-table td.disabled,.disabled,.arco-select-option-disabled,button[type=submit],input[type=submit]'
      ) &&
      !(e.closest('button')?.type === 'submit' && e.closest('button')?.form)
    );
  }
  function popup(e, selector, old) {
    const root = host(e) || e;
    for (const owner of new Set(
      [e, root, root.querySelector('[aria-controls],[aria-owns]')].filter(Boolean)
    )) {
      const ids = (owner.getAttribute('aria-controls') || owner.getAttribute('aria-owns') || '').split(/\s+/);
      for (const id of ids) {
        const linked = document.getElementById(id);
        const menu =
          linked?.closest('.ant-select-dropdown,.rc-select-dropdown,.el-select-dropdown') ||
          linked?.closest(selector) ||
          linked?.querySelector(selector);
        if (visible(menu)) return menu;
      }
    }
    const opened = [...document.querySelectorAll(selector)].filter(
      (m) => visible(m) && !old.has(m) && !m.parentElement?.closest(selector)
    );
    return opened.length === 1 ? opened[0] : null;
  }
  let pending;
  function verify(key, kind) {
    if (!pending || key !== task?.key || kind !== pending.kind || document.hidden) return;
    const { node, valid, text } = pending;
    if (!safe(node) || !valid()) return;
    if (kind === 'type') {
      if (
        document.activeElement !== node ||
        node.value ||
        node.readOnly ||
        !['text', 'search'].includes(node.type)
      )
        return;
      return { text };
    }
    const box = node.getBoundingClientRect();
    const x = Math.floor((Math.max(0, box.left) + Math.min(innerWidth, box.right)) / 2);
    const y = Math.floor((Math.max(0, box.top) + Math.min(innerHeight, box.bottom)) / 2);
    const hit = document.elementFromPoint(x, y);
    if (
      !hit ||
      !node.contains(hit) ||
      !safe(hit) ||
      hit.closest(
        'input[type=file],input[type=image],input[type=reset],button[type=reset],iframe,[contenteditable=true]'
      )
    )
      return;
    if (hit.closest('button') && !hit.closest('button').contains(node)) return;
    return { x, y };
  }
  async function gesture(kind, node, valid, text) {
    await check();
    pending = { kind, node, valid, text };
    try {
      if (!verify(task.key, kind) || !(await send(kind))?.ok) throw Error('目标已变化或被遮挡');
    } finally {
      pending = null;
    }
  }
  async function click(node, browser, valid) {
    await check();
    if (!safe(node) || !valid()) throw Error('控件已变化');
    if (browser) {
      node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      await sleep(45);
      return gesture('click', node, valid);
    }
    for (const type of ['mousedown', 'mouseup'])
      node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    if (safe(node)) node.click();
  }
  const dayFormat = (s) =>
    s
      .replace(/[年./]/g, '-')
      .replace(/月(?=\d)/g, '-')
      .replace(/[月日]/g, '')
      .replace(/-(\d)(?=-|$)/g, '-0$1');
  async function dateOption(menu, value, browser, valid) {
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(value)) return;
    const month = (v) => +v.slice(0, 4) * 12 + Number(v.slice(5, 7));
    let previous;
    for (let n = 0; n <= 70; n++) {
      const cells = [...menu.querySelectorAll('[data-date],[title],[aria-label]')].filter(
        (el) => safe(el) && el.matches('td,[role=gridcell],button,.ant-calendar-date,[data-date]')
      );
      const date = (el) =>
        dayFormat(el.dataset.date || el.getAttribute('title') || el.getAttribute('aria-label') || '');
      const headers = [
        ...menu.querySelectorAll(
          '.el-date-picker__header-label,.ivu-date-picker-header-label,.calendar-title'
        ),
      ]
        .map((n) => n.textContent)
        .join('')
        .replace(/\s/g, '');
      const ym = headers.match(/^(\d{4})年(\d{1,2})月$/);
      if (ym && value.length === 10 && +ym[1] === +value.slice(0, 4) && +ym[2] === +value.slice(5, 7)) {
        const day = [
          ...menu.querySelectorAll(
            'td.available,.ivu-date-picker-cells-cell:not([class*="prev-month"],[class*="next-month"],[class*="disabled"])'
          ),
        ].filter((n) => safe(n) && +n.textContent === +value.slice(-2));
        if (day.length === 1) return day[0];
      }
      const choices = cells.filter((el) => date(el) === value);
      if (choices.length === 1) return choices[0];
      const days = cells.map(date).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
      if ((!ym && days.length < 20) || n === 70 || value.length === 7) break;
      const current = ym ? +ym[1] * 12 + +ym[2] : month(days[Math.floor(days.length / 2)]);
      const diff = month(value) - current;
      if (!diff || current === previous) break;
      previous = current;
      const year =
        Math.abs(diff) >= 12 &&
        menu.querySelector(
          diff < 0
            ? '.el-picker-panel__icon-btn.d-arrow-left,.ant-picker-header-super-prev-btn,.ant-calendar-prev-year-btn,[aria-label="上一年"]'
            : '.el-picker-panel__icon-btn.d-arrow-right,.ant-picker-header-super-next-btn,.ant-calendar-next-year-btn,[aria-label="下一年"]'
        );
      if (!year && Math.abs(diff) > 24) break;
      const move =
        year ||
        menu.querySelector(
          diff < 0
            ? '.el-picker-panel__icon-btn.arrow-left,.ant-picker-header-prev-btn,.ant-calendar-prev-month-btn,[aria-label="上个月"]'
            : '.el-picker-panel__icon-btn.arrow-right,.ant-picker-header-next-btn,.ant-calendar-next-month-btn,[aria-label="下个月"]'
        );
      if (
        !move ||
        !safe(move) ||
        (move.closest('form') && move.tagName === 'BUTTON' && move.type !== 'button')
      )
        break;
      await click(move, browser, () => valid() && menu.contains(move));
      await sleep(85);
    }
  }
  function optionIn(menu, value, key, norm) {
    if (!menu || menu.getAttribute('aria-multiselectable') === 'true') return;
    const candidates = [
      ...menu.querySelectorAll(
        '[role=option],.ant-select-item-option,.ant-select-dropdown-menu-item,.el-select-dropdown__item,.rc-select-item-option,.select-option,.ivu-select-item,.arco-select-option,.semi-select-option,.dropdown-menu > li:not(:has(a,button))'
      ),
    ].filter(safe);
    if (moka && !candidates.length)
      candidates.push(
        ...[...menu.querySelectorAll('li,[class*="option" i]')].filter(
          (n) => safe(n) && !n.querySelector('a,button,input,li,[class*="option" i]')
        )
      );
    const found = matching(candidates, (o) => o.textContent.trim(), value, key, norm);
    return found.length === 1 ? found[0] : null;
  }
  async function choose(e, value, key, norm, resolve = () => e, browser = false) {
    await check();
    if (browser) {
      const state = await send('prepare');
      if (state?.unavailable) {
        stats.failed = true;
        return false;
      }
      await check();
      if (!state?.attached) return false;
    }
    const date = ['birth', 'start', 'end', 'graduationDay', 'date'].includes(key);
    const root = host(e) || e;
    const search = ['school', 'major', 'region'].includes(key);
    let input;
    const selector = date ? calendars : listSelector;
    const old = new Set([...document.querySelectorAll(selector)].filter(visible));
    // Moka 主题可能只有动态类名。仅接受紧邻控件、新显示且包含成对男女选项的唯一菜单。
    const genderLists = () =>
      [...document.querySelectorAll('ul,div')].filter(
        (n) =>
          n.children.length >= 2 &&
          n.children.length <= 6 &&
          ['男', '女'].every((g) => [...n.children].some((c) => c.textContent.trim() === g && safe(c))) &&
          !n.querySelector('input,button,a')
      );
    const openedBefore = moka && key === 'gender' ? new Set(genderLists()) : null;
    function genderMenu() {
      const rect = e.getBoundingClientRect();
      const available = genderLists().filter((n) => {
        const a = n.getBoundingClientRect();
        return (
          !openedBefore.has(n) &&
          a.left < rect.right &&
          a.right > rect.left &&
          Math.min(Math.abs(a.top - rect.bottom), Math.abs(a.bottom - rect.top)) < 90
        );
      });
      return available.length === 1 ? available[0] : null;
    }
    if (
      !safe(root) ||
      selection(e) ||
      root.querySelector('.ant-select-selection--multiple') ||
      root.closest('.ant-select-multiple,.ant-select-disabled,.is-disabled,[aria-multiselectable=true]')
    )
      return false;
    let typed = false,
      changed = false,
      chosen = false;
    const onChange = () => {
      changed = true;
    };
    const type = (str) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, str);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    try {
      const trigger =
        root.querySelector(
          '.ant-select-selector,.ant-select-selection,.el-select__wrapper,.rc-select-selector,.arco-select-view,.ivu-select-selection'
        ) || e;
      const current = () =>
        resolve() === e && safe(root) && !e.matches(':disabled,[aria-disabled=true]') && !selection(e);
      if (!current()) return false;
      if (!browser) e.focus({ preventScroll: true });
      if (!popup(e, selector, old)) await click(trigger, browser, current);
      const getMenu = () => popup(e, selector, old) || (moka && key === 'gender' ? genderMenu() : null);
      const find = () => {
        const menu = getMenu(),
          hit = optionIn(menu, value, key, norm);
        if (hit || !menu || !openedBefore || menu !== genderMenu()) return hit;
        const opts = [...menu.children].filter((c) => safe(c) && c.textContent.trim() === value);
        return opts.length === 1 ? opts[0] : null;
      };
      let option;
      if (date) {
        const calendar = await waitFor(getMenu);
        if (calendar)
          option = await dateOption(calendar, value, browser, () => current() && getMenu() === calendar);
      } else {
        option = await waitFor(find, search ? 240 : 1200);
        if (!option && search && resolve() === e && !selection(e)) {
          const candidates = [...(root.tagName === 'INPUT' ? [root] : root.querySelectorAll('input'))].filter(
            (x) =>
              ['text', 'search'].includes(x.type) &&
              !x.readOnly &&
              safe(x) &&
              !x.value &&
              !x.matches(':disabled,[aria-readonly=true]') &&
              (x === e ||
                x.matches(
                  '[role=combobox],.ant-select-search__field,.ant-select-selection-search-input,.rc-select-selection-search-input'
                ))
          );
          if (candidates.length === 1) {
            input = candidates[0];
            await check();
            if (!current() || input.value || !safe(input)) return false;
            typed = true;
            if (browser) {
              input.focus({ preventScroll: true });
              await gesture('type', input, current, value);
            } else type(value);
          }
          option = await waitFor(find, 1500);
        }
      }
      const menu = getMenu();
      if (
        !option ||
        !safe(option) ||
        !menu?.contains(option) ||
        !e.isConnected ||
        resolve() !== e ||
        (typed ? input.value !== value : !!selection(e)) ||
        (!date && find() !== option)
      )
        return false;
      if (typed) input.addEventListener('change', onChange);
      const expected = dayFormat(
        option.dataset.date || option.title || option.getAttribute('aria-label') || option.textContent
      );
      await click(
        option,
        browser,
        () =>
          resolve() === e &&
          getMenu() === menu &&
          menu.contains(option) &&
          (typed ? input.value === value : !selection(e)) &&
          (date
            ? expected ===
              dayFormat(
                option.dataset.date || option.title || option.getAttribute('aria-label') || option.textContent
              )
            : find() === option)
      );
      chosen = true;
      await sleep(50);
      return !!(await waitFor(() => {
        const live = resolve();
        if (!live?.isConnected) return false;
        const text = selection(live);
        if (
          typed &&
          !changed &&
          key === 'region' &&
          input.isConnected &&
          input.value === value &&
          !root.querySelector(
            '.ant-select-selection-item,.ant-select-selection-selected-value,.rc-select-selection-item,[data-selected-label]'
          ) &&
          !live.getAttribute('aria-valuetext') &&
          !live.readOnly
        )
          return false;
        return (
          (date ? dayFormat(text) === value : norm(text) === norm(value) || equivalent(text, value, key)) &&
          (!typed || !visible(menu) || live.getAttribute('aria-expanded') === 'false')
        );
      }, 900));
    } finally {
      input?.removeEventListener('change', onChange);
      if (
        typed &&
        input.isConnected &&
        input.value === value &&
        (!chosen || (!changed && key === 'region' && !!popup(e, selector, old)))
      )
        type('');
      if (!chosen)
        e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    }
  }
  globalThis.resumeControls = {
    verify,
    configure,
    check,
    finish,
    stopped,
    log,
    retry: () => stats.retries++,
    dayFormat,
    host,
    selection,
    regionParts,
    matching,
    equivalent,
    choose,
    waitFor,
    visible,
  };
})();
