import { apiFetch } from "@/lib/api";
import { GradeReport, MinutesData, Transcript, WithheldReport, attestationsPdf, deliberationMinutesPdf, diplomaTitle, diplomasPdf, documentNumber, gradeReportsPdf, tablePdf, transcriptsPdf } from "@/lib/pdf-docs";
import { PrintDocument, logPrint } from "@/lib/print-log";
import { printTask } from "@/lib/print-progress";
import { decisionMark } from "@/lib/decisions";
import type { AcademicYear } from "@/lib/school";
import type { Remark } from "@/lib/students";

// Les résultats d'une classe : un semestre (1 ou 2) ou l'année entière (0).

export type ClassLine = {
  id: string;
  nom: string;
  filiere: string;
  effectif: number;
  semestres: number[];
  /** Matières dont les notes ne sont pas encore finies, par semestre. */
  aFinir: Array<{ semestre: number; matieres: number }>;
  deliberations: Array<{ semestre: number; statut: string }>;
};
export type Board = { annee: AcademicYear | null; annees: AcademicYear[]; classes: ClassLine[] };

/** Ce qui manque avant de valider, avec de quoi aller le régler. */
export type Missing = { quoi: "MATIERES" | "ETUDIANTS" | "DEVOIR" | "NOTES" | "VALIDATION" | "SEMESTRE"; texte: string; coursId?: string; evaluationId?: string; semestre?: number };
type SubjectResult = { code: string; nom: string; moyenne: number | null };
export type UnitResult = { code: string; nom: string; credits: number; moyenne: number | null; validee: boolean; acquise?: string | null; matieres: SubjectResult[] };
export type ResultLine = {
  inscriptionId: string;
  personne: { id: string; nom: string; prenom: string; matricule?: string | null };
  moyenne: number | null;
  creditsAcquis: number;
  creditsTotal: number;
  rang: number | null;
  mention: string | null;
  decision: string;
  detail: { unites?: UnitResult[]; semestres?: Array<{ semestre: number; moyenne: number | null; creditsAcquis: number; creditsTotal: number }> };
};
export type Results = Omit<MinutesData, "classe" | "resultats"> & {
  classe: MinutesData["classe"] & { id: string; filiereId: string; anneeId: string; anneeCloturee: boolean; finDeCycle: boolean };
  semestres: number[];
  statut: string;
  /** Les résultats de l'année sont validés aussi : ils se rouvrent avec le semestre. */
  anneeValidee?: boolean;
  /** Un rattrapage a été noté depuis : ces résultats ne se rouvrent plus. */
  rattrapageNote?: boolean;
  manques: Missing[];
  resultats: ResultLine[];
  /** Le jury de la dernière validation, proposé d'avance pour la suivante. */
  dernierJury?: { president: string | null; membres: string | null } | null;
};

export const periodName = (period: number) => (period === 0 ? "Année entière" : `Semestre ${period}`);
export const rankText = (rank: number) => (rank === 1 ? "1er" : `${rank}e`);
const isValidated = (line: ClassLine, period: number) => line.deliberations.some((item) => item.semestre === period && item.statut === "CLOTUREE");

export type Step = "prets" | "a-finir" | "valides" | "vides";
export const STEP_TITLES: Record<Step, string> = { prets: "Prêts à valider", "a-finir": "Notes à finir d'abord", valides: "Résultats validés", vides: "Classes sans matière ou sans étudiant" };

