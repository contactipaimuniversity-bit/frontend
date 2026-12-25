// Lit la première feuille d'un fichier Excel (.xlsx), ou un tableau en texte
// (CSV, lignes copiées), sans bibliothèque. Rend une liste de lignes : la
// place d'une ligne dans la liste est celle qu'elle a dans la feuille.

const OLD_FORMAT = "Ce fichier est dans un ancien format. Dans Excel, choisissez « Enregistrer sous », puis « Classeur Excel (.xlsx) ».";
const UNREADABLE = "Ce fichier n'a pas pu être lu. Choisissez le fichier Excel que vous avez rempli.";

/** Un tableau en texte : cases séparées par un point-virgule, une tabulation ou une virgule. */
export function rowsOfText(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const first = lines.find((line) => line.trim()) ?? "";
  const separator = [";", "\t", ","].reduce((best, candidate) => (first.split(candidate).length > first.split(best).length ? candidate : best));
  return lines.map((line) => {
    const cells: string[] = [];
    let current = "";
    let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const sign = line[index];
      if (sign === '"' && quoted && line[index + 1] === '"') { current += sign; index += 1; }
      else if (sign === '"') quoted = !quoted;
      else if (sign === separator && !quoted) { cells.push(current); current = ""; }
      else current += sign;
    }
    return [...cells, current].map((cell) => cell.trim());
  });
}

const named = (node: Document | Element, name: string) => [...node.getElementsByTagNameNS("*", name)];
// Un texte peut être coupé en morceaux (gras, couleurs) ; les aides de lecture (rPh) n'en font pas partie.
const wordsOf = (node: Element) => named(node, "t").filter((part) => part.parentElement?.localName !== "rPh").map((part) => part.textContent ?? "").join("");
/** « C12 » : la troisième colonne. */
const columnOf = (reference: string) => [...reference.replace(/\d+$/, "")].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** Un fichier .xlsx est une archive zip : ouvre une de ses pages. */
function opener(bytes: Uint8Array<ArrayBuffer>) {
  const view = new DataView(bytes.buffer);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error(UNREADABLE);
  const pages = new Map<string, { packed: boolean; start: number; size: number }>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    const [name, extra, comment] = [28, 30, 32].map((offset) => view.getUint16(at + offset, true));
    const local = view.getUint32(at + 42, true);
    pages.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), {
      packed: view.getUint16(at + 10, true) !== 0,
      size: view.getUint32(at + 20, true),
      start: local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true),
    });
    at += 46 + name + extra + comment;
  }
  return async (name: string) => {
    const page = pages.get(name);
    if (!page) return null;
    const stream = new Blob([bytes.subarray(page.start, page.start + page.size)]).stream();
    const text = await new Response(page.packed ? stream.pipeThrough(new DecompressionStream("deflate-raw")) : stream).text();
    return new DOMParser().parseFromString(text, "application/xml");
  };
}

async function rowsOfWorkbook(bytes: Uint8Array<ArrayBuffer>) {
  const open = opener(bytes);
  const [book, links, words] = await Promise.all(["xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/sharedStrings.xml"].map(open));
  const first = book && named(book, "sheet")[0]?.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const target = links && named(links, "Relationship").find((link) => link.getAttribute("Id") === first)?.getAttribute("Target");
  const sheet = target && (await open(target.startsWith("/") ? target.slice(1) : `xl/${target}`));
  if (!sheet) throw new Error(UNREADABLE);
  const shared = words ? named(words, "si").map(wordsOf) : [];
  const rows: string[][] = [];
  for (const row of named(sheet, "row")) {
    const cells: string[] = [];
    for (const cell of named(row, "c")) {
      const type = cell.getAttribute("t");
      const value = named(cell, "v")[0]?.textContent ?? "";
      const reference = cell.getAttribute("r");
      cells[reference ? columnOf(reference) : cells.length] = (type === "s" ? shared[Number(value)] ?? "" : type === "inlineStr" ? wordsOf(cell) : value).trim();
    }
    rows[Number(row.getAttribute("r") ?? rows.length + 1) - 1] = Array.from(cells, (cell) => cell ?? "");
  }
  return Array.from(rows, (row) => row ?? []);
}

/** Les lignes d'un fichier choisi par la personne. */
export async function readSheet(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...signs: number[]) => signs.every((sign, index) => bytes[index] === sign);
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new Error(OLD_FORMAT);
  if (starts(0x50, 0x4b)) return rowsOfWorkbook(bytes).catch(() => { throw new Error(UNREADABLE); });
  if (starts(0xff, 0xfe)) return rowsOfText(new TextDecoder("utf-16le").decode(bytes));
  // Une photo ou un PDF choisi par erreur contient des signes qu'aucun tableau n'a.
  if (starts(0x25, 0x50, 0x44, 0x46) || bytes.subarray(0, 4096).some((byte) => byte < 9)) throw new Error(UNREADABLE);
  // Excel enregistre parfois ses tableaux en texte avec les anciens accents.
  try {
    return rowsOfText(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return rowsOfText(new TextDecoder("windows-1252").decode(bytes));
  }
}
