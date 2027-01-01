import { schema, keys } from './data.js';

const clean = (text) =>
  String(text || '')
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();
const names = new Map();
for (const k of keys.filter((k) => k !== 'custom')) {
  for (const [key, title, type, aliases] of schema[k].fields) {
    for (const name of new Set([title, ...aliases.split(' ')])) {
      if (!name) continue;
      const norm = clean(name);
      if (!names.has(norm)) names.set(norm, []);
      if (!names.get(norm).some((x) => x.k === k && x.key === key)) names.get(norm).push({ k, key, type });
    }
  }
}
const headings = {
  base: '个人信息|联系信息|基本资料|个人资料|基本信息|个人简历|简历|profile|resume',
  education: '教育经历|教育背景|学历信息|教育信息|教育|education',
  work: '工作经历|工作经验|职业经历|工作履历|任职经历|工作背景|workexperience|employment',
  intern: '实习经历|实习经验|实习实践|internships?',
  project: '项目经历|项目经验|实践项目|项目实践|科研项目|projects?|projectexperience',
  award: '获奖情况|获奖经历|荣誉奖项|奖项荣誉|荣誉奖励|个人荣誉|awards?',
  cert: '资格证书|技能证书|证书|职业资格|certifications?',
  skills: '个人技能|专业技能|技术技能|技能特长|技能|掌握技能|专业能力|skills',
  intro: '自我评价|个人简介|自我介绍|个人总结|自我描述|summary',
};
function heading(text) {
  const label = clean(text).replace(/[：:]$/, '');
  return Object.keys(headings).find((k) => new RegExp('^(?:' + headings[k] + ')$', 'i').test(label));
}
const atom = /((?:19|20)\d{2})[年./-]\s*(0?[1-9]|1[0-2])(?!\d)月?/;
const range = new RegExp(
  atom.source + '\\s*(?:[-—–~～至到]+|to)\\s*(?:' + atom.source + '|至今|现在|今|present)',
  'i'
);
const month = (y, m) => y + '-' + m.padStart(2, '0');
export function valueFor(type, value) {
  if (type === 'month') {
    const found = value.match(atom);
    return found && found[0] === value ? month(found[1], found[2]) : null;
  }
  if (type === 'date') {
    const d = value.match(/^(\d{4})[年./-](\d{1,2})[月./-](\d{1,2})日?$/);
    if (!d) return null;
    const iso = month(d[1], d[2]) + '-' + d[3].padStart(2, '0');
    const date = new Date(iso);
    return !isNaN(date) && date.toISOString().slice(0, 10) === iso ? iso : null;
  }
  return value;
}
export function known(label, section) {
  const options = names.get(clean(label)) || [];
  return options.find((x) => x.k === section) || (options.length === 1 ? options[0] : null);
}
const phone = /(?<!\d)(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}(?!\d)/;
const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i;
const sensitive =
  /紧急联系人|身份证|证件号码|银行卡|密码|推荐人|证明人|家庭成员|监护人|家属|第三方|备用电话|备用邮箱/;
const splitLabels = new RegExp(
  '[\\s|｜,，;；](?=(?:' +
    [...names.keys()]
      .filter((n) => /^[a-z\u4e00-\u9fa5]+$/i.test(n))
      .sort((a, b) => b.length - a.length)
      .join('|') +
    ')\\s*[:：])',
  'ig'
);

