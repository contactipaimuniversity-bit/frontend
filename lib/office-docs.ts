// Fichiers Excel (.xlsx) et Word (.docx) écrits directement, sans bibliothèque :
// ce sont des archives zip de fichiers XML.
import { LOGO_DATA_URL } from "@/lib/brand-logo-data";

export type Cell = string | number | null | undefined;

const encoder = new TextEncoder();
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const escapeXml = (value: Cell) =>
  String(value ?? "")
    // Une espace ordinaire : chercher « 06 611 22 33 » dans le tableur trouve le numéro.
    .replace(/\u00a0/g, " ")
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

export function zip(files: Record<string, string | Uint8Array>): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = typeof content === "string" ? encoder.encode(content) : content;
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

const contentTypes = (overrides: Array<[string, string]>, withJpeg = false) =>
  `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${withJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ""}${overrides.map(([part, type]) => `<Override PartName="${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`).join("")}</Types>`;
const relations = (items: Array<[string, string]>) =>
  `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${target}"/>`).join("")}</Relationships>`;

// ---------- Excel ----------

function columnName(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : columnName(Math.floor(index / 26) - 1) + columnName(index % 26);
}

export type Tone = "ok" | "wait" | "bad";
export type SheetColumn = { label: string; center?: boolean; bold?: boolean; /** Une somme : à droite, avec ses espaces (1 141 000), et toujours un nombre pour le tableur. */ amount?: boolean; /** Largeur voulue, pour une feuille à remplir. */ width?: number; tone?: (value: string) => Tone | undefined };
export type Sheet = { name: string; columns: SheetColumn[]; rows: Cell[][] };

// Styles du classeur. Chaque style de ligne existe en blanc et en bande claire (+1).
const STYLE = { brand: 1, title: 2, subtitle: 3, rule: 4, head: 5, headCenter: 6, total: 7, text: 8, center: 10, bold: 12, ok: 14, wait: 16, bad: 18, amount: 20 } as const;
const NAVY = "FF14285C";
const fontXml = (size: number, color: string, bold = false) => `<font>${bold ? "<b/>" : ""}<sz val="${size}"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;
const fillXml = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`;
const sideXml = (side: string, style: string, color: string) => `<${side} style="${style}"><color rgb="${color}"/></${side}>`;
const xf = (font: number, fill: number, border: number, horizontal: string, wrap = true, indent = 0, format = 0) =>
  `<xf numFmtId="${format}"${format ? ' applyNumberFormat="1"' : ""} fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${horizontal}" vertical="center"${wrap ? ' wrapText="1"' : ""}${indent ? ` indent="${indent}"` : ""}/></xf>`;
