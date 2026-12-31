// 在扩展的隔离环境中运行。页面只接收最终写入的值。
(() => {
  if (globalThis.resumePilot) return;
  const norm = (s) =>
    String(s ?? '')
      .toLowerCase()
      .normalize('NFKC')
      .replace(/^\s*[*]*\s*(请填写|请输入|请选择|请提供|请)?(您的|你的)?/, '')
      .replace(/\s*[(【\[]?必填项?[)】\]]?$/, '')
      .replace(/[\s*：:./_\-()（）【】\[\]]/g, '');
  const labelText = (node) => node?.textContent?.trim().slice(0, 160) || '';
  const denied =
    /密码|口令|验证码|校验码|动态码|短信码|安全码|授权|协议|隐私|同意|承诺|条款|声明|订阅|免责|知悉|已阅读|确认阅读|阅读并|银行卡|签名|passw|captcha|verification|onetimecode|smscode|otp\b|consent|terms|agree|privacy|subscribe|creditcard|ccnumber|ccname|cccsc|ccexp|signature/i;
  const identity = /身份证|证件号|证件类型|idcard|idnumber|documentnumber/i;
  const thirdParty =
    /紧急|推荐人|父亲|母亲|家属|联系人姓名|证明人|监护人|亲属|家庭成员|emergency|reference|guardian/i;
  const selectors = 'input,select,textarea';
  const heading = 'legend,h1,h2,h3,h4,h5,h6,[role=heading],.section-title,.form-title';
  let records = [],
    rows = [],
    changes = [],
    sequence = 0;
  const result = () => ({ rows, undo: changes.length });
  const kind = (e) => e.type;
  const shown = (e) =>
    e.isConnected &&
    !e.closest('[hidden],[inert],[aria-hidden=true]') &&
    e.getClientRects().length > 0 &&
    getComputedStyle(e).visibility === 'visible' &&
    getComputedStyle(e).opacity !== '0';
  const selectable = (e) =>
    !e.matches(':disabled,[readonly],[aria-disabled=true],[aria-readonly=true]') && shown(e);
  function label(e) {
    const copy = e?.cloneNode(true);
    copy?.querySelectorAll('input,textarea,select,button,script,style').forEach((x) => x.remove());
    return labelText(copy);
  }
  function names(e, radio) {
    const explicit = (e.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .map((id) => label(document.getElementById(id)))
      .join(' ')
      .trim();
    const near = e.closest('[role=radiogroup],fieldset,.form-item,.form-group,.field');
    const outer =
      near?.getAttribute('aria-label') ||
      label(near?.querySelector(':scope > legend,:scope > .label,:scope > .form-label'));
    const prev = e.previousElementSibling;
    const linked = label(e.labels?.[0]);
    const inline =
      e.parentElement?.querySelectorAll(selectors).length === 1
        ? label(e.parentElement.querySelector(':scope > label,:scope > .label,:scope > .form-label'))
        : '';
    return [
      ...new Set(
        [
          radio ? outer : explicit,
          radio ? '' : e.getAttribute('aria-label'),
          radio ? '' : linked || inline,
          !radio && prev?.matches('label,span,th,.label') && !prev.querySelector(selectors)
            ? label(prev)
            : '',
          !radio ? e.placeholder : '',
          !radio && !linked ? outer : '',
          e.name,
          e.id,
          e.getAttribute('autocomplete'),
          e.type === 'tel' || e.type === 'email' ? e.type : '',
        ].filter(Boolean)
      ),
    ];
  }
  function sectionOf(e, groups) {
    let context = e.parentElement,
      block = null;
    while (context && context !== document.body) {
      if (!block && context.matches('fieldset,article,[data-record],.record,.experience-item'))
        block = context;
      const direct = context.querySelector(':scope > legend,:scope > [role=heading],:scope > .section-title');
      const labels = [context.getAttribute('aria-label'), context.dataset.section, labelText(direct)];
      const child = [...context.children].find((n) => n === e || n.contains(e));
      for (let prev = child?.previousElementSibling; prev; prev = prev.previousElementSibling) {
        if (prev.matches(heading)) {
          labels.push(labelText(prev));
          break;
        }
      }
      for (const t of labels.filter(Boolean)) {
        if (thirdParty.test(t)) return { k: 'other' };
        for (const [k, g] of Object.entries(groups)) {
          if (new RegExp(g.match, 'i').test(t)) return { k, block: block || context };
        }
        if (/基本信息|个人资料|个人信息|联系方式|求职意向|personal information/i.test(t))
          return { k: 'base', block: null };
      }
      context = context.parentElement;
    }
    return {};
  }
  const optionName = (e) => label(e.labels?.[0]) || e.getAttribute('aria-label') || e.value;
  function current(r) {
    if (r.radio) return r.nodes.find((n) => n.checked) || null;
    if (r.e.type === 'checkbox') return r.e.checked;
    if (r.e.tagName === 'SELECT') return r.e.selectedIndex;
    return r.e.value;
  }
  function describe(r, v) {
    if (r.radio) return v ? optionName(v) : '';
    if (r.e.type === 'checkbox') return v ? '已勾选' : '';
    if (r.e.tagName === 'SELECT') {
      const o = r.e.options[v];
      return !o || !o.value || o.disabled || /^(请选择|请先选择|select\b|choose\b|--)/i.test(o.text.trim())
        ? ''
        : o.text.trim();
    }
    return v;
  }
  function allowed(r) {
    return (
      r.nodes.every(
        (n) =>
          shown(n) &&
          !denied.test(
            [n.name, n.id, n.placeholder, n.autocomplete, n.getAttribute('aria-label'), label(n.labels?.[0])]
              .join(' ')
              .replace(/[-_]/g, '')
          )
      ) &&
      !denied.test(names(r.e, r.radio).join(' ')) &&
      !/^(password|file|hidden|submit|reset|button|image|range|color)$/i.test(kind(r.e))
    );
  }
  function plan(r, value, key) {
    const e = r.e;
    if (!value || !allowed(r) || !selectable(e)) return { error: '控件不可写或受保护' };
    if (r.radio || e.tagName === 'SELECT') {
      const items = r.radio ? r.nodes : [...e.options];
      const options = items.filter(
        (o) => !o.matches(':disabled') && (r.radio ? selectable(o) : o.value !== '')
      );
      const caption = (o) => norm(r.radio ? optionName(o) : o.text);
      let matched = options.filter((o) => caption(o) === norm(value));
      if (!matched.length && key === 'idType') {
        const aliases = ['身份证', '居民身份证', '中华人民共和国居民身份证'];
        if (aliases.includes(norm(value))) matched = options.filter((o) => aliases.includes(caption(o)));
      }
      const found = matched.length ? matched : options.filter((o) => norm(o.value) === norm(value));
      return found.length === 1
        ? { next: r.radio ? found[0] : found[0].index }
        : { error: '没有唯一匹配的选项' };
    }
    if (e.type === 'checkbox') {
      if (/^(是|可以|有|愿意|接受|true|yes|1)$/i.test(value)) return { next: true };
      if (/^(否|不|无|不愿意|不接受|false|no|0)$/i.test(value)) return { next: false };
      return { error: '需要明确的是或否' };
    }
    let next = value;
    if (e.type === 'month' && /^\d{4}-\d{2}-\d{2}$/.test(value)) next = value.slice(0, 7);
    if (e.maxLength >= 0 && next.length > e.maxLength) return { error: '超过 ' + e.maxLength + ' 字限制' };
    if (e.minLength > 0 && next.length < e.minLength) return { error: '未达到最短长度' };
    const probe = e.cloneNode(false);
    probe.value = next;
    if (probe.value !== next || !probe.validity.valid) return { error: '格式或取值范围不符' };
    return { next };
  }
  function set(r, v) {
    const e = r.e;
    const target = r.radio ? v || current(r) : e;
    if (!target) return;
    const prop =
      r.radio || e.type === 'checkbox' ? 'checked' : e.tagName === 'SELECT' ? 'selectedIndex' : 'value';
    const proto =
      target instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : target instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, prop).set.call(target, r.radio ? Boolean(v) : v);
    for (const type of ['input', 'change'])
      target.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
  }
  function apply(r, next) {
    const old = current(r);
    if (old === next) return false;
    set(r, next);
    if (current(r) !== next) return false;
    const change = { r, old, next, edited: false };
    const track = (ev) => {
      if (ev.isTrusted || current(r) !== next) change.edited = true;
    };
    r.nodes.forEach((n) => ['input', 'change'].forEach((t) => n.addEventListener(t, track)));
    change.release = () =>
      r.nodes.forEach((n) => ['input', 'change'].forEach((t) => n.removeEventListener(t, track)));
    return change;
  }
  function commit(batch) {
    if (!batch.length) return;
    changes.forEach((c) => c.release());
    changes = batch;
  }
  function undo() {
    let restored = 0;
    for (const c of [...changes].reverse()) {
      c.release();
      if (c.edited || !allowed(c.r) || current(c.r) !== c.next || !selectable(c.r.e)) continue;
      set(c.r, c.old);
      if (current(c.r) === c.old) restored++;
    }
    const skipped = changes.length - restored;
    changes = [];
    records = [];
    rows = [];
    return {
      ...result(),
      message: '已撤销 ' + restored + ' 项' + (skipped ? '，保留已变更或不可用的 ' + skipped + ' 项' : ''),
    };
  }
  function findEntry(labels, ctx, entries) {
    if (
      ctx.k === 'other' ||
      thirdParty.test(labels.join(' ')) ||
      /编号|工号|学号|备用|备选|其他电话|其他邮箱|第二邮箱/.test(labels[0] || '')
    )
      return null;
    for (const hint of labels) {
      const text = norm(hint);
      if (!text) continue;
      const hits = entries.filter(
        (a) => (a.i === 0 || a.k === 'custom') && a.names.some((n) => norm(n) === text)
      );
      // 明确写出的中文问题优先于控件的技术名称，防止把同一份资料填入不同问题。
      if (!hits.length) {
        if (
          /[\u3400-\u9fff]|[a-z]\s+[a-z]/i.test(hint) &&
          !/^(请选择|请输入|请填写|请提供|please enter|please select)$/i.test(hint.trim())
        )
          return null;
        continue;
      }
      const inGroup = hits.filter((a) => a.k === ctx.k);
      const candidates = inGroup.length ? inGroup : hits;
      if (candidates.length !== 1) return null;
      const m = candidates[0];
      if (ctx.k && ctx.k !== m.k && m.k !== 'custom' && !(ctx.k === 'base' && m.k === 'education'))
        return null;
      return m;
    }
    return null;
  }
  function scan({ entries, groups }) {
    records = [];
    rows = [];
    const counters = {},
      seen = new Set(),
      batch = [];
    const all = [...document.querySelectorAll(selectors)];
    for (const e of all) {
      if (seen.has(e) || !shown(e) || /^(hidden|submit|reset|button|image|range|color)$/.test(kind(e)))
        continue;
      const radio = e.type === 'radio';
      const nodes =
        radio && e.name
          ? all.filter((n) => n.type === 'radio' && n.name === e.name && n.form === e.form)
          : [e];
      nodes.forEach((n) => seen.add(n));
      const labels = names(e, radio);
      const r = { e, nodes, radio, id: ++sequence };
      const row = {
        id: r.id,
        label: labels[0]?.slice(0, 54) || '未命名字段',
        state: 'skip',
        reason: '未找到明确匹配',
        required: e.required || e.getAttribute('aria-required') === 'true',
      };
      rows.push(row);
      if (!allowed(r)) {
        row.reason = '受保护，已跳过';
        continue;
      }
      if (
        !selectable(e) ||
        e.multiple ||
        ![
          'text',
          'tel',
          'email',
          'url',
          'number',
          'month',
          'date',
          'checkbox',
          'radio',
          'select-one',
          'textarea',
        ].includes(e.type)
      ) {
        row.reason = '只读或暂不支持';
        continue;
      }
      const ctx = sectionOf(e, groups);
      const match = findEntry(labels, ctx, entries);
      let item = match;
      if (match && groups[match.k]) {
        const counter = (counters[match.k] ??= { index: 0, used: new Set(), block: ctx.block });
        if (counter.used.has(match.key) || (ctx.block && counter.block && ctx.block !== counter.block)) {
          counter.index++;
          counter.used.clear();
        }
        counter.block = ctx.block;
        counter.used.add(match.key);
        item = entries.find((a) => a.k === match.k && a.i === counter.index && a.key === match.key);
        row.label = groups[match.k].title + ' ' + (counter.index + 1) + ' · ' + row.label;
      }
      const documentField = identity.test(labels.map(norm).join(' '));
      if (documentField && !['idType', 'idNumber'].includes(item?.key)) {
        row.reason = '证件字段需明确匹配';
        continue;
      }
      if (item?.sensitive) {
        if (item.locked) {
          row.reason = '隐私资料默认关闭';
          continue;
        }
        if (
          !item.names.some((n) => norm(n) === norm(labels[0])) ||
          (item.key === 'idNumber' && !['text', 'tel'].includes(e.type))
        ) {
          row.reason = '隐私字段需明确匹配';
          continue;
        }
      }
      if (item?.pending) {
        row.reason = item.key === 'period' ? '请在校内任职中核对任职时间' : '请在基本信息中确认工作年限';
        continue;
      }
      if (item?.k === 'education' && item.key === 'end' && e.type === 'date') {
        const exact = entries.find((a) => a.k === 'education' && a.i === item.i && a.key === 'graduationDay');
        if (exact?.value && (!item.value || exact.value.slice(0, 7) === item.value)) item = exact;
      }
      row.manual = !item?.sensitive;
      if (row.manual) records.push(r);
      row.editable = ['text', 'textarea', 'tel', 'url', 'email', 'month', 'date', 'number'].includes(e.type);
      row.limit = e.maxLength;
      row.suggest = item?.id;
      const before = describe(r, current(r));
      if (before) {
        row.state = 'kept';
        row.reason = '已保留原内容';
        continue;
      }
      if (!item?.value) {
        if (match) row.reason = '没有对应资料';
        continue;
      }
      if (e.type === 'date' && /^\d{4}-\d{2}$/.test(item.value)) {
        row.reason = '仅有年月，请补充具体日期';
        continue;
      }
      if (e.type === 'checkbox' && !e.labels?.length && !e.getAttribute('aria-label')) {
        row.reason = '复选框需手动确认';
        continue;
      }
      const { next, error } = plan(r, item.value, item.key);
      if (error) {
        row.reason = error;
        continue;
      }
      if (current(r) === next) {
        row.state = 'kept';
        row.reason = '内容已一致';
        continue;
      }
      const c = apply(r, next);
      if (!c) {
        row.reason = '网页未接受，请手动填写';
        continue;
      }
      batch.push(c);
      row.state = 'filled';
      row.reason = item.title;
      row.manual = false;
    }
    for (const [key, c] of Object.entries(counters)) {
      const g = groups[key],
        missing = g.count - c.index - 1;
      if (missing > 0)
        rows.push({
          label: g.title,
          state: 'skip',
          reason: '还有 ' + missing + ' 段，请在网页新增分组后再填充',
        });
    }
    commit(batch);
    return { ...result(), message: rows.length ? '' : '未找到可见表单，请打开填写页面后重试。' };
  }
  function manual({ id, value, confirm }) {
    const r = records.find((a) => a.id === id);
    if (!r || !r.nodes.every((n) => n.isConnected)) return { error: '页面已更新，请重新扫描' };
    if (identity.test(names(r.e, r.radio).map(norm).join(' '))) return { error: '证件字段需重新匹配' };
    const { next, error } = plan(r, value);
    if (error) return { error };
    const before = describe(r, current(r)),
      after = describe(r, next);
    if (confirm === undefined) return { before, after: after || '不勾选' };
    if (before !== confirm) return { error: '网页内容已变化，请重新确认' };
    if (current(r) === next) return { error: '内容已经一致' };
    const c = apply(r, next);
    if (!c) return { error: '网页未接受此次修改' };
    commit([c]);
    Object.assign(
      rows.find((a) => a.id === id),
      { state: 'filled', reason: '手动指定', manual: false }
    );
    return result();
  }
  globalThis.resumePilot = (action, arg) => ({ scan, undo, manual, status: result })[action](arg);
})();