// 每条记录保留来源及分组序号。未知内容只进入核对列表。
export function parseResume(input) {
  if (input.length > 80000) throw Error('文字过长，请拆分导入。');
  const rows = [],
    latest = {};
  let section = 'base',
    nextBlock = false;
  function unassigned(value, label = '') {
    rows.push({ value, label, source: label ? label + '：' + value : value });
  }
  function add(k, key, value, source, review = false) {
    value = value.trim();
    if (!value) return;
    const [, title, type] = schema[k].fields.find((f) => f[0] === key);
    const normalized = valueFor(type, value);
    if (!normalized) return unassigned(value, title);
    const primary = schema[k].fields[0][0];
    let block = latest[k];
    if (
      !block ||
      (k !== 'base' &&
        ((nextBlock && k === section) || (block.keys.has(key) && [primary, 'start'].includes(key))))
    ) {
      block = latest[k] = { index: (block?.index ?? -1) + 1, keys: new Set() };
      if (k === section) nextBlock = false;
    }
    const prev = rows.at(-1);
    if (type === 'area' && prev?.k === k && prev.index === block.index && prev.key === key) {
      prev.value += '\n' + normalized;
      prev.source += '\n' + source;
      prev.review ||= review;
      return;
    }
    const suspect =
      (key === 'phone' && normalized.match(phone)?.[0] !== normalized) ||
      (key === 'email' && normalized.match(email)?.[0] !== normalized) ||
      (type !== 'area' && /[\u4e00-\u9fa5]{1,12}\s*[:：]/.test(normalized)) ||
      (k === 'base' && key === 'name' && (normalized.length > 32 || /[\d@|｜]/.test(normalized)));
    rows.push({
      k,
      key,
      index: block.index,
      value: normalized,
      source,
      review: review || suspect || block.keys.has(key),
    });
    block.keys.add(key);
  }
  const lines = input
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap((line) =>
      sensitive.test(line)
        ? [line]
        : line
            .trim()
            .replace(/^[•●▪◆▶·]\s*/, '')
            .split(splitLabels)
            .flatMap((part) => part.split(/[\s|｜;；](?=[\u4e00-\u9fa5]{2,10}\s*[:：])/))
    )
    .map((t) => t.trim().replace(/^[|｜]\s*|\s*[|｜]$/g, ''))
    .filter(Boolean);
  if (lines.length > 600) throw Error('文本段落过多，请分段导入。');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 4000) {
      unassigned(line);
      continue;
    }
    const h = heading(line);
    if (h) {
      section = h;
      nextBlock = true;
      continue;
    }
    const identity = line.match(
      /^(身份证号码?|证件号码?|身份证件号码?|证件类型|身份证件类型)\s*[:：]\s*([A-Za-z0-9-]{6,24}|身份证|居民身份证|护照)$/
    );
    if (identity && section === 'base') {
      const isType = identity[1].endsWith('类型');
      add(
        'base',
        isType ? 'idType' : 'idNumber',
        identity[2],
        line,
        !isType || !/^(身份证|居民身份证|护照)$/.test(identity[2])
      );
      continue;
    }
    if (sensitive.test(line)) {
      unassigned(line);
      continue;
    }
    const pair = line.match(/^([^:：]{1,24})\s*[:：]\s*(.+)$/);
    if (pair && !/^https?$/i.test(pair[1])) {
      const field = known(pair[1], section);
      if (field) add(field.k, field.key, pair[2], line);
      else unassigned(pair[2], pair[1].trim());
      continue;
    }
    const label = known(line.replace(/[:：]$/, ''), section);
    const after = lines[i + 1];
    if (
      label &&
      after &&
      !heading(after) &&
      !known(after, section) &&
      !/[:：]/.test(after) &&
      !sensitive.test(after)
    ) {
      add(label.k, label.key, after, line + ' ' + after);
      i++;
      continue;
    }
    if (section === 'skills' || section === 'intro') {
      add('base', section, line, line, true);
      continue;
    }
    let text = line;
    if (section === 'base') {
      for (const [key, pattern] of [
        ['email', email],
        ['phone', phone],
      ]) {
        const found = text.match(pattern);
        if (found) {
          add('base', key, found[0], line, true);
          text = text.replace(found[0], ' ').replace(/[|｜]/g, ' ').trim();
        }
      }
      if (!text) continue;
      if (i < 3 && /^[\u4e00-\u9fa5]{2,4}$/.test(text)) {
        add('base', 'name', text, line, true);
        continue;
      }
    }
    if (['education', 'work', 'intern', 'project'].includes(section)) {
      const dates = text.match(range);
      if (dates) {
        add(section, 'start', month(dates[1], dates[2]), line);
        if (dates[3]) add(section, 'end', month(dates[3], dates[4]), line);
        text = text.replace(dates[0], ' ').trim();
        if (!text) continue;
      }
    }
    if (section === 'education' || /大学|学院|职业学校/.test(text)) {
      const school = text.match(/[\u4e00-\u9fa5]{2,24}(?:大学|学院|职业学校)/);
      const degree = text.match(/本科|大专|专科|硕士研究生|博士研究生|研究生|硕士|博士/);
      if (school) {
        add('education', 'school', school[0], line, true);
        text = text.replace(school[0], '');
        if (degree) {
          add('education', /^(硕士|博士)$/.test(degree[0]) ? 'diploma' : 'degree', degree[0], line, true);
          text = text.replace(degree[0], '');
        }
        text = text.replace(/[|｜]/g, ' ').trim();
        if (/^[\u4e00-\u9fa5]{2,20}$/.test(text)) {
          add('education', 'major', text, line, true);
          continue;
        }
        if (!text) continue;
      }
    }
    if (['work', 'intern', 'project', 'award', 'cert'].includes(section)) {
      const first = schema[section].fields[0][0];
      const parts = text.split(/\s{2,}|\s*[|｜]\s*/).filter(Boolean);
      if ((nextBlock || !latest[section]?.keys.has(first)) && parts[0]?.length <= 65) {
        add(section, first, parts.shift(), line, true);
        if (parts.length === 1 && ['work', 'intern', 'project'].includes(section))
          add(section, section === 'project' ? 'role' : 'job', parts.shift(), line, true);
        if (parts.length) unassigned(parts.join(' '));
        continue;
      }
      if (section === 'project' && latest[section]?.keys.has(first)) {
        add(section, 'detail', text, line, true);
        continue;
      }
    }
    unassigned(text);
  }
  if (rows.length > 300) throw Error('识别结果超过 300 项，请按章节导入。');
  return rows;
}

