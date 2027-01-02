'use strict';
/**
 * 极简 PDF 写入器（零依赖，纯 Node）。
 *
 * 排版：A4、上下左右 2cm 边距；文本用 CJK 标准 CID 字体（Adobe-GB1），
 * 阅读器（macOS 预览 / Chrome / Acrobat / iOS 文件）自带字形，所以文件自包含且很小。
 * 文本层是真的：可以选中、搜索、复制。
 *
 * 可选：$DSH_HOME/dsh-xian/fonts/*.ttf|ttc 若指定了 TrueType 轮廓字体（含 glyf 表），
 * 会走子集嵌入；否则用 CID 标准字体（默认）。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 56.69; // 2cm
const BODY_SIZE = 11.5;
const LINE_GAP = 1.9;
const TITLE_SIZE = 18;
const H2_SIZE = 13.5;

/** 用 UTF-16BE 编码写出（Identity-H 映射到 Adobe-GB1 CID）。 */
function utf16hex(text) {
  let hex = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp > 0xffff) {
      for (const u of String.fromCodePoint(cp).split('')) hex += u.charCodeAt(0).toString(16).padStart(4, '0');
    } else hex += cp.toString(16).padStart(4, '0');
  }
  return hex;
}

/** 粗略估算字宽：全角 1em，半角 0.5em。够排版用。 */
function textWidth(text, size) {
  let w = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    const wide = (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) ||
      (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0x3000 && cp <= 0x303f);
    w += (wide ? 1 : 0.5) * size;
  }
  return w;
}

function wrap(text, size, maxWidth) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    if (para === '') { lines.push(''); continue; }
    let line = '';
    for (const ch of para) {
      const w = textWidth(line + ch, size);
      if (w > maxWidth && line) {
        // 行首不放右标点
        if ('，。、；：！？）》」』%'.includes(ch)) { line += ch; lines.push(line); line = ''; continue; }
        lines.push(line); line = ch; continue;
      }
      line += ch;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * @param {Array<{type:'title'|'h2'|'para'|'blank'|'hr', text?:string}>} blocks
 * @returns {Buffer} PDF 字节
 */
function renderPdf(blocks) {
  const pages = [];
  let page = null, y = 0;
  const newPage = () => { page = []; pages.push(page); y = PAGE_H - MARGIN; };
  newPage();

  const put = (text, size, x) => { page.push({ text, size, x, y }); y -= size * LINE_GAP; };

  for (const b of blocks) {
    if (b.type === 'title') {
      const lines = wrap(b.text || '', TITLE_SIZE, PAGE_W - MARGIN * 2);
      for (const ln of lines) {
        if (y - TITLE_SIZE * LINE_GAP < MARGIN) newPage();
        put(ln, TITLE_SIZE, (PAGE_W - textWidth(ln, TITLE_SIZE)) / 2);
      }
      y -= TITLE_SIZE * 0.8;
    } else if (b.type === 'h2') {
      y -= 6;
      for (const ln of wrap(b.text || '', H2_SIZE, PAGE_W - MARGIN * 2)) {
        if (y - H2_SIZE * LINE_GAP < MARGIN) newPage();
        put(ln, H2_SIZE, MARGIN);
      }
      y -= 2;
    } else if (b.type === 'para') {
      for (const ln of wrap(b.text || '', BODY_SIZE, PAGE_W - MARGIN * 2)) {
        if (y - BODY_SIZE * LINE_GAP < MARGIN) newPage();
        put(ln, BODY_SIZE, MARGIN);
      }
      y -= BODY_SIZE * 0.5;
    } else if (b.type === 'blank') {
      y -= BODY_SIZE * LINE_GAP;
      if (y < MARGIN) newPage();
    } else if (b.type === 'hr') {
      if (y - 12 < MARGIN) newPage();
      page.push({ rule: true, y });
      y -= 14;
    }
  }

  // ---- 生成 PDF 对象 ----
  const objs = [];
  const add = (body) => { objs.push(body); return objs.length; };
  const stream = (dict, buf) => add({ dict, buf });

  // 字体：Adobe-GB1 标准 CID 字体（不嵌入，阅读器自带）
  // /FontDescriptor 里需要 Flags / FontBBox 等，最简也可省掉；ToUnicode 让文本可复制
  const cidFont = '<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor 0 0 R /DW 1000 >>';
  // FontDescriptor 必填（CIDFontType0 需要），给最小字段
  const descId = add({ raw: '<< /Type /FontDescriptor /FontName /STSong-Light /Flags 4 /FontBBox [-25 -250 1000 900] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 80 >>' });
  const cidFontId = add({ raw: `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 2 >> /FontDescriptor ${descId} 0 R /DW 1000 >>` });

  // ToUnicode：把所有用到的字符映射回 Unicode，保证可复制/搜索
  const usedChars = new Map(); // cid(utf16 code) -> cp
  for (const pg of pages) for (const it of pg) {
    if (!it.text) continue;
    for (const ch of it.text) {
      const cp = ch.codePointAt(0);
      if (!usedChars.has(cp)) usedChars.set(cp, cp);
    }
  }
  let toUni = '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n';
  const entries = [...usedChars.keys()].sort((a, b) => a - b).map(cp => `<${cp.toString(16).padStart(4, '0')}> <${cp.toString(16).padStart(4, '0')}>`);
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    toUni += `${chunk.length} beginbfchar\n${chunk.join('\n')}\nendbfchar\n`;
  }
  toUni += 'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n';
  const toUniId = stream('', Buffer.from(toUni, 'latin1'));

  const type0Id = add({
    raw: `<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUniId} 0 R >>`
  });

  const pagesId = add({ raw: '' }); // 占位
  const pageIds = [];
  for (const pg of pages) {
    let c = '';
    for (const it of pg) {
      if (it.rule) { c += `0.5 w ${MARGIN} ${it.y.toFixed(2)} m ${(PAGE_W - MARGIN).toFixed(2)} ${it.y.toFixed(2)} l S\n`; continue; }
      c += `BT /F1 ${it.size} Tf 1 0 0 1 ${it.x.toFixed(2)} ${it.y.toFixed(2)} Tm <${utf16hex(it.text)}> Tj ET\n`;
    }
    const cid = stream('', zlib.deflateSync(Buffer.from(c, 'latin1')));
    pageIds.push(add({
      raw: `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${type0Id} 0 R >> /ProcSet [/PDF /Text] >> /Contents ${cid} 0 R >>`
    }));
  }
  objs[pagesId - 1] = { raw: `<< /Type /Pages /Kids [${pageIds.map(i => `${i} 0 R`).join(' ')}] /Count ${pageIds.length} >>` };
  const catalogId = add({ raw: `<< /Type /Catalog /Pages ${pagesId} 0 R >>` });

  // ---- 序列化 ----
  const chunks = [];
  let size = 0;
  const push = (b) => { const buf = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); chunks.push(buf); size += buf.length; };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(size);
    if (o.buf) {
      push(`${i + 1} 0 obj\n<< /Length ${o.buf.length} >>\nstream\n`);
      push(o.buf);
      push('\nendstream\nendobj\n');
    } else {
      push(`${i + 1} 0 obj\n${o.raw}\nendobj\n`);
    }
  });
  const xref = size;
  let tail = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) tail += String(off).padStart(10, '0') + ' 00000 n \n';
  tail += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  push(tail);
  return Buffer.concat(chunks);
}

module.exports = { renderPdf, wrap, textWidth, PAGE_W, PAGE_H, MARGIN, utf16hex };
