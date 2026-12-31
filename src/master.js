// 只在有明确列头的网申母版中使用。说明列及末尾的待确认清单不作为答案。
import { schema, privateKeys } from './data.js';

const compact = (s) => s.replace(/\s+/g, '');
const split = (s) =>
  s
    .split(/[　\t]+|\s{2,}/)
    .map((x) => x.trim())
    .filter(Boolean);
const months = (s) =>
  [...s.matchAll(/(\d{4})[年./-](1[0-2]|0?[1-9])(?!\d)/g)].map(([, y, m]) => y + '-' + m.padStart(2, '0'));
const descendants = (node, tag) => [...node.getElementsByTagNameNS('*', tag)];
function text(node) {
  return [...node.querySelectorAll('*')]
    .filter((x) => !x.closest('del'))
    .map((x) => {
      if (x.localName === 't') return x.textContent;
      if (x.localName === 'tab') return '　';
      if (['br', 'cr'].includes(x.localName)) return '\n';
      return '';
    })
    .join('')
    .trim();
}
function byLabel(label) {
  for (const k of ['base', 'education']) {
    for (const [key, title, , aliases] of schema[k].fields) {
      if ([title, ...aliases.split(' ')].some((name) => compact(name) === label)) return [k, key];
    }
  }
}
export function parseMaster(doc) {
  const body = descendants(doc, 'body')[0];
  if (!body) return;
  const blocks = [...body.children];
  const tables = blocks.filter((b) => b.localName === 'tbl');
  const first = tables.find((t) => {
    const header = descendants(t, 'tr')[0];
    return header && descendants(header, 'tc').slice(0, 2).map(text).join('|') === '表单字段|填写内容';
  });
  if (!first) return;
  const rows = [],
    raw = [],
    messages = [];
  let photoId;
  function put(k, key, value, index = 0, source = '', review = false) {
    value = value?.trim();
    if (!value || /^(?:无|待补充|待确认|暂无|未填写|—|-)$/.test(value)) return;
    const previous = rows.find((r) => r.k === k && r.key === key && r.index === index);
    if (previous?.value === value) return;
    rows.push({ k, key, value, index, source, review: review || (k === 'base' && privateKeys.has(key)) });
  }
  const edu = (key, value) => put('education', key, value);
  function dates(k, value, index = 0) {
    const [from, to] = months(value);
    put(k, 'start', from, index);
    if (!value.includes('至今')) put(k, 'end', to, index);
  }
  let section = '',
    item,
    projects = 0,
    expected,
    checkYears = false;
  const groups = {};
  const add = (k, values) => {
    const index = groups[k] ?? 0;
    groups[k] = index + 1;
    for (const [key, v] of Object.entries(values)) put(k, key, v, index);
    return index;
  };
  function finish() {
    if (!item) return;
    const { k, values, period, lines } = item;
    values[k === 'project' ? 'detail' : 'tasks'] = lines.join('\n');
    const i = add(k, values);
    dates(k, period, i);
    item = null;
  }
  for (const block of blocks.slice(blocks.indexOf(first))) {
    if (block.localName === 'tbl') {
      const tr = descendants(block, 'tr');
      if (
        block !== first &&
        (!tr.length || descendants(tr[0], 'tc').slice(0, 2).map(text).join('|') !== '项目|内容')
      )
        continue;
      for (const row of tr.slice(1)) {
        const cells = descendants(row, 'tc');
        if (cells.length < 2) continue;
        const label = compact(text(cells[0])),
          v = text(cells[1]);
        if (label === '照片') {
          const blip = descendants(cells[1], 'blip')[0];
          photoId = blip && [...blip.attributes].find((a) => a.localName === 'embed')?.value;
          continue;
        }
        if (!label || !v) continue;
        raw.push(label + '：' + v);
        if (label === '身高/体重') {
          const m = v.match(/^([\d.]+)\s*(?:cm|厘米)?\s*[\/／]\s*([\d.]+)\s*(?:kg|千克)?$/i);
          if (m) {
            put('base', 'height', m[1]);
            put('base', 'weight', m[2]);
          } else rows.push({ label, value: v, review: true });
        } else if (label === '学校与学院') {
          const [school, college] = split(v);
          edu('school', school);
          edu('college', college);
        } else if (label === '学历/学位') {
          const [degree, diploma, mode, duration] = v.split(/\s*[/／，,]\s*/);
          edu('degree', degree);
          edu('diploma', diploma);
          edu('studyMode', mode);
          edu('duration', duration?.replace(/^学制/, ''));
        } else if (label === '起止时间') dates('education', v);
        else if (label === '毕业时间' || label === '毕业日期') {
          edu('end', months(v)[0]);
          if (/^\d{4}-\d{2}-\d{2}$/.test(v)) edu('graduationDay', v);
        } else if (label === '出生日期') put('base', 'birth', v.replace(/[（(].*$/, ''));
        else if (label === '工作年限') put('base', 'workYears', v);
        else {
          const match = byLabel(label);
          if (match) put(...match, v.replace(/^、/, ''));
          else rows.push({ label, value: v, review: true });
        }
      }
      continue;
    }
    if (block.localName !== 'p') continue;
    const line = text(block);
    if (!line) continue;
    if (/待确认.*(?:信息|补充)|^待确认[：:]?$/.test(line)) {
      checkYears = blocks.slice(blocks.indexOf(block)).some((n) => text(n).includes('工作年限'));
      break;
    }
    const title = line.match(/^[一二三四五六七八九十\d]+[、.．]\s*(.+)$/);
    if (title) {
      finish();
      section = title[1];
      continue;
    }
    const parts = split(line);
    if (section === '项目经历' && /^共.{1,3}个项目/.test(line)) {
      const number = line.match(/^共(.+?)个项目/)[1].replace('两', '二');
      expected = Number(number) || '零一二三四五六七八九十'.indexOf(number);
      continue;
    }
    raw.push(line);
    if (section === '实习经历' && parts.length >= 3 && months(parts.at(-1)).length) {
      finish();
      item = { k: 'intern', values: { company: parts[0], job: parts[1] }, period: parts.at(-1), lines: [] };
    } else if (
      section === '项目经历' &&
      /^项目[一二三四五六七八九十\d]+$/.test(parts[0]) &&
      parts.length >= 4
    ) {
      finish();
      projects++;
      item = {
        k: 'project',
        values: { name: parts.slice(1, -2).join(' '), role: parts.at(-2) },
        period: parts.at(-1),
        lines: [],
      };
    } else if (section === '任职经历' && /任职时间[：:]/.test(line)) {
      finish();
      const [position, period] = line.split(/任职时间[：:]/);
      item = {
        k: 'campus',
        values: {
          position: position.replace(/^[（(]\d+[）)]\s*/, '').replace(/[，,]\s*$/, ''),
          period: period.replace(/[；;]$/, ''),
        },
        period,
        lines: [],
      };
    } else if (item) item.lines.push(line.replace(/^工作内容[：:]/, ''));
    else if (section === '专业技能') (groups.skills ??= []).push(line);
    else if (section === '荣誉奖项' && parts.length >= 3)
      add('award', { name: parts[0], detail: parts.slice(1, -1).join(' '), level: parts.at(-1) });
    else if (section === '自我评价' && /[：:]/.test(line)) {
      const pos = line.search(/[：:]/);
      add('variants', { direction: line.slice(0, pos), text: line.slice(pos + 1) });
    } else rows.push({ value: line, review: true });
  }
  finish();
  put('base', 'skills', groups.skills?.join('\n'));
  if (checkYears && rows.some((r) => r.key === 'workYears'))
    messages.push('工作年限需在基本信息中确认后才能填充。');
  if (expected > 0 && projects !== expected)
    messages.push('项目数量与说明不符，解析到 ' + projects + ' 段。');
  if (rows.length > 300) throw new RangeError('识别结果超过 300 项，请按章节导入。');
  return { text: raw.join('\n'), rows, photoId, checkYears, warning: messages.join('') };
}
