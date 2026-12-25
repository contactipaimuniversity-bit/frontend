"use client";

import { FormEvent, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "@/components/feedback";
import { FormActions, Modal, send, useAction } from "@/components/ui-kit";
import { officeLogo, saveOffice, xlsxFile } from "@/lib/office-docs";
import { readSheet, rowsOfText } from "@/lib/read-sheet";
import { AcademicYear, CopyResult, CurriculumTarget, Level, Program, Unit, codeFor } from "@/lib/school";

// Deux façons de ne pas ressaisir les matières : les copier vers d'autres
// filières, ou les lire dans une feuille Excel. Rien de ce qui existe n'est remplacé.

export const copyMessage = (result: CopyResult) =>
  result.matieres || result.unites
    ? `${result.matieres} ${result.matieres > 1 ? "matières ajoutées" : "matière ajoutée"}.`
    : "Rien à ajouter : ces matières y sont déjà.";

const flip = <T,>(set: Set<T>, value: T) => {
  const next = new Set(set);
  if (!next.delete(value)) next.add(value);
  return next;
};

export function CopyCurriculum({ source, units, years, programs, levels, onClose, onDone }: { source: CurriculumTarget; units: Unit[]; years: AcademicYear[]; programs: Program[]; levels: Level[]; onClose: () => void; onDone: () => void }) {
  const [unitCodes, setUnitCodes] = useState(() => new Set(units.map((unit) => unit.code)));
  const [yearId, setYearId] = useState(source.yearId);
  const [levelCodes, setLevelCodes] = useState(() => new Set([source.level]));
  const [programIds, setProgramIds] = useState(() => new Set<string>());
  const action = useAction();
  const open = years.filter((year) => year.statut !== "CLOTUREE");
  const shown = programs.filter((program) => program.actif);
  // On ne copie pas les matières sur elles-mêmes.
  const targets = [...programIds].flatMap((filiereId) => [...levelCodes].map((niveau) => ({ filiereId, niveau }))).filter((target) => !(yearId === source.yearId && target.filiereId === source.programId && target.niveau === source.level));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const result = await send<CopyResult>("/academique/maquette/copier", "POST", { source: { anneeId: source.yearId || undefined, filiereId: source.programId, niveau: source.level }, anneeCibleId: yearId || undefined, cibles: targets, unites: [...unitCodes] }, true);
      toast(copyMessage(result));
      onDone();
      onClose();
    });
  };
  return (
    <Modal title="Copier ces matières ailleurs" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="field">
          <span className="field-label">Vers quelles filières ?</span>
          <div className="check-list two">{shown.map((program) => <label key={program.id} className="check-line"><input type="checkbox" checked={programIds.has(program.id)} onChange={() => setProgramIds(flip(programIds, program.id))} /><span>{program.nom}</span></label>)}</div>
        </div>
        <div className="field">
          <span className="field-label">Pour quels niveaux ?</span>
          <div className="pill-choices">{levels.map((level) => <button key={level.id} type="button" aria-pressed={levelCodes.has(level.code)} onClick={() => setLevelCodes(flip(levelCodes, level.code))}>{level.code}</button>)}</div>
        </div>
        {open.length > 1 && <label>Pour quelle année ?<select value={yearId} onChange={(event) => setYearId(event.target.value)}>{open.map((year) => <option key={year.id} value={year.id}>{year.libelle}</option>)}</select></label>}
        <details className="sheet-more">
          <summary>Copier seulement une partie ({unitCodes.size} unité{unitCodes.size > 1 ? "s" : ""} sur {units.length})</summary>
          <div className="check-list">{units.map((unit) => <label key={unit.id} className="check-line"><input type="checkbox" checked={unitCodes.has(unit.code)} onChange={() => setUnitCodes(flip(unitCodes, unit.code))} /><span>{unit.nom}<small>Semestre {unit.semestre}, {unit.matieres.length} matière{unit.matieres.length > 1 ? "s" : ""}</small></span></label>)}</div>
        </details>
        <p className="quiet-note">Les matières déjà présentes dans ces filières ne changent pas.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!targets.length || !unitCodes.size} label="Copier" onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- La feuille Excel à remplir ----------

