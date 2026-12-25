import { Payslip, monthLabel, payslipsPdf } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { printTask } from "@/lib/print-progress";
import type { Rubric } from "@/lib/staff";
import { fullName } from "@/lib/types";

// La paie d'un mois, dite simplement : on la prépare, une autre personne
// l'accepte, puis l'argent est versé.

type Who = { id: string; nom: string; prenom: string };
export type PayMonth = { id: string; annee: number; mois: number; statut: "OUVERTE" | "VALIDEE" | "PAYEE"; prepareParNom: string; valideParNom?: string | null; _count: { bulletins: number }; bulletins: Array<{ brut: string; net: string; chargesPatronales: string }> };
export type Slip = Payslip & { id: string; employeId: string; heuresVacation: string; tauxHoraire: string; joursAbsence: string; ajustements: Record<string, number> };
export type Payroll = {
  id: string;
  annee: number;
  mois: number;
  statut: PayMonth["statut"];
  prepareParId: string;
  prepareParNom: string;
  valideParNom?: string | null;
  dateValidation?: string | null;
  payeParNom?: string | null;
  datePaiement?: string | null;
  modePaiement?: string | null;
  bulletins: Slip[];
  totaux: { brut: number; retenues: number; net: number; chargesPatronales: number; coutTotal: number };
  /** Ce qui empêche quelqu'un d'être bien payé. */
  aVerifier: Array<{ type: "NET_NEGATIF" | "SANS_CONTRAT"; bulletinId: string | null; employe: Who }>;
  /** Ceux qui peuvent accepter cette paie : jamais celui qui l'a préparée. */
  validateurs: string[];
  /** Heures de cours gardées pour plus tard, parce que leur jour de paye n'est pas encore venu. */
  echeances: Array<{ employe: Who & { matricule: string }; periodicitePaie: string; heures: number; montant: number; depuis: string; avancee: boolean }>;
};
export type RubricRow = Rubric & { employes: Array<{ employeId: string; valeur: string; employe: Who & { matricule: string; categorie: string; statut: string } }> };

/** « novembre 2026 », au milieu d'une phrase. */
export const monthName = (annee: number, mois: number) => monthLabel(annee, mois).toLowerCase();
/** « de novembre », « d'octobre ». */
export const ofMonth = (annee: number, mois: number) => { const name = monthName(annee, mois); return /^[aeiouyéè]/.test(name) ? `d'${name}` : `de ${name}`; };

/** Une prime ou une retenue qui compte pour cette personne : par son travail, ou parce qu'elle a son propre montant. */
export const appliesTo = (rubric: RubricRow, person: { id: string; categorie: string }) => rubric.actif && (rubric.categories.includes(person.categorie) || rubric.employes.some((own) => own.employeId === person.id));

/** Imprimer un ou plusieurs bulletins ; le nom du fichier dit de qui et de quand. */
export const printSlips = (slips: Slip[], period: { annee: number; mois: number; datePaiement?: string | null }) =>
  printTask(slips.length > 1 ? "Préparation des bulletins de paie…" : "Préparation du bulletin de paie…", async () => {
    await payslipsPdf(slips, period, slips.length === 1 ? `bulletin-${slips[0].numero}.pdf` : `bulletins-paie-${period.annee}-${String(period.mois).padStart(2, "0")}.pdf`);
    for (const slip of slips) logPrint({ typeDocument: "BULLETIN_PAIE", mode: "PDF", libelle: `${fullName(slip.employe)} · ${monthLabel(period.annee, period.mois)}`, reference: slip.numero });
  });