// 相同名称且日期不冲突才提示合并，绝不按位置覆盖原有经历。
export function assignTargets(rows, data) {
  const map = new Map(),
    assigned = new Set();
  const counts = Object.fromEntries(keys.slice(1).map((k) => [k, data[k].length]));
  for (const row of rows) {
    if (!row.k) {
      row.target = '';
      continue;
    }
    const k = row.k;
    let index = 0;
    if (k !== 'base') {
      const block = k + '.' + row.index;
      if (!map.has(block)) {
        const fields = Object.fromEntries(
          rows.filter((r) => r.k === k && r.index === row.index).map((r) => [r.key, r.value])
        );
        const primary = schema[k].fields[0][0];
        const candidates = data[k]
          .map((r, i) => ({ r, i }))
          .filter(
            ({ r }) =>
              fields[primary] &&
              clean(fields[primary]) === clean(r[primary]) &&
              ['start', 'end', 'date'].every((key) => !fields[key] || !r[key] || r[key] === fields[key])
          );
        const unique = candidates.length === 1 && !assigned.has(k + '.' + candidates[0].i);
        const slot = unique ? candidates[0].i : counts[k]++;
        const ambiguous =
          !fields[primary] ||
          candidates.length > 0 ||
          rows.some((r) => r.k === k && r.index === row.index && r.key === primary && r.review);
        map.set(block, { slot, ambiguous });
        assigned.add(k + '.' + slot);
      }
      index = map.get(block).slot;
      row.review ||= map.get(block).ambiguous;
    }
    row.target = [k, index, row.key].join('.');
  }
  const duplicates = new Map();
  for (const row of rows) {
    if (!row.target) continue;
    if (duplicates.has(row.target)) {
      duplicates.get(row.target).review = true;
      row.review = true;
    }
    duplicates.set(row.target, row);
  }
  return counts;
}