// Polices : 0 texte, 1 marque, 2 titre, 3 sous-titre, 4 en-tête, 5 gras, 6 vert, 7 orange, 8 rouge, 9 total.
const FONTS = [fontXml(11, "FF1E283C"), fontXml(18, NAVY, true), fontXml(13, NAVY, true), fontXml(10, "FF5A6478"), fontXml(11, "FFFFFFFF", true), fontXml(11, "FF1E283C", true), fontXml(11, "FF166534", true), fontXml(11, "FF9A5B00", true), fontXml(11, "FFB91C1C", true), fontXml(11, NAVY, true)];
// Fonds : 2 en-tête, 3 bande, 4 total. Bordures : 1 cellule, 2 filet doré.
const FILLS = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', fillXml(NAVY), fillXml("FFF4F7FC"), fillXml("FFE2E8F5")];
const BORDERS = [
  "<border><left/><right/><top/><bottom/><diagonal/></border>",
  `<border>${["left", "right", "top", "bottom"].map((side) => sideXml(side, "thin", "FFCFD7E6")).join("")}<diagonal/></border>`,
  `<border><left/><right/><top/>${sideXml("bottom", "medium", "FFC8941B")}<diagonal/></border>`,
];
const pair = (font: number, horizontal: string, indent = 0, format = 0) => [xf(font, 0, 1, horizontal, true, indent, format), xf(font, 3, 1, horizontal, true, indent, format)];
const CELL_XFS = [
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  xf(1, 0, 0, "left", false, 1),
  xf(2, 0, 0, "left", false, 1),
  xf(3, 0, 0, "left", false, 1),
  xf(0, 0, 2, "left", false),
  xf(4, 2, 1, "left", true, 1),
  xf(4, 2, 1, "center"),
  xf(9, 4, 1, "left", false, 1),
  ...pair(0, "left", 1),
  ...pair(0, "center"),
  ...pair(5, "left", 1),
  ...pair(6, "center"),
  ...pair(7, "center"),
  ...pair(8, "center"),
  // Format 3 : les milliers séparés, à la façon de l'ordinateur qui ouvre le fichier.
  ...pair(0, "right", 1, 3),
];
const STYLES_XML = `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${FONTS.length}">${FONTS.join("")}</fonts><fills count="${FILLS.length}">${FILLS.join("")}</fills><borders count="${BORDERS.length}">${BORDERS.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${CELL_XFS.length}">${CELL_XFS.join("")}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const HEAD_ROW = 5;

function sheetXml(sheet: Sheet, title: string, subtitle: string, total: string | undefined, withLogo: boolean) {
  const { columns, rows } = sheet;
  const last = columnName(columns.length - 1);
  const styleOf = (column: SheetColumn, value: Cell) => {
    const tone = column.tone?.(String(value ?? ""));
    return tone ? STYLE[tone] : column.amount ? STYLE.amount : column.center ? STYLE.center : column.bold ? STYLE.bold : STYLE.text;
  };
  // Le texte reste du texte (un téléphone garde son zéro, rien n'est lu comme une formule).
  const cell = (value: Cell, row: number, column: number, style: number) => {
    const reference = `${columnName(column)}${row}`;
    if (value === null || value === undefined || value === "") return `<c r="${reference}" s="${style}"/>`;
    return typeof value === "number"
      ? `<c r="${reference}" s="${style}"><v>${value}</v></c>`
      : `<c r="${reference}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  };
  // Ligne d'un seul texte, sur toute la largeur du tableau.
  const wide = (text: string, row: number, style: number, height: number, from = 1) =>
    `<row r="${row}" ht="${height}" customHeight="1">${columns.map((_, column) => cell(column === Math.min(from, columns.length - 1) ? text : "", row, column, style)).join("")}</row>`;
  const longest = (value: Cell) => Math.max(0, ...String(value ?? "").split("\n").map((part) => part.length));
  const widths = columns.map((column, index) => column.width ?? (index === 0 ? 11 : Math.min(column.center ? 24 : 50, Math.max(12, column.label.length + 5, ...rows.map((row) => longest(row[index]) * (column.bold ? 1.4 : 1.1) + 4)))));
  const lastRow = HEAD_ROW + rows.length;
  const endRow = total ? lastRow + 1 : lastRow;
  const merges = [1, 2, 3].map((row) => `${columnName(Math.min(1, columns.length - 1))}${row}:${last}${row}`).concat(total ? `A${endRow}:${last}${endRow}` : []);
  // Une feuille très large ne se réduit pas : elle deviendrait illisible une fois imprimée.
  const fit = columns.length <= 14;
  return `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><tabColor rgb="${NAVY}"/><pageSetUpPr fitToPage="${fit ? 1 : 0}"/></sheetPr><dimension ref="A1:${last}${endRow}"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="${fit ? 0 : 3}" ySplit="${HEAD_ROW}" topLeftCell="${fit ? "A" : "D"}${HEAD_ROW + 1}" activePane="${fit ? "bottomLeft" : "bottomRight"}" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width.toFixed(1)}" customWidth="1"/>`).join("")}</cols><sheetData>${wide("IPAIM UNIVERSITY", 1, STYLE.brand, 26)}${wide(title, 2, STYLE.title, 20)}${wide(subtitle, 3, STYLE.subtitle, 17)}${wide("", 4, STYLE.rule, 6)}<row r="${HEAD_ROW}" ht="26" customHeight="1">${columns.map((column, index) => cell(column.label, HEAD_ROW, index, column.center || column.tone || column.amount ? STYLE.headCenter : STYLE.head)).join("")}</row>${rows
    .map((values, index) => {
      const row = HEAD_ROW + 1 + index;
      // La hauteur suit le texte : retours à la ligne et textes plus longs que leur colonne.
      const lines = Math.max(1, ...values.map((value, column) => String(value ?? "").split("\n").reduce((sum, part) => sum + Math.max(1, Math.ceil((part.length + 2) / widths[column])), 0)));
      return `<row r="${row}" ht="${Math.min(400, lines * 15 + 6)}" customHeight="1">${columns.map((column, position) => cell(values[position], row, position, styleOf(column, values[position]) + (index % 2))).join("")}</row>`;
    })
    .join("")}${total ? wide(total, endRow, STYLE.total, 22, 0) : ""}</sheetData><autoFilter ref="A${HEAD_ROW}:${last}${lastRow}"/><mergeCells count="${merges.length}">${merges.map((merge) => `<mergeCell ref="${merge}"/>`).join("")}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape"${fit ? ' fitToWidth="1" fitToHeight="0"' : ""}/><headerFooter><oddFooter>&amp;L&amp;8IPAIM University&amp;C&amp;8${escapeXml(escapeFooter(title))}&amp;R&amp;8Page &amp;P / &amp;N</oddFooter></headerFooter>${withLogo ? '<drawing r:id="rId1"/>' : ""}</worksheet>`;
}

