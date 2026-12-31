// 只读取本地 XLSX 包内的可见单元格。跳过公式、批注、宏、外部关系和隐藏行列。
import { unzipSync } from '../vendor/fflate.mjs';
import { schema } from './data.js';
import { known, valueFor } from './resume-parser.js';

const nodes = (p, tag) => [...p.getElementsByTagNameNS('*', tag)];
const first = (p, tag) => p.getElementsByTagNameNS('*', tag)[0];
const enabled = (s) => /^(1|true)$/i.test(s);
const tooLarge = 'Excel 内容过多，请仅保留需要导入的简历表。';
function xml(bytes) {
  if (!bytes) throw Error('Excel 缺少工作表，请另存为标准 .xlsx 文件。');
  const str = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(str)) throw Error('Excel 中含不支持的 XML 声明。');
  const doc = new DOMParser().parseFromString(str, 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('Excel 文件结构损坏，请另存后重试。');
  return doc;
}
function column(cell, fallback) {
  const letters = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
  return letters ? [...letters].reduce((v, c) => 26 * v + c.charCodeAt(0) - 64, 0) : fallback;
}
const rich = (n) =>
  nodes(n, 't')
    .filter((t) => !t.closest('rPh'))
    .map((t) => t.textContent)
    .join('')
    .trim();
