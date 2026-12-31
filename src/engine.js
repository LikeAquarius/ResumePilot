// 在扩展的隔离环境中运行。页面只接收最终写入的值。
(() => {
  if (globalThis.resumePilot) return;
  const widgets = globalThis.resumeControls;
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
  const selectors =
    'input,select,textarea,[role=combobox]:not(input,select,textarea,button):not(:has(input,select,textarea))';
  const fieldBox =
    '.form-item,.form-group,.field,.ant-form-item,.el-form-item,.formItem,.form-row,.form-group-item,[data-field]';
  const captionSelector =
    ':scope > legend,:scope > .label,:scope > .form-label,:scope > label,:scope > .ant-form-item-label,:scope > .el-form-item__label,:scope > .form-item-label';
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
          radio ? outer : explicit,
          radio ? '' : e.getAttribute('aria-label'),
          radio ? '' : linked || inline,
          !radio && prev?.matches('label,span,th,.label') && !prev.querySelector(selectors)
            ? label(prev)
            : '',
          !radio && !linked && near?.matches(fieldBox) && near.querySelectorAll(selectors).length === 1
            ? outer
            : '',
          !radio ? e.placeholder : '',
          !radio ? pickerHint : '',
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
  function findEntry(labels, ctx, entries, e) {
    if (
      ctx.k === 'other' ||
      thirdParty.test(labels.join(' ')) ||
      /编号|工号|学号|备用|备选|其他电话|其他邮箱|第二邮箱/.test(labels[0] || '')
    )
      return null;
    const hints = labels.map(norm).filter(Boolean);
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
      if (item.sensitive && (i !== 0 || !norm(labels[0]))) continue;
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
  function regionInfo(e) {
    let box = e.parentElement,
      name = '';
    const address = /^(现居城市|现居地|现居住地|居住城市|户籍|户籍地|户籍所在地|户口所在地|籍贯)$/;
    for (let depth = 0; depth < 8 && box && box !== document.body; depth++, box = box.parentElement) {
      name = box.getAttribute('aria-label') || label(box.querySelector(captionSelector));
      if (
        !name &&
        box.firstElementChild &&
        !box.firstElementChild.contains(e) &&
        !box.firstElementChild.querySelector(selectors)
      )
        name = labelText(box.firstElementChild);
      if (address.test(norm(name))) break;
      if (box.matches(fieldBox) && name) return;
    }
    if (!box || box === document.body || !address.test(norm(name))) return;
    const inputs = [...box.querySelectorAll(selectors)].filter(
      (x) =>
        shown(x) &&
        !x.matches('input[type=hidden]') &&
        (x.tagName === 'SELECT' || widgets.host(x) || x.readOnly)
    );
    const index = inputs.indexOf(e);
    if (index < 0 || inputs.length < 2 || inputs.length > 3) return;
    if ([...box.querySelectorAll(selectors)].some((n) => shown(n) && !inputs.includes(n))) return;
    return { box, index, name };
  }
  function inspect(entries, groups) {
    const fields = [],
      seen = new Set();
    const all = [...document.querySelectorAll(selectors)];
    for (const e of all) {
      if (seen.has(e) || !shown(e) || /^(hidden|submit|reset|button|image|range|color)$/i.test(kind(e)))
        continue;
      const radio = e.type === 'radio';
      const nodes =
        radio && e.name
          ? all.filter((n) => n.type === 'radio' && n.name === e.name && n.form === e.form)
          : [e];
      nodes.forEach((n) => seen.add(n));
      const region = regionInfo(e);
      const labels = names(e, radio);
      if (region) labels.unshift(region.name);
      const ctx = sectionOf(e, groups);
      const match = findEntry(labels, ctx, entries, e);
      const widget =
        !!widgets.host(e) ||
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
      rows.push(row);
      if (!allowed(r)) {
        row.reason = '受保护，已跳过';
        continue;
      }
      fields.push({ r, row, ctx, match, labels, region });
    }
    return fields;
  }
  let busy = false;
  async function scan({ entries, groups }) {
    if (busy) return { ...result(), message: '正在填写，请稍候' };
    busy = true;
    try {
      return await execute(entries, groups);
    } finally {
      busy = false;
    }
  }
  async function execute(entries, groups) {
    records = [];
    rows = [];
    const fields = inspect(entries, groups);
    const missing = bindGroups(fields, groups, entries);
    const batch = [],
      regions = new Map(),
      verified = [];
    let customCount = 0;
    for (const f of fields) {
      const { r, row, labels, region, match } = f;
      const e = r.e;
      let item = f.item;
      if (f.blocked) {
        row.reason = f.blocked;
        continue;
      }
      if (!allowed(r)) {
        row.reason = '控件已变化，请重新扫描';
        continue;
      }
      if (region) {
        if (!region.index) regions.set(region.box, { next: 0 });
        if (regions.get(region.box)?.next !== region.index) {
          row.reason = '请先核对上一级地区';
          continue;
        }
        if (region.index) await widgets.waitFor(() => !e.matches(':disabled,[aria-disabled=true]'), 600);
      }
      if (
        e.multiple ||
        e.matches(':disabled,[aria-disabled=true]') ||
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
      if (item?.sensitive) {
        if (item.locked) {
          row.reason = '隐私资料默认关闭';
          continue;
        }
        if (
          !item.names.some((n) => norm(n) === norm(labels[0])) ||
          (item.key === 'idNumber' && (!['text', 'tel'].includes(e.type) || r.widget))
        ) {
          row.reason = '隐私字段需明确匹配';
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
      row.manual = !r.widget && !item?.sensitive && !region;
      if (row.manual) records.push(r);
      row.editable = ['text', 'textarea', 'tel', 'url', 'email', 'month', 'date', 'number'].includes(e.type);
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
      if (r.widget) {
        const ok = await widgets.choose(e, value, key, norm).catch(() => false);
        if (!ok) {
          row.reason = '未确认选项，请在网页手动选择';
          continue;
        }
        customCount++;
        row.reason = item.title + ' · 在网页修改';
      } else {
        const makePlan = () => plan(r, value, key);
        let proposal = makePlan();
        if (region?.index && proposal.error && e.tagName === 'SELECT') {
          await widgets.waitFor(() => !makePlan().error, 1100);
          if (existing(r) || !allowed(r)) {
            row.reason = '网页已变更，请核对';
            continue;
          }
          proposal = makePlan();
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
        const change = apply(r, next);
        if (!change) {
          row.reason = '网页未接受，请手动填写';
          continue;
        }
        batch.push(change);
        verified.push({ r, row, change, display: existing(r) });
        row.reason = item.title;
      }
      row.state = 'filled';
      row.manual = false;
      if (region) regions.get(region.box).next++;
    }
    rows.push(...missing);
    if (verified.length) await new Promise((done) => setTimeout(done, 90));
    for (const { r, row, change, display } of verified) {
      if (!r.e.isConnected || current(r) !== change.next || existing(r) !== display) {
        change.edited = true;
        row.state = 'skip';
        row.reason = '网页重置了内容，请核对';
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
      message: !rows.length
        ? '未找到可见表单，请打开填写页面后重试。'
        : customCount
          ? '已选 ' + customCount + ' 个自定义控件，撤销仅恢复原生控件。'
          : '',
    };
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