// Dans un pied de page Excel, « & » annonce une commande : on le double.
const escapeFooter = (text: string) => text.replace(/&/g, "&&");

/** Classeur mis en page : logo, titre, filtres, tableau, total, prêt à imprimer en A4 paysage. */
export function xlsxFile(options: { title: string; subtitle: string; /** La dernière ligne ; rien sur une feuille à remplir. */ total?: string; sheets: Sheet[]; logo?: Uint8Array | null }): Uint8Array<ArrayBuffer> {
  const { logo, title, total } = options;
  const subtitle = options.subtitle.charAt(0).toLocaleUpperCase("fr") + options.subtitle.slice(1);
  const names = new Set<string>();
  // Nom d'onglet : 31 caractères, sans signes réservés, jamais deux fois le même.
  const sheets = options.sheets.map((sheet) => {
    let name = sheet.name.replace(/[\\/?*[\]:']/g, " ").trim().slice(0, 28) || "Feuille";
    while (names.has(name.toLowerCase())) name = `${name} 2`;
    names.add(name.toLowerCase());
    return { ...sheet, name };
  });
  const part = (index: number) => `sheet${index + 1}.xml`;
  const range = (sheet: Sheet) => `$A$${HEAD_ROW}:$${columnName(sheet.columns.length - 1)}$${HEAD_ROW + sheet.rows.length}`;
  const files: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": contentTypes(
      [["/xl/workbook.xml", "spreadsheetml.sheet.main"], ...sheets.map((_, index) => [`/xl/worksheets/${part(index)}`, "spreadsheetml.worksheet"] as [string, string]), ["/xl/styles.xml", "spreadsheetml.styles"], ...(logo ? ([["/xl/drawings/drawing1.xml", "drawing"]] as Array<[string, string]>) : [])],
      Boolean(logo),
    ),
    "_rels/.rels": relations([["officeDocument", "xl/workbook.xml"]]),
    "xl/workbook.xml": `${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets><definedNames>${sheets.map((sheet, index) => `<definedName name="_xlnm._FilterDatabase" localSheetId="${index}" hidden="1">'${escapeXml(sheet.name)}'!${range(sheet)}</definedName>`).join("")}${sheets.map((sheet, index) => `<definedName name="_xlnm.Print_Titles" localSheetId="${index}">'${escapeXml(sheet.name)}'!$${HEAD_ROW}:$${HEAD_ROW}</definedName>`).join("")}</definedNames></workbook>`,
    "xl/_rels/workbook.xml.rels": relations([...sheets.map((_, index) => ["worksheet", `worksheets/${part(index)}`] as [string, string]), ["styles", "styles.xml"]]),
    "xl/styles.xml": STYLES_XML,
  };
  sheets.forEach((sheet, index) => {
    const withLogo = Boolean(logo) && index === 0;
    files[`xl/worksheets/${part(index)}`] = sheetXml(sheet, title, subtitle, total, withLogo);
    if (withLogo) files[`xl/worksheets/_rels/${part(index)}.rels`] = relations([["drawing", "../drawings/drawing1.xml"]]);
  });
  if (logo) {
    files["xl/media/logo.jpeg"] = logo;
    files["xl/drawings/_rels/drawing1.xml.rels"] = relations([["image", "../media/logo.jpeg"]]);
    const size = 762000; // 80 pixels
    files["xl/drawings/drawing1.xml"] = `${XML_HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>19050</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>9525</xdr:rowOff></xdr:from><xdr:ext cx="${size}" cy="${size}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo" descr="IPAIM University"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${size}" cy="${size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`;
  }
  return zip(files);
}

/** Le logo (intégré au code, donc aussi sans réseau), ou rien en cas d'échec : le document sort quand même. */
export async function officeLogo(): Promise<Uint8Array | null> {
  try {
    const response = await fetch(LOGO_DATA_URL);
    if (!response.ok || !response.headers.get("content-type")?.includes("jpeg")) return null;
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return null;
  }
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
