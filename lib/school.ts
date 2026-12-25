import { localDay } from "@/lib/periods";

// Les mots de l'organisation des études, partagés par les écrans.

export type Level = { id: string; code: string; libelle: string; cycle: string; rang: number; diplome?: string | null; actif: boolean; /** Classes ouvertes à ce niveau cette année. */ classes?: number };
export type AcademicYear = { id: string; libelle: string; dateDebut: string; dateFin: string; finSemestre1?: string | null; statut: string; /** Classes dont les résultats de l'année restent à valider. */ resultatsAttendus?: number; _count?: { classes: number } };
export type Program = { id: string; code: string; nom: string; actif: boolean; poleId?: string | null; pole?: { id: string; nom: string } | null; niveauFinal?: string | null; troncCommun?: boolean };
export type Pole = { id: string; nom: string; description?: string | null; ordre: number; actif: boolean; filieres: Program[] };
export type Room = { id: string; nom: string; capacite?: number | null; actif: boolean };
export type Subject = { id: string; code: string; nom: string; coefficient: string; volumeHoraire: number; actif: boolean; /** Des cours ou des notes y sont déjà : elle ne se retire plus. */ commencee?: boolean };
export type Unit = { id: string; semestre: number; code: string; nom: string; credits: number; matieres: Subject[] };
/** Les matières d'une filière et d'un niveau, pour une année. */
export type Curriculum = { annee: AcademicYear | null; unites: Unit[]; credits: Array<{ semestre: number; total: number }> };
export type CurriculumTarget = { yearId: string; programId: string; level: string };
export type CopyResult = { maquettes: number; unites: number; matieres: number; dejaPresentes: number };

/** L'année proposée d'abord, la même sur tous les écrans : celle d'aujourd'hui, sinon celle qui est en cours, sinon la plus récente. */
export const currentYear = (years: AcademicYear[]) => {
  const day = localDay();
  return years.find((year) => year.statut !== "CLOTUREE" && year.dateDebut.slice(0, 10) <= day && day <= year.dateFin.slice(0, 10))
    ?? years.find((year) => year.statut === "EN_COURS") ?? years.find((year) => year.statut !== "CLOTUREE") ?? years[0] ?? null;
};

/** Un code court tiré du nom, jamais demandé : « Comptabilité générale » donne « COMGEN ». */
export function codeFor(name: string, used: string[]) {
  const words = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter((word) => word.length > 2 || /\d/.test(word));
  const base = (words.length > 1 ? words.slice(0, 3).map((word) => word.slice(0, 3)).join("") : (words[0] ?? "MAT").slice(0, 6)).slice(0, 12);
  if (!used.includes(base)) return base;
  let rank = 2;
  while (used.includes(`${base}${rank}`)) rank += 1;
  return `${base}${rank}`;
}