type Line = { numero: number; semestre: string; nomUnite: string; credits: string; nomMatiere: string; coefficient: string; volumeHoraire: string; codeUnite: string; codeMatiere: string };
const SHEET = [
  { label: "Semestre", center: true, width: 14 }, { label: "Unité", width: 36 }, { label: "Crédits", center: true, width: 13 },
  { label: "Matière", bold: true, width: 40 }, { label: "Coefficient", center: true, width: 15 }, { label: "Heures de cours", center: true, width: 19 },
];
const EXAMPLE = [
  [1, "Mathématiques générales", 6, "Analyse", 2, 45],
  [1, "Mathématiques générales", 6, "Algèbre", 2, 45],
  [1, "Communication", 4, "Techniques d'expression", 1, 30],
  [2, "Informatique", 6, "Algorithmique", 3, 60],
];
const PLACEHOLDER = [SHEET.map((column) => column.label), ...EXAMPLE].map((row) => row.join(";")).join("\n");

// Chaque colonne se reconnaît à son titre ; les codes des anciennes feuilles sont acceptés, jamais demandés.
const TITLES: Array<[keyof Line, RegExp]> = [
  ["codeUnite", /code.*unit/], ["codeMatiere", /code.*mati/], ["semestre", /semestre/], ["nomUnite", /unit/],
  ["credits", /credit/], ["nomMatiere", /mati/], ["coefficient", /coef/], ["volumeHoraire", /heure|horaire/],
];
const ORDER: Array<keyof Line> = ["semestre", "nomUnite", "credits", "nomMatiere", "coefficient", "volumeHoraire"];
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// Le même nom, aux accents, aux majuscules et au pluriel près. « Analyse I » et « Analyse II » restent deux matières.
const nameKey = (name: string) => plain(name).split(/[^a-z0-9]+/).map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word)).filter(Boolean).join(" ");
const sameSubject = (first: string, second: string) => nameKey(first) === nameKey(second);

/** Les matières d'une feuille. Une unité écrite une seule fois vaut pour les lignes du dessous. */
function linesOf(rows: string[][], known: Unit[]): Line[] {
  const head = rows.findIndex((row) => row.some((cell) => /semestre/.test(plain(cell))) && row.some((cell) => /mati/.test(plain(cell))));
  const fields = head < 0 ? ORDER : rows[head].map((cell) => TITLES.find(([, words]) => words.test(plain(cell)))?.[0]);
  const units = known.map((unit) => ({ semestre: String(unit.semestre), nom: unit.nom, code: unit.code, subjects: unit.matieres.map(({ nom, code }) => ({ nom, code })) }));
  const lines: Line[] = [];
  rows.slice(head + 1).forEach((row, index) => {
    const read = Object.fromEntries(fields.flatMap((field, column) => (field ? [[field, row[column] ?? ""]] : []))) as Partial<Line>;
    if (!read.nomMatiere && !read.nomUnite) return;
    const above = lines.at(-1);
    const semestre = read.semestre?.match(/\d+/)?.[0] ?? above?.semestre ?? "";
    const nomUnite = read.nomUnite || above?.nomUnite || "";
    let unit = units.find((item) => item.semestre === semestre && (read.codeUnite ? item.code === read.codeUnite.toUpperCase() : sameSubject(item.nom, nomUnite)));
    if (!unit) units.push(unit = { semestre, nom: nomUnite, code: read.codeUnite?.toUpperCase() || codeFor(nomUnite, units.map((item) => item.code)), subjects: [] });
    const nomMatiere = read.nomMatiere ?? "";
    let subject = unit.subjects.find((item) => (read.codeMatiere ? item.code === read.codeMatiere.toUpperCase() : sameSubject(item.nom, nomMatiere)));
    if (!subject && nomMatiere) unit.subjects.push(subject = { nom: nomMatiere, code: read.codeMatiere?.toUpperCase() || codeFor(nomMatiere, unit.subjects.map((item) => item.code)) });
    lines.push({
      numero: head + 2 + index, semestre, nomUnite: unit.nom || nomUnite, codeUnite: unit.code,
      credits: read.credits || (above?.codeUnite === unit.code ? above.credits : String(known.find((item) => item.code === unit.code)?.credits ?? "")),
      nomMatiere, codeMatiere: subject?.code ?? "", coefficient: read.coefficient ?? "", volumeHoraire: read.volumeHoraire ?? "",
    });
  });
  return lines;
}