/** Où en est une classe pour cette période. */
export function stepOf(line: ClassLine, period: number): { step: Step; mark: Remark } {
  if (isValidated(line, period)) return { step: "valides", mark: { text: "Validés", tone: "ok" } };
  if (!line.semestres.length || (period !== 0 && !line.semestres.includes(period))) return { step: "vides", mark: { text: "Pas de matières", tone: "off" } };
  if (!line.effectif) return { step: "vides", mark: { text: "Pas d'étudiant", tone: "off" } };
  const ready = { step: "prets" as const, mark: { text: "À valider", tone: "wait" as const } };
  if (period === 0) {
    const waiting = line.semestres.filter((semester) => !isValidated(line, semester));
    return waiting.length ? { step: "a-finir", mark: { text: waiting.length > 1 ? "Deux semestres à valider" : `Semestre ${waiting[0]} à valider`, tone: "off" } } : ready;
  }
  const left = line.aFinir.find((item) => item.semestre === period)?.matieres ?? 0;
  return left ? { step: "a-finir", mark: { text: left > 1 ? `${left} matières à finir` : "1 matière à finir", tone: "off" } } : ready;
}

/** La période utile en ce moment : le premier semestre qui n'est pas validé partout, puis l'année. */
export const usualPeriod = (classes: ClassLine[]) => [1, 2].find((semester) => classes.some((line) => line.semestres.includes(semester) && !isValidated(line, semester))) ?? (classes.some((line) => line.semestres.length) ? 0 : 1);

export { decisionMark };

// ---------- Impressions ----------

/** Une impression dit toujours qui n'a pas eu son document, et pourquoi. `papier` : celui qui sortira une fois la naissance écrite. */
export type Held = Array<{ inscriptionId: string; nom: string; prenom: string; raison: string; papier?: YearDocument }>;
const heldOf = (list: Array<{ retenu?: string; inscriptionId: string; etudiant: { nom: string; prenom: string } }>): Held =>
  list.flatMap((item) => (item.retenu ? [{ inscriptionId: item.inscriptionId, nom: item.etudiant.nom, prenom: item.etudiant.prenom, raison: item.retenu.replace(/^[^:]*: /, "") }] : []));
const fileName = (kind: string, results: Results, end: string | number) => `${kind}-${results.classe.nom.replace(/\s+/g, "-")}-${end}.pdf`.toLowerCase();

export function printReports(results: Results, one?: string): Promise<Held> {
  const { classe, semestre } = results;
  return printTask(one ? "Préparation du bulletin…" : "Préparation des bulletins de la classe…", async () => {
    const list = one
      ? [await apiFetch<GradeReport>(`/deliberations/bulletins/${one}/${semestre}`, { skipCache: true })]
      : await apiFetch<Array<GradeReport | WithheldReport>>(`/deliberations/classes/${classe.id}/semestres/${semestre}/bulletins`, { skipCache: true });
    const ready = list.filter((item): item is GradeReport => !item.retenu);
    if (ready.length) await gradeReportsPdf(ready, fileName("bulletins", results, `s${semestre}`));
    for (const report of ready)
      logPrint({ typeDocument: "BULLETIN_NOTES", mode: "PDF", dossierType: "inscription", dossierId: report.inscriptionId, libelle: `${report.etudiant.nom} ${report.etudiant.prenom} · ${report.classe.nom}`, reference: periodName(semestre) });
    return heldOf(list);
  });
}

// Les documents de fin d'année : relevé pour tous, attestation pour qui a réussi, diplôme en fin d'études.
export type YearDocument = "releve" | "attestation" | "diplome";
const YEAR_DOCUMENTS: Record<YearDocument, { type: PrintDocument; file: string; nobody: string }> = {
  releve: { type: "RELEVE_NOTES", file: "releves", nobody: "Aucun relevé à imprimer." },
  attestation: { type: "ATTESTATION_REUSSITE", file: "attestations", nobody: "Personne n'a réussi l'année sans rattrapage : il n'y a pas d'attestation à imprimer." },
  diplome: { type: "DIPLOME", file: "diplomes", nobody: "Personne ne peut encore recevoir son diplôme : il faut avoir réussi l'année et tout rattrapé." },
};

