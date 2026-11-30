// Fichiers Excel (.xlsx) et Word (.docx) écrits directement, sans bibliothèque :
// ce sont des archives zip de fichiers XML.

export type Cell = string | number | null | undefined;

const encoder = new TextEncoder();
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const escapeXml = (value: Cell) =>
  String(value ?? "")
    // Caractères de contrôle interdits en XML : le fichier ne s'ouvrirait pas.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// ---------- Archive zip (sans compression) ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(content);
    // Champs communs à l'en-tête local et au répertoire central ; noms en UTF-8.
    const common = new DataView(new ArrayBuffer(26));
    [20, 0x0800, 0, time, date].forEach((value, index) => common.setUint16(index * 2, value, true));
    common.setUint32(10, crc32(data), true);
    common.setUint32(14, data.length, true);
    common.setUint32(18, data.length, true);
    common.setUint16(22, name.length, true);
    const shared = new Uint8Array(common.buffer);
    const local = new Uint8Array(30 + name.length);
    local.set([0x50, 0x4b, 3, 4]);
    local.set(shared, 4);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    central.set([0x50, 0x4b, 1, 2, 20, 0]);
    central.set(shared, 6);
    new DataView(central.buffer).setUint32(42, offset, true);
    central.set(name, 46);
    parts.push(local, data);
    directory.push(central);
    offset += local.length + data.length;
  }
  const size = directory.reduce((total, entry) => total + entry.length, 0);
  const end = new Uint8Array(22);
  const view = new DataView(end.buffer);
  end.set([0x50, 0x4b, 5, 6]);
  view.setUint16(8, directory.length, true);
  view.setUint16(10, directory.length, true);
  view.setUint32(12, size, true);
  view.setUint32(16, offset, true);
  const archive = new Uint8Array(offset + size + 22);
  let position = 0;
  for (const part of [...parts, ...directory, end]) {
    archive.set(part, position);
    position += part.length;
  }
  return archive;
}

const contentTypes = (overrides: Array<[string, string]>) =>
  `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${overrides.map(([part, type]) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join("")}</Types>`;
const relations = (items: Array<[string, string]>) =>
  `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join("")}</Relationships>`;

// ---------- Excel ----------

function columnName(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : columnName(Math.floor(index / 26) - 1) + columnName(index % 26);
}

/** Classeur d'une feuille : intitulés en gras et figés, filtres, colonnes ajustées. */
export function xlsxFile(sheetName: string, head: string[], rows: Cell[][]): Uint8Array<ArrayBuffer> {
  // Le texte reste du texte (un téléphone garde son zéro, rien n'est lu comme une formule).
  const cell = (value: Cell, row: number, column: number, style: number) => {
    const reference = `${columnName(column)}${row}`;
    return typeof value === "number"
      ? `<c r="${reference}" s="${style}"><v>${value}</v></c>`
      : `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  };
  const line = (values: Cell[], row: number, style: number) => `<row r="${row}">${values.map((value, column) => cell(value, row, column, style)).join("")}</row>`;
  const widths = head.map((label, column) => Math.min(60, Math.max(8, label.length + 4, ...rows.map((row) => String(row[column] ?? "").length + 2))));
  const range = `A1:${columnName(head.length - 1)}${rows.length + 1}`;
  return zip({
    "[Content_Types].xml": contentTypes([["/xl/workbook.xml", "spreadsheetml.sheet.main"], ["/xl/worksheets/sheet1.xml", "spreadsheetml.worksheet"], ["/xl/styles.xml", "spreadsheetml.styles"]]),
    "_rels/.rels": relations([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": relations([["worksheet", "worksheets/sheet1.xml"], ["styles", "styles.xml"]]),
    "xl/styles.xml": `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF14285C"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${range}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${line(head, 1, 1)}${rows.map((row, index) => line(row, index + 2, 0)).join("")}</sheetData><autoFilter ref="${range}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape"/></worksheet>`,
  });
}

// ---------- Word ----------

export type WordLine = { text: string; bold?: boolean };
export type WordPage = { title: string; lines: WordLine[] };

