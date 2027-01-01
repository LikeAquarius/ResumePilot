import { zipSync, strToU8 } from '../vendor/fflate.mjs';
import { download } from './backup.js';
const columns = {
  company: '公司',
  role: '岗位',
  status: '状态',
  profile: '简历',
  applied: '投递日期',
  next: '笔试或面试时间',
  note: '备注',
  url: '招聘链接',
  created: '创建日期',
  updated: '更新日期',
};
export function exportJobs(jobs) {
  const escape = (s) =>
    String(s ?? '')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const body = [columns, ...jobs]
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        Object.keys(columns)
          .map(
            (k, j) =>
              '<c r="' +
              String.fromCharCode(65 + j) +
              (i + 1) +
              '" t="inlineStr"><is><t xml:space="preserve">' +
              escape(row[k]) +
              '</t></is></c>'
          )
          .join('') +
        '</row>'
    )
    .join('');
  const doc = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = (type, target) =>
    strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
        doc +
        '/' +
        type +
        '" Target="' +
        target +
        '"/></Relationships>'
    );
  const bytes = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
    ),
    '_rels/.rels': rel('officeDocument', 'xl/workbook.xml'),
    'xl/_rels/workbook.xml.rels': rel('worksheet', 'worksheets/sheet1.xml'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="' +
        sheet +
        '" xmlns:r="' +
        doc +
        '"><sheets><sheet name="投递记录" sheetId="1" r:id="rId1"/></sheets></workbook>'
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet xmlns="' +
        sheet +
        '"><cols><col min="1" max="10" width="24" customWidth="1"/></cols><sheetData>' +
        body +
        '</sheetData></worksheet>'
    ),
  });
  download(
    'ResumePilot-投递记录.xlsx',
    bytes,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
}