/** Ce qui a été lu, unité par unité, à regarder avant d'enregistrer. */
function Preview({ lines }: { lines: Line[] }) {
  const units = [...new Set(lines.map((line) => line.codeUnite))].map((code) => lines.filter((line) => line.codeUnite === code));
  return (
    <div className="field">
      <span className="field-label">Ce qui a été lu</span>
      <ul className="plain-list">
        {units.map((unit) => <li key={unit[0].codeUnite}><strong>{unit[0].nomUnite}</strong>, semestre {unit[0].semestre || "?"}, {unit[0].credits || "?"} crédits : {unit.map((line) => line.nomMatiere).filter(Boolean).join(", ") || "aucune matière"}</li>)}
      </ul>
    </div>
  );
}

export function ImportCurriculum({ target, label, units, onClose, onDone }: { target: CurriculumTarget; label: string; /** Celles qui y sont déjà. */ units: Unit[]; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = useState<string[][]>([]);
  const [chosen, setChosen] = useState(false);
  const action = useAction();
  const lines = linesOf(rows, units);
  const template = () => action.run(async () => {
    const blank = Array.from({ length: 40 }, () => SHEET.map(() => ""));
    const file = xlsxFile({ title: "Matières à ajouter", subtitle: [label, "une matière par ligne, comme sur la feuille « Exemple »"].filter(Boolean).join(" · "), sheets: [{ name: "À remplir", columns: SHEET, rows: blank }, { name: "Exemple", columns: SHEET, rows: EXAMPLE }], logo: await officeLogo() });
    saveOffice(file, "matieres-a-ajouter", "xlsx");
    toast("La feuille est dans vos « Téléchargements ».");
  });
  const choose = (file?: File) => {
    if (!file) return;
    setRows([]);
    setChosen(false);
    void action.run(async () => { setRows(await readSheet(file)); setChosen(true); });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const result = await send<CopyResult>("/academique/maquette/importer", "POST", { anneeAcademiqueId: target.yearId || undefined, filiereId: target.programId, niveau: target.level, lignes: lines }, true);
      toast(copyMessage(result));
      onDone();
      onClose();
    });
  };
  const count = lines.filter((line) => line.nomMatiere).length;
  return (
    <Modal title="Ajouter les matières depuis Excel" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {label && <p className="quiet-note">Pour {label}.</p>}
        <ol className="help-steps">
          <li><button type="button" className="link-button" onClick={() => void template()}><Download size={17} aria-hidden="true" /> Télécharger la feuille à remplir</button></li>
          <li>Écrivez une matière par ligne, puis enregistrez.</li>
          <li>Choisissez ici la feuille remplie.</li>
        </ol>
        <label>Votre fichier Excel<input type="file" accept=".xlsx,.xls,.csv,.txt" onChange={(event) => choose(event.target.files?.[0])} /></label>
        <details className="sheet-more">
          <summary>Ou coller des lignes copiées dans Excel</summary>
          <label>Les lignes<textarea rows={6} spellCheck={false} placeholder={PLACEHOLDER} onChange={(event) => { setChosen(false); setRows(rowsOfText(event.target.value)); }} /></label>
        </details>
        {lines.length > 0 ? <Preview lines={lines} /> : chosen && <p className="notice warn">Aucune matière dans cette feuille. Écrivez-en une par ligne, enregistrez, puis choisissez-la de nouveau.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!lines.length} label={count ? `Ajouter ${count} matière${count > 1 ? "s" : ""}` : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
