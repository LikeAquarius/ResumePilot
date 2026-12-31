// 文档内容只进入纯文本视图。绝不挂载来自简历的 HTML，也不打开文档里的链接。
import { parseMaster } from './master.js';
const MB = 1024 * 1024;
// 只跟随照片单元格直接引用的内部图片，忽略外部链接及其他附件。
function photo(bytes, unzipSync, id) {
  const read = (name, limit) =>
    unzipSync(bytes, {
      filter: (f) => f.name === name && Math.max(f.size, f.originalSize) <= limit,
    })[name];
  const xml = new TextDecoder().decode(read('word/_rels/document.xml.rels', MB));
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const rel = [...doc.getElementsByTagNameNS('*', 'Relationship')].find((n) => n.getAttribute('Id') === id);
  const target = rel?.getAttribute('Target');
  if (!/^media\/[\w.-]+\.(jpe?g|png)$/i.test(target) || rel.hasAttribute('TargetMode')) return;
  const data = read('word/' + target, 2 * MB);
  if (!data) return;
  const mime = data[0] === 255 && data[1] === 216 ? 'jpeg' : data[0] === 137 && data[1] === 80 ? 'png' : '';
  if (!mime) return;
  let binary = '';
  for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192));
  return 'data:image/' + mime + ';base64,' + btoa(binary);
}
const bounds = '简历内容过长，请拆分后导入，或粘贴需要的文字。';
function pdfLines(items) {
  const lines = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const [, , , , x, y] = item.transform;
    const last = lines.at(-1);
    if (!last || Math.abs(last.y - y) > Math.max(2, item.height * 0.35)) lines.push({ y, parts: [] });
    lines.at(-1).parts.push({ x, end: x + item.width, text: item.str.trim() });
  }
  return lines
    .map(({ parts }) => {
      parts.sort((a, b) => a.x - b.x);
      return parts
        .map((part, i) => {
          const gap = i ? part.x - parts[i - 1].end : 0;
          return (gap > 14 ? '  ' : gap > 1.5 ? ' ' : '') + part.text;
        })
        .join('');
    })
    .join('\n');
}
async function pdf(bytes) {
  const lib = await import('../vendor/pdf.min.mjs');
  lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  const task = lib.getDocument({
    data: bytes,
    cMapUrl: new URL('../vendor/cmaps/', import.meta.url).href,
    cMapPacked: true,
    useWorkerFetch: false,
    useWasm: false,
    isEvalSupported: false,
    disableFontFace: true,
    enableXfa: false,
    verbosity: 0,
  });
  const pages = [];
  try {
    const doc = await task.promise;
    if (doc.numPages > 30) throw new RangeError(bounds);
    let size = 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = pdfLines(content.items);
      size += text.length;
      if (size > 80000) throw new RangeError(bounds);
      pages.push(text);
      page.cleanup();
    }
    const missing = pages.filter((t) => !t.trim()).length;
    return {
      text: pages.join('\n'),
      warning: missing ? '有 ' + missing + ' 页未提取到文字，图片内容请手动补充。' : '',
    };
  } finally {
    await task.destroy();
  }
}
async function word(bytes) {
  const { unzipSync } = await import('../vendor/fflate.mjs');
  let size = 0;
  const parts = unzipSync(bytes, {
    filter: (file) => {
      if (!/^word\/(document|header\d+|footer\d+)\.xml$/.test(file.name)) return false;
      size += Math.max(file.originalSize, file.size);
      if (size > 6 * MB) throw new RangeError(bounds);
      return true;
    },
  });
  if (!parts['word/document.xml']) throw Error();
  const lines = [];
  for (const name of Object.keys(parts).sort(
    (a, b) => Number(!a.includes('header')) - Number(!b.includes('header'))
  )) {
    const xml = new TextDecoder().decode(parts[name]);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error();
    if (name === 'word/document.xml') {
      const master = parseMaster(doc);
      if (master) {
        if (master.photoId) {
          try {
            master.photo = photo(bytes, unzipSync, master.photoId);
          } catch {
            /* 仍可核对文字 */
          }
          if (!master.photo) master.warning += '未读取到照片，请在基本信息中添加。';
        }
        return master;
      }
    }
    for (const p of doc.getElementsByTagNameNS('*', 'p')) {
      const spans = [];
      for (const n of p.querySelectorAll('*')) {
        if (n.closest('p') !== p || n.closest('del')) continue;
        if (n.localName === 't') spans.push(n.textContent);
        if (n.localName === 'tab') spans.push('  ');
        if (['br', 'cr'].includes(n.localName)) spans.push('\n');
      }
      lines.push(spans.join(''));
    }
  }
  return { text: lines.join('\n'), warning: '' };
}
export async function extract(file) {
  if (!file?.size) throw Error('文件为空。请选择有内容的简历。');
  if (file.size > 12 * MB) throw Error('文件超过 12 MB，请压缩或拆分后再试。');
  if (!/\.(docx|pdf|xlsx)$/i.test(file.name))
    throw Error('支持 PDF、Word (.docx) 和 Excel (.xlsx)。旧版 .doc、.xls 请先另存为新格式或粘贴文字。');
  if (/\.xlsx$/i.test(file.name)) {
    const { readExcel } = await import('./excel.js');
    return readExcel(new Uint8Array(await file.arrayBuffer()));
  }
  const isPDF = /\.pdf$/i.test(file.name);
  let result;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    result = await (isPDF ? pdf : word)(bytes);
  } catch (error) {
    if (error.name === 'PasswordException')
      throw Error('PDF 已加密。请先使用自己的密码打开并另存为未加密文件。');
    if (error.message === bounds || error.message.startsWith('识别结果超过')) throw error;
    throw Error('未能读取文件。请检查文件格式、加密状态或改用粘贴文字。');
  }
  if (!result.text.trim()) throw Error('没有可提取的文字。扫描件和图片暂不支持 OCR，请粘贴简历文字。');
  if (result.text.length > 80000) throw Error(bounds);
  return result;
}