const clean = (s) => s.replace(/[\s*：:]/g, '');
function group(title) {
  const s = clean(title).replace(/^[一二三四五六七八九十\d]+[、.]/, '');
  if (/^(基本信息|个人信息|基本资料|个人资料|联系方式|求职意向|隐私资料)$/.test(s)) return 'base';
  return Object.keys(schema).find(
    (k) => schema[k].match && new RegExp('^(?:' + schema[k].match + ')$', 'i').test(s)
  );
}
function dateText(cell, type, mac) {
  const s = cell.value;
  if (!['date', 'month'].includes(type)) return s;
  let date = s;
  if (cell.numeric && Number(s) > 0 && Number(s) < 150000 && !(s.length === 4 && /^(19|20)/.test(s))) {
    const serial = Math.floor(Number(s));
    if (!mac && serial === 60) return null;
    const epoch = mac ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, serial < 60 ? 31 : 30);
    date = new Date(epoch + serial * 86400000).toISOString().slice(0, 10);
  }
  if (type === 'month' && valueFor('date', date)) return valueFor('date', date).slice(0, 7);
  return valueFor(type, date);
}
export function readExcel(bytes) {
  let size = 0,
    files;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        if (
          !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[\w.-]+\.xml)$/.test(
            f.name
          )
        )
          return false;
        size += Math.max(f.size, f.originalSize);
        if (size > 12 * 1024 * 1024) throw Error(tooLarge);
        return true;
      },
    });
  } catch (e) {
    throw Error(
      e.message === tooLarge ? tooLarge : '无法读取 Excel，请检查加密或损坏情况，另存为 .xlsx 后重试。'
    );
  }
  const book = xml(files['xl/workbook.xml']);
  const mac = enabled(first(book, 'workbookPr')?.getAttribute('date1904'));
  const rels = new Map(
    nodes(xml(files['xl/_rels/workbook.xml.rels']), 'Relationship')
      .filter((r) => r.getAttribute('TargetMode') !== 'External')
      .map((r) => [r.getAttribute('Id'), r.getAttribute('Target')])
  );
  const strings = files['xl/sharedStrings.xml']
    ? nodes(xml(files['xl/sharedStrings.xml']), 'si').map(rich)
    : [];
  const rows = [],
    raw = [],
    warnings = new Set(),
    next = {};
  let cells = 0,
    chars = 0;
  const sheets = nodes(book, 'sheet').filter(
    (s) => !s.hasAttribute('state') || s.getAttribute('state') === 'visible'
  );
  if (sheets.length > 24) throw Error(tooLarge);
  for (const sheet of sheets) {
    const id = [...sheet.attributes].find((a) => a.localName === 'id')?.value;
    const path = rels.get(id)?.replace(/^\/xl\/|^\.\//, '');
    if (!/^worksheets\/[\w.-]+\.xml$/.test(path)) continue;
    const doc = xml(files['xl/' + path]);
    const hidden = nodes(doc, 'col')
      .filter((c) => enabled(c.getAttribute('hidden')))
      .map((c) => [+c.getAttribute('min'), +c.getAttribute('max')]);
    const title = sheet.getAttribute('name') || '工作表';
    if (/说明|示例|待确认|通讯录|紧急联系人|家庭成员|推荐人|证明人/.test(title)) continue;
    let section = group(title) || 'base',
      header = null,
      pair = null,
      slots = {},
      personRows = 0;
    const resolve = (label) => known(clean(label), section);
    function add(label, cell, number) {
      if (!label || !cell?.value || /^(备注|说明|序号|填表说明|填写说明|编号)$/.test(clean(label))) return;
      const field = resolve(label);
      const v = cell.value;
      if (field?.key === 'idNumber' && cell.numeric) {
        warnings.add('已跳过数值型证件号码，请在 Excel 中用文本重新输入原号码。');
        return;
      }
      const source = title + ' · 第 ' + number + ' 行 · ' + label;
      raw.push(source + '：' + v);
      if (!field) {
        rows.push({ label, source, value: v, review: true });
        return;
      }
      const { k, key, type } = field;
      const value = dateText(cell, type, mac);
      let index = 0;
      if (k !== 'base') {
        if (!slots[k] || (key === schema[k].fields[0][0] && slots[k].keys.has(key))) {
          const i = next[k] || 0;
          next[k] = i + 1;
          slots[k] = { i, keys: new Set() };
        }
        index = slots[k].i;
        slots[k].keys.add(key);
      }
      const suspect =
        !value ||
        (key === 'phone' && !/^(\+?86[- ]?)?1[3-9]\d{9}$/.test(v)) ||
        (key === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) ||
        (key === 'name' && k === 'base' && /[\d@]/.test(v)) ||
        /^(无|待确认|待定|暂无|未填写)$/.test(v);
      rows.push({ k, key, index, value: value || v, source, review: suspect });
    }
    for (const [i, row] of nodes(doc, 'row').entries()) {
      if (enabled(row.getAttribute('hidden'))) continue;
      const line = new Map();
      let col = 0;
      for (const c of nodes(row, 'c')) {
        if (++cells > 12000) throw Error(tooLarge);
        col = column(c, col + 1);
        if (hidden.some(([min, max]) => col >= min && col <= max)) continue;
        if (first(c, 'f')) {
          warnings.add('公式单元格已跳过，请先粘贴为值。');
          continue;
        }
        const t = c.getAttribute('t') || 'n';
        const v = first(c, 'v')?.textContent?.trim() || '';
        const value =
          t === 's' && v
            ? strings[Number(v)]
            : t === 'inlineStr'
              ? rich(c)
              : t === 'b'
                ? v === '1'
                  ? '是'
                  : '否'
                : t === 'e'
                  ? ''
                  : v;
        if (!value) continue;
        chars += value.length;
        if (chars > 80000) throw Error(tooLarge);
        line.set(col, { value, numeric: t === 'n' });
      }
      if (!line.size) continue;
      const number = row.getAttribute('r') || i + 1;
      const values = [...line.values()].map((c) => c.value);
      const [a, b] = values;
      if (/^(待确认|填写说明|注意事项|家庭成员|紧急联系人信息|推荐人信息|证明人信息)/.test(a)) break;
      if (line.size === 1 && group(a)) {
        section = group(a);
        header = pair = null;
        slots = {};
        continue;
      }
      if (
        /^(字段|字段名称|表单字段|项目|名称|信息项)$/.test(clean(a)) &&
        /^(内容|填写内容|字段值|值|填写值|信息)$/.test(clean(b || ''))
      ) {
        pair = [...line.keys()];
        header = null;
        slots = {};
        continue;
      }
      const hints = [...new Set(values.map((v) => resolve(v)?.k).filter(Boolean))];
      const inferred = hints.length === 1 ? hints[0] : section;
      const headerField = (v) => known(clean(v), inferred);
      if (
        !pair &&
        values.length > 1 &&
        headerField(b) &&
        (headerField(a) || /^(序号|编号)$/.test(a)) &&
        values.filter(headerField).length >= 2
      ) {
        section = inferred;
        header = line;
        continue;
      }
      if (header) {
        const personal = [...header].some(
          ([c, h]) =>
            resolve(h.value)?.k === 'base' &&
            ['name', 'phone', 'email', 'idNumber'].includes(resolve(h.value)?.key) &&
            line.has(c)
        );
        if (personal && ++personRows > 1) throw Error('检测到多行个人信息，请只保留一人的资料后再导入。');
        slots = {};
        for (const [key, h] of header) add(h.value, line.get(key), number);
      } else if (pair) {
        add(line.get(pair[0])?.value, line.get(pair[1]), number);
      } else if (line.size >= 2) {
        const start = line.keys().next().value;
        add(a, line.get(start + 1), number);
        for (const [c, cell] of line)
          if (c >= start + 2 && (c - start) % 2 === 0 && resolve(cell.value))
            add(cell.value, line.get(c + 1), number);
      } else {
        rows.push({ value: a, review: true, source: title + ' · 第 ' + number + ' 行' });
        raw.push(a);
      }
      if (rows.length > 300) throw Error(tooLarge);
    }
  }
  if (new Set(rows.filter((r) => r.k === 'base' && r.key === 'name').map((r) => r.value)).size > 1)
    throw Error('存在不同姓名，请只保留一人的资料后再导入。');
  const warning = [...warnings].join('');
  if (!rows.length) throw Error(warning || '未找到可导入的 Excel 内容，请检查可见工作表。');
  return { text: raw.join('\n'), rows, warning };
}