export function printYearDocuments(results: Results, kind: YearDocument, one?: string): Promise<Held> {
  const { classe } = results;
  return printTask("Préparation des documents…", async () => {
    const list = one
      ? [await apiFetch<Transcript>(`/deliberations/releves/${one}`, { skipCache: true })]
      : await apiFetch<Array<Transcript | WithheldReport>>(`/deliberations/classes/${classe.id}/releves`, { skipCache: true });
    const wanted = list.filter((item): item is Transcript => !item.retenu).filter((item) => (kind === "releve" ? true : kind === "attestation" ? item.resultat.decision === "ADMIS" : item.diplomable));
    // Une attestation ou un diplôme sans date de naissance ne vaut rien : on la demande avant d'imprimer.
    const undated = kind === "releve" ? [] : wanted.filter((item) => !item.etudiant.dateNaissance);
    const ready = wanted.filter((item) => !undated.includes(item));
    const held: Held = [...heldOf(list), ...undated.map((item) => ({ inscriptionId: item.inscriptionId, nom: item.etudiant.nom, prenom: item.etudiant.prenom, raison: "Il manque sa date de naissance.", papier: kind }))];
    const { type, file, nobody } = YEAR_DOCUMENTS[kind];
    if (!ready.length) {
      if (held.length) return held;
      throw new Error(nobody);
    }
    await (kind === "releve" ? transcriptsPdf : kind === "attestation" ? attestationsPdf : diplomasPdf)(ready, fileName(file, results, classe.annee));
    for (const item of ready)
      logPrint({ typeDocument: type, mode: "PDF", dossierType: "inscription", dossierId: item.inscriptionId, libelle: `${item.etudiant.nom} ${item.etudiant.prenom} · ${item.classe.nom}`, reference: kind === "releve" ? item.classe.annee : `${kind === "diplome" ? diplomaTitle(item) : "Attestation de réussite"} n° ${documentNumber(item)}` });
    return held;
  });
}

export const printMinutes = (results: Results) =>
  printTask("Préparation du procès-verbal…", async () => {
    await deliberationMinutesPdf(results);
    logPrint({ typeDocument: "PV_DELIBERATION", mode: "PDF", libelle: `${results.classe.nom} · ${periodName(results.semestre)} · ${results.classe.annee}` });
  });

/** Le tableau du jury : chaque étudiant, chaque unité, sa moyenne et son résultat. */
export function printResultList(results: Results, note: (value: number | null | undefined) => string) {
  const { classe, semestre } = results;
  const columns = semestre === 0 ? (results.resultats[0]?.detail.semestres ?? []).map((item) => ({ key: String(item.semestre), label: `S${item.semestre}` })) : (results.resultats[0]?.detail.unites ?? []).map((unit) => ({ key: unit.code, label: unit.code }));
  return printTask("Préparation de la liste des résultats…", () => tablePdf({
    title: "RÉSULTATS DE LA CLASSE",
    subtitle: `${classe.nom} · ${classe.filiere} · ${periodName(semestre)} · ${classe.annee}${results.statut === "CLOTUREE" ? "" : " · provisoires"}`,
    columns: [
      { label: "Rang", width: 12, align: "center" }, { label: "Étudiant", width: 50 }, ...columns.map((column) => ({ label: column.label, width: 14, align: "center" as const })),
      { label: "Moyenne", width: 18, align: "center" }, { label: "Crédits", width: 18, align: "center" }, { label: "Résultat", width: 36 },
    ],
    rows: results.resultats.map((line) => [
      line.rang ?? "", `${line.personne.nom} ${line.personne.prenom}`,
      ...columns.map(({ key }) => note(semestre === 0 ? line.detail.semestres?.find((item) => String(item.semestre) === key)?.moyenne : line.detail.unites?.find((unit) => unit.code === key)?.moyenne)),
      note(line.moyenne), `${line.creditsAcquis} / ${line.creditsTotal}`, decisionMark(line.decision).text,
    ]),
    fileName: fileName("resultats", results, semestre === 0 ? "annee" : `s${semestre}`),
  }));
}
