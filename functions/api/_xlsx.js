/* A minimal .xlsx writer, so the orders export is a real spreadsheet and not a
 * renamed CSV.
 *
 * Why not a library: this Pages project has no npm install step in its deploy
 * workflow (the build runs `npm run build` with no dependencies installed), and
 * Pages Functions are bundled at deploy time from what is on disk. A dependency
 * added to package.json would not be there when wrangler bundles the functions,
 * so the deploy would fail on a missing module. This file has no imports and
 * writes the handful of parts an .xlsx needs.
 *
 * A sheet is written with inline strings (no sharedStrings part) and numbers as
 * numbers, so Excel, Numbers, LibreOffice and Google Sheets all open it with the
 * values typed rather than as text.
 */

const encoder = new TextEncoder();

/* CRC-32, the one thing a ZIP container needs that JavaScript does not give us. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/* One stored (uncompressed) entry. Stored is legal ZIP and keeps this file to a
 * single page of code; a workbook of a few thousand rows is small either way. */
function zipEntry(name, bytes, modified) {
  const nameBytes = encoder.encode(name);
  const time = ((modified.getUTCHours() << 11) | (modified.getUTCMinutes() << 5) | (modified.getUTCSeconds() / 2)) & 0xffff;
  const date = (((modified.getUTCFullYear() - 1980) << 9) | ((modified.getUTCMonth() + 1) << 5) | modified.getUTCDate()) & 0xffff;
  const crc = crc32(bytes);
  const local = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(local.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0x0800, true); // UTF-8 names and content
  view.setUint16(8, 0, true); // stored
  view.setUint16(10, time, true);
  view.setUint16(12, date, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, bytes.length, true);
  view.setUint32(22, bytes.length, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true);
  local.set(nameBytes, 30);
  return { local, nameBytes, crc, size: bytes.length, time, date };
}

function zip(files, modified = new Date()) {
  const entries = [];
  let offset = 0;
  for (const [name, text] of files) {
    const bytes = text instanceof Uint8Array ? text : encoder.encode(text);
    const entry = zipEntry(name, bytes, modified);
    entry.offset = offset;
    entry.bytes = bytes;
    entries.push(entry);
    offset += entry.local.length + bytes.length;
  }
  const centralSize = entries.reduce((sum, entry) => sum + 46 + entry.nameBytes.length, 0);
  const out = new Uint8Array(offset + centralSize + 22);
  const view = new DataView(out.buffer);
  let cursor = 0;
  for (const entry of entries) {
    out.set(entry.local, cursor);
    cursor += entry.local.length;
    out.set(entry.bytes, cursor);
    cursor += entry.bytes.length;
  }
  for (const entry of entries) {
    view.setUint32(cursor, 0x02014b50, true);
    view.setUint16(cursor + 4, 20, true);
    view.setUint16(cursor + 6, 20, true);
    view.setUint16(cursor + 8, 0x0800, true);
    view.setUint16(cursor + 10, 0, true);
    view.setUint16(cursor + 12, entry.time, true);
    view.setUint16(cursor + 14, entry.date, true);
    view.setUint32(cursor + 16, entry.crc, true);
    view.setUint32(cursor + 20, entry.size, true);
    view.setUint32(cursor + 24, entry.size, true);
    view.setUint16(cursor + 28, entry.nameBytes.length, true);
    view.setUint16(cursor + 30, 0, true);
    view.setUint16(cursor + 32, 0, true);
    view.setUint16(cursor + 34, 0, true);
    view.setUint16(cursor + 36, 0, true);
    view.setUint32(cursor + 38, 0, true);
    view.setUint32(cursor + 42, entry.offset, true);
    out.set(entry.nameBytes, cursor + 46);
    cursor += 46 + entry.nameBytes.length;
  }
  view.setUint32(cursor, 0x06054b50, true);
  view.setUint16(cursor + 4, 0, true);
  view.setUint16(cursor + 6, 0, true);
  view.setUint16(cursor + 8, entries.length, true);
  view.setUint16(cursor + 10, entries.length, true);
  view.setUint32(cursor + 12, centralSize, true);
  view.setUint32(cursor + 16, offset, true);
  view.setUint16(cursor + 20, 0, true);
  return out;
}

function xmlText(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/* A1, B1, ... AA1. 26 columns is all an orders export needs, but the maths is general. */
export function columnName(index) {
  let name = "";
  let value = index + 1;
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

/* One cell. Numbers stay numbers so a merchant can sum a column; everything else
 * is an inline string, and a leading = + - @ is defused the way the CSV export
 * already does it, so a customer name cannot become a formula. */
function cellXml(reference, value, style) {
  const styleAttribute = style ? ` s="${style}"` : "";
  if (value === null || value === undefined || value === "") return `<c r="${reference}"${styleAttribute}/>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}"${styleAttribute}><v>${value}</v></c>`;
  let text = String(value);
  if (/^[=+@-]/.test(text)) text = "'" + text;
  return `<c r="${reference}"${styleAttribute} t="inlineStr"><is><t xml:space="preserve">${xmlText(text)}</t></is></c>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3E4C4"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/**
 * Build a one-sheet workbook.
 * columns: [{ header, width, kind }] — kind "number" keeps the value numeric,
 *          anything else is text. rows: array of arrays in column order.
 */
export function buildXlsx({ sheetName = "Sheet1", columns, rows, modified = new Date() }) {
  const safeSheetName = String(sheetName || "Sheet1").replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet1";
  const headerRow = columns.map((column, index) => cellXml(columnName(index) + "1", column.header, 1)).join("");
  const bodyRows = rows.map((row, rowIndex) => {
    const number = rowIndex + 2;
    const cells = columns.map((column, index) => {
      const value = row[index];
      const numeric = column.kind === "number" && typeof value === "number" && Number.isFinite(value);
      return cellXml(columnName(index) + number, value, numeric ? 0 : column.kind === "number" ? 0 : 2);
    }).join("");
    return `<row r="${number}">${cells}</row>`;
  }).join("");
  const columnsXml = columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.width || 16}" customWidth="1"/>`).join("");
  const lastColumn = columnName(Math.max(0, columns.length - 1));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${lastColumn}${rows.length + 1}"/><sheetViews><sheetView workbookViewId="0" tabSelected="1"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${columnsXml}</cols><sheetData><row r="1">${headerRow}</row>${bodyRows}</sheetData><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xmlText(safeSheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", workbook],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", STYLES],
    ["xl/worksheets/sheet1.xml", sheet],
  ], modified);
}