const run = (text: Cell, options: { bold?: boolean; size?: number; color?: string } = {}) =>
  `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${options.bold ? "<w:b/>" : ""}${options.color ? `<w:color w:val="${options.color}"/>` : ""}<w:sz w:val="${(options.size ?? 10) * 2}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
const paragraph = (content: string, options: { after?: number; breakBefore?: boolean; keepNext?: boolean } = {}) =>
  `<w:p><w:pPr>${options.keepNext ? "<w:keepNext/>" : ""}${options.breakBefore ? "<w:pageBreakBefore/>" : ""}<w:spacing w:before="0" w:after="${options.after ?? 60}"/></w:pPr>${content}</w:p>`;

/** Document A4 paysage : un tableau, puis une page par dossier s'il y en a. */
export function docxFile(options: { title: string; subtitle: string; columns: Array<{ label: string; width: number }>; rows: Cell[][]; pages?: WordPage[]; footer?: string }): Uint8Array<ArrayBuffer> {
  // Largeur utile d'un A4 paysage, marges de 15 mm, en vingtièmes de point.
  const usable = 15137;
  const total = options.columns.reduce((sum, column) => sum + column.width, 0);
  const widths = options.columns.map((column) => Math.round((column.width / total) * usable));
  const cell = (value: Cell, column: number, header: boolean, shaded: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${widths[column]}" w:type="dxa"/>${header || shaded ? `<w:shd w:val="clear" w:color="auto" w:fill="${header ? "14285C" : "F4F7FC"}"/>` : ""}</w:tcPr>${paragraph(run(value, header ? { bold: true, size: 9, color: "FFFFFF" } : { size: 9 }), { after: 0 })}</w:tc>`;
  const row = (values: Cell[], header: boolean, shaded = false) =>
    `<w:tr><w:trPr><w:cantSplit/>${header ? "<w:tblHeader/>" : ""}</w:trPr>${options.columns.map((_, column) => cell(values[column], column, header, shaded)).join("")}</w:tr>`;
  const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="CFD7E6"/>`;
  const table = `<w:tbl><w:tblPr><w:tblW w:w="${usable}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join("")}</w:tblGrid>${row(options.columns.map((column) => column.label), true)}${options.rows.map((values, index) => row(values, false, index % 2 === 1)).join("")}</w:tbl>`;
  const heading = (title: string, breakBefore = false) =>
    paragraph(run("IPAIM UNIVERSITY", { bold: true, size: 14, color: "14285C" }), { after: 20, breakBefore, keepNext: true }) +
    paragraph(run(title, { bold: true, size: 13, color: "14285C" }), { after: 20, keepNext: true }) +
    paragraph(run(options.subtitle, { size: 9, color: "5A6478" }), { after: 160, keepNext: true });
  const pages = (options.pages ?? []).map((page) => heading(page.title, true) + page.lines.map((line) => paragraph(run(line.text, { bold: line.bold, size: line.bold ? 11 : 10 }), { keepNext: line.bold })).join("")).join("");
  const body = `${heading(options.title)}${table}${paragraph(run(""))}${pages}<w:sectPr><w:footerReference w:type="default" r:id="rId1"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="850" w:right="850" w:bottom="850" w:left="850" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>`;
  const namespaces = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  return zip({
    "[Content_Types].xml": contentTypes([["/word/document.xml", "wordprocessingml.document.main"], ["/word/footer1.xml", "wordprocessingml.footer"]]),
    "_rels/.rels": relations([["officeDocument", "word/document.xml"]]),
    "word/_rels/document.xml.rels": relations([["footer", "footer1.xml"]]),
    "word/document.xml": `${XML_HEAD}<w:document ${namespaces}><w:body>${body}</w:body></w:document>`,
    "word/footer1.xml": `${XML_HEAD}<w:ftr ${namespaces}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${run(options.footer ?? "", { size: 8, color: "6E7887" })}</w:p></w:ftr>`,
  });
}

// ---------- Téléchargement ----------

const TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function saveOffice(bytes: Uint8Array<ArrayBuffer>, name: string, extension: keyof typeof TYPES) {
  const url = URL.createObjectURL(new Blob([bytes], { type: TYPES[extension] }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${name}.${extension}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Laisse au navigateur le temps de lire le fichier avant de le libérer.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
