// 在扩展的隔离环境中运行。页面只接收最终写入的值。
(() => {
  if (globalThis.resumePilot) return;
  const widgets = globalThis.resumeControls;
  const norm = (s) =>
    String(s ?? '')
      .toLowerCase()
      .normalize('NFKC')
      .replace(/\s*\((年龄|年月|年月日|email|e-mail|必填|yyyy[-/]mm(?:[-/]dd)?)\)\s*[*]?\s*$/i, '')
      .replace(/^\s*[*]*\s*(请填写|请输入|请选择|请提供|请)?(您的|你的)?/, '')
      .replace(/\s*[(【\[]?必填项?[)】\]]?$/, '')
      .replace(/[\s*：:./_\-()（）【】\[\]]/g, '');
  const labelText = (node) => node?.textContent?.trim().slice(0, 160) || '';
  const denied =
    /密码|口令|验证码|校验码|动态码|短信码|安全码|授权|协议|隐私|同意|承诺|条款|声明|订阅|免责|知悉|已阅读|确认阅读|阅读并|银行卡|签名|passw|captcha|verification|onetimecode|smscode|otp\b|consent|terms|agree|privacy|subscribe|creditcard|ccnumber|ccname|cccsc|ccexp|signature/i;
  const identity = /身份证|证件号|证件类型|idcard|idnumber|documentnumber/i;
  const thirdParty =
    /紧急|推荐人|父亲|母亲|家属|联系人姓名|证明人|监护人|亲属|家庭成员|emergency|reference|guardian/i;
  const site =
    [
      ['Hotjob', /(^|\.)hotjob\.cn$/],
      ['北森', /(^|\.)(beisen\.com|zhiye\.com)$/],
      ['Moka', /(^|\.)mokahr\.com$/],
      ['国聘', /(^|\.)iguopin\.com$/],
      ['BOSS', /(^|\.)zhipin\.com$/],
      ['福瑞泰克', /(^|\.)freetech(-intelligent)?\.(cn|com)$/],
    ].find(([, pattern]) => pattern.test(location.hostname))?.[0] || '通用';
  const siteBoxes = {
    Hotjob: '.ant-row,.formItemWrap',
    北森: '.ats-form-item,.beisen-form-item',
    Moka: '[class*="FormItem_"],[class*="formItem-"]',
    国聘: '.layui-form-item',
    BOSS: '.form-item-wrap,.resume-item',
    福瑞泰克: '.input-item,.form-block',
  };
  const selectors = 'input,select,textarea,[role=combobox]:not(button,a,select,textarea)';
  const fieldBox =
    '.form-item,.form-group,.field,.ant-form-item,.el-form-item,.formItem,.form-row,.form-group-item,[data-field],.input-group,.form-field,.arco-form-item,.ivu-form-item,.semi-form-field' +
    (siteBoxes[site] ? ',' + siteBoxes[site] : '');
  const captionSelector =
    ':scope > legend,:scope > .label,:scope > .form-label,:scope > label,:scope > .ant-form-item-label,:scope > .el-form-item__label,:scope > .form-item-label,:scope > .field-label,:scope > .title,:scope > [class*="-label"],:scope > [class*="Label_"]';
  const heading = 'legend,h1,h2,h3,h4,h5,h6,[role=heading],.section-title,.form-title';
  const targets = new Map();
  const token = crypto.randomUUID?.() || String(Math.random());
  let records = [],
    rows = [],
    changes = [],
    sequence = 0;
  let lastProfile,
    lastLog = '';
  const result = () => ({ rows, token, profileId: lastProfile, undo: changes.length });
  const kind = (e) => e.type;
  const shown = (e) =>
    e.isConnected &&
    !e.closest('[hidden],[inert],[aria-hidden=true]') &&
    ((widgets.visible(e) && getComputedStyle(e).opacity !== '0') ||
      (e.matches('input[role=combobox]:not([type=hidden])') &&
        widgets.host(e) !== e &&
        widgets.visible(widgets.host(e))));
  const selectable = (e) =>
    !e.matches(':disabled,[readonly],[aria-disabled=true],[aria-readonly=true]') && shown(e);
  function label(e) {
    const copy = e?.cloneNode(true);
    copy?.querySelectorAll('input,textarea,select,button,script,style').forEach((x) => x.remove());
    return labelText(copy);
  }
  function autocompleteHint(e) {
    // 仅在普通姓名、邮箱有独立标签时，忽略网站为防浏览器提示设置的 new-password。
    if (
      (e.autocomplete === 'new-password' ||
        (site === 'Moka' &&
          /passw/i.test(e.getAttribute('autocomplete')) &&
          !/current-password|one-time-code|otp|verification/i.test(e.getAttribute('autocomplete')))) &&
      ['text', 'email'].includes(e.type) &&
      [label(e.labels?.[0]), e.placeholder, e.getAttribute('aria-label')].some((t) =>
        /^(姓名|真实姓名|中文姓名|电子邮箱|邮箱|email)$/.test(norm(t))
      )
    )
      return '';
    return e.getAttribute('autocomplete');
  }
  function nearCaption(e) {
    for (
      let n = e, depth = 0;
      n?.parentElement && depth < 6 && n.parentElement !== document.body;
      n = n.parentElement, depth++
    ) {
      const prev = n.previousElementSibling;
      if (
        prev &&
        prev.matches('label,div,p,span,th,dt,strong,b') &&
        !prev.querySelector(selectors + ',button,a') &&
        !prev.matches(selectors) &&
        widgets.visible(prev)
      ) {
        const t = label(prev);
        if (
          t &&
          t.length <= 32 &&
          !/^([+]\d+|请选择|请输入)$/.test(t) &&
          !prev.matches('[role=option],.ant-select-selection-item')
        )
          return t;
      }
      if (n.parentElement.querySelectorAll(selectors).length > 1) break;
    }
    return '';
  }
  function names(e, radio) {
    const explicit = (e.getAttribute('aria-labelledby') || '')
      .split(/\s+/)
      .map((id) => label(document.getElementById(id)))
      .join(' ')
      .trim();
    const near = e.closest('[role=radiogroup],fieldset,' + fieldBox);
    const outer = near?.getAttribute('aria-label') || label(near?.querySelector(captionSelector));
    const prev = e.previousElementSibling;
    const linked = label(e.labels?.[0]);
    const picker = widgets.host(e);
    const pickerHint = labelText(
      picker?.querySelector(
        '.ant-select-selection-placeholder,.ant-select-selection__placeholder,.rc-select-selection-placeholder,.el-select__placeholder'
      )
    );
    const inline =
      e.parentElement?.querySelectorAll(selectors).length === 1
        ? label(e.parentElement.querySelector(':scope > label,:scope > .label,:scope > .form-label'))
        : '';
    return [
      ...new Set(
        [
          !radio &&
          site === 'Moka' &&
          /^(姓名|邮箱)$/.test(norm(e.placeholder)) &&
          !/备用|备选|第二|其他|英文|拼音|主管|同事|他人|紧急|证明|推荐|亲属|父母/.test(
            [linked, explicit, e.getAttribute('aria-label'), nearCaption(e), outer].join(' ')
          )
            ? e.placeholder
            : '',
          radio ? outer : explicit,
          radio ? '' : e.getAttribute('aria-label'),
          radio ? '' : linked || inline,
          !radio && prev?.matches('label,span,th,.label') && !prev.querySelector(selectors)
            ? label(prev)
            : '',
          !radio && !linked && near?.matches(fieldBox) && near.querySelectorAll(selectors).length === 1
            ? outer
            : '',
          !radio && !norm(e.placeholder) ? nearCaption(e) : '',
          !radio ? e.placeholder : '',
          !radio ? pickerHint : '',
          !radio && !linked ? outer : '',
          e.name,
          e.id,
          autocompleteHint(e),
          e.type === 'tel' || e.type === 'email' ? e.type : '',
        ].filter(
          (t) => t && !/^(请选择|请输入|请选择或输入|请填写|select|choose|[+]\d{1,4})$/i.test(t.trim())
        )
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
            [
              n.name,
              n.id,
              n.placeholder,
              autocompleteHint(n),
              n.getAttribute('aria-label'),
              label(n.labels?.[0]),
            ]
              .join(' ')
              .replace(/[-_]/g, '')
          )
      ) &&
      !denied.test(names(r.e, r.radio).join(' ')) &&
      !/^(password|file|hidden|submit|reset|button|image|range|color)$/i.test(kind(r.e)) &&
      !r.e.closest('a,button,[contenteditable=true]')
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
      const matched = widgets.matching(options, (o) => (r.radio ? optionName(o) : o.text), value, key, norm);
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
  // 先屏蔽不相关问题。可见名称、分组、控件类型和其他标记共同评分，冲突时不猜。
  let rules = [];
  const learnable = (name, ctx) =>
    !!name &&
    ctx.k !== 'other' &&
    !!location.hostname &&
    /^[\p{L}][\p{L}\s（）()/*·_-]{0,31}$/u.test(name?.trim()) &&
    !denied.test(name) &&
    !thirdParty.test(name) &&
    !identity.test(name) &&
    !/证件|护照|联系人|推荐|备用|他人|主管|家属|同事|验证码|姓名拼音|银行卡/.test(name);
  function findEntry(labels, ctx, entries, e, overrides = false) {
    if (
      ctx.k === 'other' ||
      thirdParty.test(labels.join(' ')) ||
      /编号|工号|学号|备用|备选|其他电话|其他邮箱|第二邮箱/.test(labels[0] || '')
    )
      return null;
    const hints = labels.map(norm).filter(Boolean);
    if (overrides && learnable(labels[0], ctx) && !identity.test(labels.join(' '))) {
      const rule = rules
        .filter(
          (x) =>
            (x.host === location.hostname || x.host === '*') &&
            norm(x.label) === hints[0] &&
            (!x.section || x.section === (ctx.k || 'base'))
        )
        .sort(
          (a, b) =>
            Number(b.host !== '*') - Number(a.host !== '*') ||
            Number(b.source === 'manual') - Number(a.source === 'manual')
        )[0];
      if (rule) {
        const hit = entries.find(
          (x) =>
            x.k + '.' + x.key === rule.field &&
            !x.i &&
            !['custom', 'variants'].includes(x.k) &&
            !['idType', 'idNumber'].includes(x.key)
        );
        if (
          hit &&
          (!ctx.k || ctx.k === hit.k) &&
          !(e.type === 'email' && hit.key !== 'email') &&
          !(e.type === 'tel' && hit.key !== 'phone')
        )
          return { ...hit, learned: true };
      }
    }
    const candidates = [];
    for (const item of entries) {
      if (item.i && item.k !== 'custom') continue;
      const names = item.names.map(norm);
      const i = hints.findIndex((t) => names.includes(t));
      if (i < 0) continue;
      if (
        i > 0 &&
        labels.some(
          (s, j) =>
            j < i &&
            norm(s) &&
            /[\u3400-\u9fff]|[a-z]\s+[a-z]/i.test(s) &&
            !/^please (enter|select)$/i.test(s)
        )
      )
        continue;
      if (ctx.k && ctx.k !== item.k && item.k !== 'custom' && !(ctx.k === 'base' && item.k === 'education'))
        continue;
      if (item.exact && (i !== 0 || !norm(labels[0]))) continue;
      const evidence = hints.filter((h) => names.includes(h)).length;
      let score = (i === 0 ? 90 : 76) + (ctx.k === item.k ? 15 : 0) + Math.min(12, (evidence - 1) * 6);
      if (
        (e.type === 'email' && item.key === 'email') ||
        (e.type === 'tel' && item.key === 'phone') ||
        (e.type === 'url' && item.key === 'website')
      )
        score += 8;
      if (
        (e.type === 'email' && item.key !== 'email') ||
        (e.type === 'tel' && !['phone', 'idNumber', 'value'].includes(item.key))
      )
        continue;
      if (
        i > 0 &&
        /^[a-z0-9_-]+$/i.test(labels[0]) &&
        !entries.some((a) => a.names.some((n) => norm(n) === hints[0]))
      )
        score += 6;
      candidates.push({ ...item, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    if (!candidates.length) return null;
    const [best, other] = candidates;
    if (other && best.score - other.score < 10) return null;
    return { ...best, uncertain: best.score < 82 };
  }
  function existing(r) {
    return r.widget ? widgets.selection(r.e) : describe(r, current(r));
  }
  // 先读完同组全部记录，再用已有校名、单位、项目名等定位。先预留匹配记录，再分配空白组。
  function bindGroups(fields, groups, entries) {
    const grouped = new Map();
    for (const f of fields) {
      const m = f.match;
      f.item = m;
      if (!m || !groups[m.k]) continue;
      const key = m.k + (f.ctx.k === 'base' ? '.base' : '');
      if (!grouped.has(key)) grouped.set(key, []);
      const list = grouped.get(key);
      let part = list.at(-1);
      if (!part || part.used.has(m.key) || f.ctx.block !== part.block) {
        part = { block: f.ctx.block, used: new Set(), fields: [] };
        list.push(part);
      }
      part.used.add(m.key);
      part.fields.push(f);
    }
    const missing = [];
    for (const parts of grouped.values()) {
      const k = parts[0].fields[0].match.k,
        g = groups[k];
      const choices = Array.from({ length: g.count }, (_, i) => i);
      const get = (i, key) => entries.find((a) => a.k === k && a.i === i && a.key === key);
      const claimed = new Set();
      for (const part of parts) {
        const anchors = part.fields.filter(
          (f) => [g.primary, 'start', 'end', 'date'].includes(f.match.key) && existing(f.r)
        );
        if (!anchors.length) continue;
        const hits = choices.filter((i) =>
          anchors.every((f) => {
            const key = f.match.key,
              src = get(i, key)?.value,
              now = existing(f.r);
            if (!src) return false;
            if (key !== g.primary)
              return (
                /^\d{4}[-./年]\d{1,2}/.test(now) &&
                now
                  .replace(/[.\/年]/g, '-')
                  .replace(/-(\d)(?!\d)/, '-0$1')
                  .slice(0, 7) === src.slice(0, 7)
              );
            return norm(src) === norm(now);
          })
        );
        if (hits.length !== 1 || claimed.has(hits[0])) part.blocked = true;
        else {
          part.index = hits[0];
          claimed.add(part.index);
        }
      }
      for (const part of parts) {
        if (!part.blocked && part.index === undefined) {
          if (parts.some((x) => x.blocked) && choices.length > 1) part.blocked = true;
          else part.index = choices.find((i) => !claimed.has(i));
        }
        if (part.index !== undefined) claimed.add(part.index);
        for (const f of part.fields) {
          f.item = get(part.index, f.match.key);
          if (part.blocked) f.blocked = '已有经历无法唯一对应，请核对该组';
          f.row.label =
            g.title + (part.index === undefined ? '' : ' ' + (part.index + 1)) + ' · ' + f.row.label;
        }
      }
      if (g.count > parts.length && parts[0].fields[0].ctx.k !== 'base')
        missing.push({
          label: g.title,
          state: 'skip',
          reason: '还有 ' + (g.count - parts.length) + ' 段，请在网页新增分组后再填充',
        });
    }
    return missing;
  }
  // 同一选择器可能同时有外层 combobox 和内部搜索框。只对外层操作一次。
  function controls(root) {
    return [...root.querySelectorAll(selectors)].filter((e) => {
      if (!shown(e) || e.type === 'hidden') return false;
      if (
        e.matches('[role=combobox]:not(input)') &&
        e.querySelector(
          'input[type=password],input[type=file],input[autocomplete=one-time-code],input[type=submit]'
        )
      )
        return false;
      const outer = e.parentElement?.closest('[role=combobox]');
      return !outer || !shown(outer) || !outer.matches(selectors);
    });
  }
  const address =
    /^(现居城市|现居地|现居住地|居住城市|当前所在城市|户籍|户籍地|户籍所在地|户口所在地|户口登记地|户籍地址|籍贯|祖籍|原籍|出生地|生源地|期望城市|期望工作城市|期望工作地点|意向城市)$/;
  function regionInfo(e) {
    let box = e.parentElement;
    for (let depth = 0; depth < 9 && box && box !== document.body; depth++, box = box.parentElement) {
      const first = box.firstElementChild;
      const name =
        box.getAttribute('aria-label') ||
        label(box.querySelector(captionSelector)) ||
        (first && !first.contains(e) && !first.querySelector(selectors) ? labelText(first) : '');
      if (!address.test(norm(name))) {
        if (box.matches(fieldBox) && name) return;
        continue;
      }
      const inputs = controls(box);
      const index = inputs.indexOf(e);
      // 只有省份时必须有清晰的省级提示，避免把单个全地址选择器当作省份。
      if (
        inputs.length === 1 &&
        ![
          e.placeholder,
          e.getAttribute('aria-label'),
          e.selectedOptions?.[0]?.text,
          labelText(
            widgets
              .host(e)
              ?.querySelector('.ant-select-selection__placeholder,.ant-select-selection-placeholder')
          ),
        ].some((t) => /^(省|省份|省级行政区)$/.test(norm(t)))
      )
        return;
      if (
        index < 0 ||
        inputs.length > 3 ||
        inputs.some((x) => !(x.tagName === 'SELECT' || widgets.host(x) || x.readOnly))
      )
        return;
      return { box, index, name, inputs };
    }
  }
  const sameRegion = (a, b) => !!a && !!b && (norm(a) === norm(b) || widgets.equivalent(a, b, 'region'));
  const regionControl = (e) => ({ e, nodes: [e], widget: e.tagName !== 'SELECT' });
  const inactive = (e) =>
    e.matches(':disabled') ||
    !!e.closest('[aria-disabled=true],.ant-select-disabled,.is-disabled,.rc-select-disabled');
  // 先在原行重新取控件。整行被替换时，只有前后均唯一、字段和上下文一致才继续。
  function liveRegion(f, groups, entries, parts) {
    const { region, match } = f;
    const { box, name, index, inputs } = region;
    const root = box.isConnected ? box : document;
    if (root === document && !region.unique) return;
    const candidates = controls(root)
      .map(regionInfo)
      .filter(
        (a) =>
          a &&
          a.index === index &&
          (root === document || a.box === box) &&
          norm(a.name) === norm(name) &&
          (a.inputs.length === inputs.length || inputs.length === 1)
      );
    if (candidates.length !== 1) return;
    const group = candidates[0];
    const e = group.inputs[index];
    const r = regionControl(e);
    if (!allowed(r) || e.multiple || (r.widget !== f.r.widget && index < inputs.length)) return;
    const ctx = sectionOf(e, groups);
    const fresh = findEntry([group.name, ...names(e, false)], ctx, entries, e);
    if (ctx.k !== f.ctx.k || !fresh || fresh.id !== match?.id || fresh.uncertain) return;
    for (let i = 0; i < index; i++) {
      if (!sameRegion(existing(regionControl(group.inputs[i])), parts[i])) return;
    }
    return e;
  }
  async function locateRegion(f, resolve, value) {
    let last;
    const live = await widgets.waitFor(
      () => {
        const e = resolve();
        if (!e || inactive(e)) return;
        if (f.region.index && last !== e) {
          last = e;
          return;
        }
        const r = regionControl(e);
        if (f.region.index && !r.widget && !existing(r) && plan(r, value, 'region').error) return;
        return e;
      },
      f.region.index ? 2100 : 500
    );
    if (!live) return false;
    Object.assign(f.r, regionControl(live));
    return true;
  }
  function inspect(entries, groups) {
    const fields = [],
      seen = new Set();
    const all = controls(document);
    for (const e of all) {
      if (seen.has(e) || !shown(e) || /^(hidden|submit|reset|button|image|range|color)$/i.test(kind(e)))
        continue;
      const radio = e.type === 'radio';
      const nodes =
        radio && e.name
          ? all.filter((n) => n.type === 'radio' && n.name === e.name && n.form === e.form)
          : [e];
      nodes.forEach((n) => seen.add(n));
      const labels = names(e, radio);
      if (
        e.type === 'file' ||
        e.type === 'password' ||
        e.closest(
          '[role=listbox],.ant-select-dropdown,.el-picker-panel,.ant-picker-dropdown,.ant-calendar,.el-select-dropdown'
        ) ||
        (e.type === 'checkbox' && /同意|更新在线简历|协议|隐私|条款/.test(labels.join(' '))) ||
        (/^(推荐码|邀请码|内推码|手机区号|国际区号|国家区号|电话区号|countrycode|dialcode)$/.test(
          norm(labels[0])
        ) &&
          !e.required &&
          !entries.some(
            (x) => x.value && x.k === 'custom' && x.names.some((n) => norm(n) === norm(labels[0]))
          )) ||
        (/^\+\d{1,4}$/.test((e.placeholder || e.value || widgets.selection(e) || '').trim()) &&
          e.type !== 'tel') ||
        /验证码|校验码|短信码|密码|one-time-code|captcha/i.test(labels.join(' '))
      )
        continue;
      const region = regionInfo(e);
      if (region) labels.unshift(region.name);
      const ctx = sectionOf(e, groups);
      const match = findEntry(labels, ctx, entries, e, true);
      const widget =
        !!widgets.host(e) ||
        (site === 'Moka' &&
          e.placeholder === '请选择' &&
          !!match &&
          [
            'gender',
            'idType',
            'politics',
            'ethnicity',
            'nationality',
            'marital',
            'degree',
            'diploma',
            'school',
            'major',
          ].includes(match.key)) ||
        !!(
          e.readOnly &&
          match &&
          [
            'start',
            'end',
            'birth',
            'graduationDay',
            'date',
            'idType',
            'politics',
            'marital',
            'nationality',
            'ethnicity',
            'degree',
            'diploma',
            'gender',
            'city',
            'location',
            'birthPlace',
            'sourceCity',
            'origin',
            'hukou',
            'school',
            'major',
          ].includes(match.key)
        );
      const r = { e, nodes, radio, widget, id: ++sequence };
      const row = {
        id: r.id,
        label:
          (labels[0]?.slice(0, 54) || '未命名字段') +
          (region ? ' · ' + ['省', '市', '区县'][region.index] : ''),
        state: 'skip',
        reason: '未找到明确匹配',
        required: e.required || e.getAttribute('aria-required') === 'true',
      };
      targets.set(row.id, r);
      row.kind = widget ? '选择器' : radio ? '单选' : e.tagName === 'SELECT' ? '下拉' : '输入框';
      row.candidate = match?.title;
      if (
        !region &&
        !radio &&
        !widget &&
        learnable(labels[0], ctx) &&
        !thirdParty.test(labels.join(' ')) &&
        !identity.test(labels.join(' ')) &&
        !e.matches('[type=checkbox]')
      )
        row.learn = { host: location.hostname, section: ctx.k || 'base', label: labels[0].trim() };
      if (match?.learned) row.learned = true;
      rows.push(row);
      if (!allowed(r)) {
        row.reason = '受保护，已跳过';
        continue;
      }
      fields.push({ r, row, ctx, match, labels, region });
      if (region?.inputs.length === 1 && match?.value && widgets.regionParts(match.value)[1]) {
        const cityRow = { ...row, id: ++sequence, label: region.name + ' · 市' };
        rows.push(cityRow);
        fields.push({
          r: { ...r, id: cityRow.id },
          row: cityRow,
          ctx,
          match,
          labels,
          region: { ...region, index: 1 },
        });
      }
    }
    for (const { region } of fields)
      if (region) {
        region.unique =
          fields.filter((f) => f.region?.index === region.index && norm(f.region.name) === norm(region.name))
            .length === 1;
      }
    return fields;
  }
  let busy = false;
  async function scan({ entries, groups, mappings = [], profileId, task }) {
    if (busy) return { ...result(), message: '正在填写，请稍候' };
    busy = true;
    widgets.configure(task);
    try {
      lastProfile = profileId;
      lastLog = '';
      rules = mappings;
      const report = await execute(entries, groups, task || {});
      lastLog = widgets.log();
      return { ...report, log: lastLog };
    } finally {
      await widgets.finish();
      rules = [];
      busy = false;
    }
  }
  // 仅处理唯一的、明确标注经历类别且不会提交表单的添加按钮，逐次等待新控件出现。
  async function expandGroups(groups) {
    for (const g of Object.values(groups)) {
      if (g.count < 2) continue;
      const buttons = () =>
        [...document.querySelectorAll('button[type=button]')].filter(
          (b) =>
            shown(b) &&
            !inactive(b) &&
            !b.closest('a,[role=dialog],[role=listbox]') &&
            ['新增', '添加', '再添加一段'].some(
              (prefix) => norm(label(b)).replace(/^\+/, '') === prefix + norm(g.title)
            )
        );
      for (let i = 0; i < Math.min(g.count - 1, 8); i++) {
        const matches = buttons();
        if (matches.length !== 1) break;
        const root = matches[0].closest('section,fieldset,[data-section],article');
        if (!root || !norm(label(root.querySelector(heading))).includes(norm(g.title))) break;
        const count = () =>
          [...root.querySelectorAll('[data-record],.record,.experience-item')].filter(shown).length;
        const before = count();
        if (!before || before >= g.count) break;
        await widgets.check();
        if (buttons()[0] !== matches[0] || count() !== before) break;
        matches[0].click();
        if (!(await widgets.waitFor(() => count() === before + 1, 900))) break;
      }
    }
  }
  async function execute(entries, groups, options) {
    targets.clear();
    records = [];
    rows = [];
    try {
      await widgets.check();
      await expandGroups(groups);
    } catch (err) {
      if (err === widgets.stopped) return { ...result(), stopped: true, message: '已停止' };
      throw err;
    }
    const fields = inspect(entries, groups);
    const missing = bindGroups(fields, groups, entries);
    const batch = [],
      regions = new Map(),
      verified = [],
      chosen = [];
    let customCount = 0;
    let stopped = false,
      step = 0;
    try {
      for (const f of fields) {
        await widgets.check(step++, fields.length);
        const { r, row, labels, region, match } = f;
        let item = f.item;
        let resolve;
        if (f.blocked) {
          row.reason = f.blocked;
          continue;
        }
        if (region && item?.value) {
          if (!region.index) regions.set(region.box, { next: 0 });
          if (regions.get(region.box)?.next !== region.index) {
            row.reason = '请先核对上一级地区';
            continue;
          }
          const parts = widgets.regionParts(item.value);
          resolve = () => liveRegion(f, groups, entries, parts);
          if (parts[region.index] && !(await locateRegion(f, resolve, parts[region.index]))) {
            row.reason = '地区控件已变化或选项未就绪，请核对';
            continue;
          }
        }
        const e = r.e;
        if (!allowed(r)) {
          row.reason = '控件已变化，请重新扫描';
          continue;
        }
        if (
          e.multiple ||
          inactive(e) ||
          (!r.widget &&
            (!selectable(e) ||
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
              ].includes(e.type)))
        ) {
          row.reason = '只读或暂不支持';
          continue;
        }
        if (identity.test(labels.map(norm).join(' ')) && !['idNumber', 'idType'].includes(item?.key)) {
          row.reason = '证件字段需明确匹配';
          continue;
        }
        if (item?.key === 'idNumber') {
          if (item.locked) {
            row.reason = '如需填写号码，请勾选本次授权';
            continue;
          }
          if (
            !item.names.some((n) => norm(n) === norm(labels[0])) ||
            !['text', 'tel'].includes(e.type) ||
            r.widget
          ) {
            row.reason = '证件号码需明确匹配';
            continue;
          }
          if (!item.sensitive && /身份证|idcard/i.test(norm(labels.join(' ')))) {
            row.reason = '证件类型与身份证字段不符';
            continue;
          }
        }
        if (item?.pending) {
          row.reason = item.key === 'period' ? '请核对任职时间' : '请确认工作年限';
          continue;
        }
        if (item?.k === 'education' && item.key === 'end' && (e.type === 'date' || r.widget)) {
          const exact = entries.find((a) => a.k === item.k && a.i === item.i && a.key === 'graduationDay');
          if (exact?.value && (!item.value || exact.value.slice(0, 7) === item.value)) item = exact;
        }
        row.manual = !r.widget && !['idNumber', 'idType'].includes(item?.key) && !region;
        if (row.manual) records.push(r);
        row.editable = ['text', 'textarea', 'tel', 'url', 'email', 'month', 'date', 'number'].includes(
          e.type
        );
        row.limit = e.maxLength;
        row.suggest = item?.id;
        let key = item?.key,
          value = item?.value;
        if (region && value) {
          value = widgets.regionParts(value)[region.index];
          key = 'region';
          if (!value) {
            row.reason = '地区信息不完整，请手动选择';
            continue;
          }
        }
        const before = existing(r);
        if (before) {
          row.state = 'kept';
          row.reason = '已保留原内容';
          if (region && value) {
            if (norm(before) === norm(value) || widgets.equivalent(before, value, key))
              regions.get(region.box).next++;
            else row.reason = '已保留原地区，下级暂停填写';
          }
          continue;
        }
        if (!value) {
          if (match) row.reason = '没有对应资料';
          continue;
        }
        if (key === 'idNumber') {
          const types = fields.filter((x) => x.match?.key === 'idType' && x.r.e.form === e.form);
          if (
            types.length &&
            (types.length !== 1 ||
              !types[0].item?.value ||
              !(
                norm(existing(types[0].r)) === norm(types[0].item.value) ||
                widgets.equivalent(existing(types[0].r), types[0].item.value, 'idType')
              ))
          ) {
            row.reason = '请先核对证件类型';
            continue;
          }
        }
        if (match.uncertain) {
          row.reason = '匹配依据不足，请人工确认';
          continue;
        }
        if (e.type === 'date' && /^\d{4}-\d{2}$/.test(value)) {
          row.reason = '仅有年月，请补充具体日期';
          continue;
        }
        if (e.type === 'checkbox' && !e.labels?.length && !e.getAttribute('aria-label')) {
          row.reason = '复选框需手动确认';
          continue;
        }
        const dateField =
          ['date', 'birth', 'graduationDay', 'start', 'end'].includes(key) ||
          ['date', 'month'].includes(e.type);
        if (
          (region && options.regions === false) ||
          (dateField && options.dates === false) ||
          (!region && !dateField && (r.widget || e.tagName === 'SELECT') && options.dropdown === false)
        ) {
          row.reason = '本次设置已跳过';
          continue;
        }
        if (r.widget) {
          const attempt = async (node, browser) => {
            await widgets.check();
            if (!allowed(r) || inactive(node) || existing(r) || (resolve && resolve() !== node)) return false;
            try {
              return await widgets.choose(node, value, key, norm, resolve, browser);
            } catch (err) {
              if (err === widgets.stopped) throw err;
              return false;
            }
          };
          const controlled = options.mode === 'browser' && !item.sensitive;
          let ok = await attempt(e, controlled);
          if (
            options.retryAuto !== false &&
            !ok &&
            !existing(r) &&
            e.isConnected &&
            !item.sensitive &&
            allowed(r) &&
            !inactive(e) &&
            (!resolve || resolve() === e) &&
            (!dateField || options.mode === 'hybrid')
          ) {
            await widgets.check();
            widgets.retry();
            ok = await attempt(e, options.mode === 'hybrid');
          }
          if (
            options.retryAuto !== false &&
            !ok &&
            region?.index &&
            !e.isConnected &&
            (await locateRegion(f, resolve, value)) &&
            !existing(r)
          ) {
            await widgets.check();
            widgets.retry();
            ok = await attempt(r.e, controlled || options.mode === 'hybrid');
          }
          if (!ok) {
            row.reason = '未确认选项，请在网页手动选择';
            continue;
          }
          chosen.push({ r, row, value, key, resolve });
          customCount++;
          row.reason = item.title + ' · 在网页修改';
        } else {
          let proposal = plan(r, value, key);
          if (
            options.retryAuto !== false &&
            proposal.error &&
            e.tagName === 'SELECT' &&
            !region &&
            !item.sensitive
          ) {
            for (const wait of [170, 380]) {
              await new Promise((done) => setTimeout(done, wait));
              await widgets.check();
              widgets.retry();
              if (!allowed(r) || existing(r)) break;
              proposal = plan(r, value, key);
              if (!proposal.error) break;
            }
          }
          const { next, error } = proposal;
          if (error) {
            row.reason = error;
            continue;
          }
          if (current(r) === next) {
            row.state = 'kept';
            row.reason = '内容已一致';
            continue;
          }
          if (options.key) {
            await widgets.check();
            if (
              !allowed(r) ||
              inactive(e) ||
              existing(r) ||
              (resolve && resolve() !== e) ||
              plan(r, value, key).next !== next
            ) {
              row.reason = '控件或内容已变化，请核对';
              continue;
            }
          }
          const change = apply(r, next);
          if (!change) {
            row.reason = '网页未接受，请手动填写';
            continue;
          }
          batch.push(change);
          verified.push({ r, row, change, display: existing(r), resolve, value });
          row.reason = item.title + (match?.learned ? ' · 词库' : '');
        }
        row.state = 'filled';
        row.manual = !!row.learn && !r.widget;
        if (region) regions.get(region.box).next++;
      }
      await widgets.check(fields.length, fields.length);
    } catch (err) {
      if (err !== widgets.stopped) throw err;
      stopped = true;
      for (const { row } of fields.slice(Math.max(0, step - 1)))
        if (row.state === 'skip') row.reason = '任务停止，未完成';
    }
    rows.push(...missing);
    if (verified.length || chosen.length)
      await new Promise((done) => setTimeout(done, options.key && options.review && !stopped ? 350 : 160));
    for (const { r, row, value, key, resolve } of chosen) {
      const live = resolve ? resolve() : r.e;
      const text = live?.isConnected ? widgets.selection(live) : '';
      if (
        !text ||
        !(
          norm(text) === norm(value) ||
          widgets.equivalent(text, value, key) ||
          widgets.dayFormat(text) === value
        )
      ) {
        row.state = 'skip';
        row.reason = '网页重置了选择，请核对';
        customCount--;
      } else r.e = live;
    }
    for (const { r, row, change, display, resolve, value } of verified) {
      if (resolve && !r.e.isConnected) {
        change.edited = true;
        const live = resolve();
        if (live && sameRegion(existing(regionControl(live)), value)) {
          row.reason += ' · 在网页修改';
          customCount++;
          continue;
        }
      }
      if (!r.e.isConnected || current(r) !== change.next || existing(r) !== display) {
        change.edited = true;
        row.state = 'skip';
        row.reason = '网页重置了内容，请核对';
      }
    }
    for (const f of fields) {
      const { r, row, item, region } = f;
      if (
        row.state === 'skip' &&
        item?.value &&
        !item.sensitive &&
        !region &&
        !f.blocked &&
        !item.uncertain &&
        /未确认选项|网页重置|没有唯一匹配|网页未接受/.test(row.reason) &&
        r.e.isConnected
      ) {
        row.retry = item.id;
        r.retryName = f.labels[0];
        r.retryKey = item.key;
      }
    }
    const valid = batch.filter((c) => !c.edited);
    batch.filter((c) => c.edited).forEach((c) => c.release());
    if (customCount && !valid.length) {
      changes.forEach((c) => c.release());
      changes = [];
    }
    commit(valid);
    return {
      ...result(),
      stopped,
      message: stopped
        ? '任务已停止，已填内容保留，请核对。'
        : !rows.length
          ? '未找到可见表单，请打开填写页面后重试。'
          : customCount
            ? '已选 ' + customCount + ' 个自定义控件，撤销仅恢复原生控件。'
            : '',
    };
  }
  function locate({ id }) {
    const n = targets.get(id)?.e;
    if (!n?.isConnected) return { error: '页面已更新，请重新扫描' };
    const box = widgets.host(n) || n;
    box.scrollIntoView({ block: 'center', behavior: 'smooth' });
    box.animate(
      [
        { outline: '3px solid #e75c14', outlineOffset: '4px' },
        { outline: '3px solid transparent', outlineOffset: '7px' },
      ],
      2100
    );
    return { ok: true };
  }
  async function retry({ id, entry }) {
    const row = rows.find((x) => x.id === id),
      r = targets.get(id);
    if (
      busy ||
      !r ||
      !entry?.value ||
      entry.id !== row?.retry ||
      entry.key !== r.retryKey ||
      entry.sensitive ||
      !allowed(r) ||
      existing(r) ||
      inactive(r.e) ||
      names(r.e, r.radio)[0] !== r.retryName
    )
      return { error: '字段已变化或已有内容，请重新扫描' };
    busy = true;
    try {
      if (r.widget) {
        if (!(await widgets.choose(r.e, entry.value, entry.key, norm)))
          return { error: '仍未确认选择，请手动核对' };
      } else {
        const { next, error } = plan(r, entry.value, entry.key);
        if (error) return { error };
        const change = apply(r, next);
        if (!change) return { error: '网页未接受' };
        await new Promise((done) => setTimeout(done, 180));
        if (change.edited || !r.e.isConnected || current(r) !== next) {
          change.release();
          return { error: '网页重置了内容' };
        }
        commit([change]);
      }
      Object.assign(row, { state: 'filled', reason: '重试成功', retry: null, manual: false });
      return result();
    } finally {
      busy = false;
    }
  }
  function manual({ id, value, confirm }) {
    if (busy) return { error: '正在填写，请稍候' };
    const r = records.find((a) => a.id === id);
    if (!r || !r.nodes.every((n) => n.isConnected)) return { error: '页面已更新，请重新扫描' };
    const prior = rows.find((x) => x.id === id)?.learn;
    if (prior && names(r.e, r.radio)[0]?.trim() !== prior.label) return { error: '字段已变化，请重新扫描' };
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
  // 只输出固定分类和状态，不序列化页面文字、地址、节点标识、输入值或用户的自定义字段。
  function diagnose({ entries, groups }) {
    const fields = [];
    for (const e of controls(document)) {
      const host = widgets.host(e);
      if (/^(file|password|submit|reset|image|hidden|button|range|color)$/i.test(e.type)) continue;
      const r = regionControl(e);
      const permitted = allowed(r);
      const region = regionInfo(e);
      const labels = names(e, false);
      if (region) labels.unshift(region.name);
      const ctx = sectionOf(e, groups);
      if (ctx.k === 'other' || thirdParty.test(labels.join(' '))) continue;
      const entry = findEntry(labels, ctx, entries, e);
      const hinted = entries.find(
        (x) =>
          x.k === 'base' &&
          ['name', 'email', 'gender', 'birth', 'phone'].includes(x.key) &&
          x.names.some((n) => norm(n) === norm(e.placeholder))
      );
      if (!permitted && !hinted && !['name', 'email', 'phone'].includes(entry?.key)) continue;
      if (!host && !e.readOnly && e.tagName !== 'SELECT' && !entry && !hinted) continue;
      if (/^\+\d{1,4}$/.test(e.placeholder || e.value || '')) continue;
      const type =
        e.tagName === 'SELECT'
          ? '原生下拉'
          : host?.matches('.ant-select,.ant-select-selection')
            ? 'Ant Design'
            : host?.matches('.rc-select,.rc-select-selection')
              ? 'RC Select'
              : host?.matches('.el-select')
                ? 'Element'
                : host
                  ? '组合框'
                  : site === 'Moka' && e.placeholder === '请选择'
                    ? '组合框'
                    : e.readOnly
                      ? '只读输入框'
                      : e.type === 'radio'
                        ? '单选'
                        : '输入框';
      fields.push({
        field: entry?.k === 'base' ? entry.title : hinted?.title || '其他',
        level: region ? ['省', '市', '区县'][region.index] : '',
        type,
        private: !!entry?.sensitive,
        state: !permitted
          ? '保护规则拦截'
          : inactive(e)
            ? '未启用'
            : (e.type === 'radio' || e.type === 'checkbox' ? e.checked : existing(r))
              ? '已有内容'
              : '空白',
        hint: [
          !entry ? '无匹配' : '',
          !entry && ctx.k ? '分组限制' : '',
          !entry && norm(labels[0]) !== norm(e.placeholder) ? '标签不一致' : '',
          !permitted && e.closest('a,button,[contenteditable=true]') ? '嵌套控件' : '',
          !permitted && denied.test(autocompleteHint(e)) ? '自动完成属性' : '',
          !permitted && denied.test([e.name, e.id].join(' ').replace(/[-_]/g, '')) ? '内部标识' : '',
          !permitted && denied.test(labels.join(' '))
            ? '保护词' +
              (/passw/i.test(labels.join(' '))
                ? '（密码）'
                : /verification/i.test(labels.join(' '))
                  ? '（校验）'
                  : '')
            : '',
          e.autocomplete === 'new-password'
            ? '禁用浏览器提示'
            : e.readOnly
              ? '只读'
              : e.placeholder === '请选择'
                ? '通用提示'
                : '',
          e.closest('[class*="select" i]') ? '下拉容器' : '',
          e.closest('[class*="picker" i]') ? '日期容器' : '',
        ]
          .filter(Boolean)
          .join(' / '),
        matched: !!entry,
        linked: !!(
          e.matches('[aria-controls],[aria-owns]') || host?.querySelector('[aria-controls],[aria-owns]')
        ),
      });
    }
    return { site, fields };
  }
  // 手改后仅提示修正对应关系，不记录网页输入内容。
  function status() {
    const report = result();
    return {
      ...report,
      log: lastLog,
      rows: report.rows.map((row) =>
        row.learn && changes.some((c) => c.edited && c.r.id === row.id)
          ? { ...row, reason: '你已修改，可用「替换」修正对应关系', state: 'kept', manual: true }
          : row
      ),
    };
  }
  function jobInfo() {
    if (!/^https?:$/.test(location.protocol)) return {};
    const pick = (s) => labelText(document.querySelector(s)).replace(/\s+/g, ' ').slice(0, 90);
    const role =
      pick('[data-job-title],.job-title,.position-name,.job-name,.position-title,[itemprop=title]') ||
      pick('h1');
    const company =
      pick('.company-name,.company-title,[itemprop=hiringOrganization]') ||
      document.querySelector('meta[property="og:site_name"]')?.content?.slice(0, 70) ||
      '';
    const url = new URL(location.origin + location.pathname);
    for (const [key, value] of new URLSearchParams(location.search))
      if (/^(jobId|positionId|postId|jobCode)$/i.test(key) && /^[\w-]{1,64}$/.test(value))
        url.searchParams.set(key, value);
    return { company: company || location.hostname, role: role || '待核对', url: url.href };
  }
  globalThis.resumePilot = (action, arg) => {
    if (arg?.token && arg.token !== token) return { error: '当前页面已变化，请重新扫描' };
    return { scan, undo, manual, diagnose, locate, retry, jobInfo, status }[action](arg);
  };
})();
