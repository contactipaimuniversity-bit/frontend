import type { SheetEnrollment, StudentMoney } from "@/lib/students";
import { ApplicationFinance, TuitionPlan, formatDate, formatMoney } from "@/lib/types";
import { de } from "@/lib/words";

// Tout ce qu'une personne peut payer aujourd'hui, réuni en une seule liste :
// frais d'inscription, mois de scolarité, autres frais et frais de dépôt.

export type Due = {
  key: string;
  label: string;
  /** Ce qu'il faut savoir en une ligne : « Octobre et novembre en retard ». */
  detail: string;
  /** Le plus qu'on puisse recevoir ici. */
  reste: number;
  retard: boolean;
  /** La part à payer maintenant, quand « reste » compte aussi les mois à venir. */
  maintenant?: { label: string; montant: number };
  /** Montants proposés ; le premier est pris d'office. */
  montants: Array<{ label: string; montant: number }>;
  dossierId: string;
  dossierType: "inscription" | "demande-bourse";
  /** Le dossier et l'objet, écrits sur le reçu. */
  dossier: string;
  obligation: string;
  typePaiement: string;
  /** Ce qui part au serveur, en plus du montant et du moyen de paiement. */
  cible: Record<string, string>;
};

const round = (value: number) => Math.round(value * 100) / 100;
const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(", ")} et ${names.length - 2} autres` : names.length > 1 ? `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}` : names[0]);

/** Rien à préciser quand tout ce qui reste est à payer maintenant. */
const partOf = (reste: number, part: { label: string; montant: number }) => (part.montant < reste ? part : undefined);

/** Ce que doit une inscription, le plus pressant d'abord. */
export function duesOfPlan(plan: TuitionPlan, filiere: string, now = new Date()): Due[] {
  const base = { dossierId: plan.inscriptionId, dossierType: "inscription" as const, dossier: `Inscription · ${filiere}` };
  const late = (date?: string | null) => Boolean(date && new Date(date) < now);
  const before = (date?: string | null) => (date ? (late(date) ? `En retard depuis le ${formatDate(date)}` : `À payer avant le ${formatDate(date)}`) : "");
  const dues: Due[] = (plan.fraisInscription ?? []).filter((line) => line.reste > 0).map((line) => ({
    ...base,
    key: line.id,
    label: line.libelle,
    detail: line.paye > 0 ? `${formatMoney(line.paye)} déjà payés` : "Pour avoir son matricule et sa carte",
    reste: line.reste,
    retard: false,
    montants: [{ label: "Tout", montant: line.reste }],
    obligation: line.libelle,
    typePaiement: "FRAIS_INSCRIPTION",
    cible: { inscriptionId: plan.inscriptionId, elementDossierId: line.id },
  }));
  const months = plan.mensualites.filter((line) => line.reste > 0);
  if (months.length) {
    const overdue = months.filter((line) => late(line.dateLimite));
    const [next] = months;
    const owed = round(overdue.reduce((total, line) => total + line.reste, 0));
    dues.push({
      ...base,
      key: "scolarite",
      label: "Scolarité",
      detail: overdue.length ? `${list(overdue.map((line) => line.libelle))} en retard` : `Prochain mois : ${next.libelle}${next.dateLimite ? `, avant le ${formatDate(next.dateLimite)}` : ""}`,
      reste: plan.resteMensualites,
      retard: overdue.length > 0,
      maintenant: partOf(plan.resteMensualites, overdue.length ? { label: "Dû", montant: owed } : { label: next.libelle, montant: next.reste }),
      montants: [
        { label: next.paye > 0 ? `Fin ${de(next.libelle)}` : next.libelle, montant: next.reste },
        ...(overdue.length > 1 ? [{ label: "Tous les mois en retard", montant: owed }] : []),
        ...(months.length > 1 && plan.resteMensualites !== owed ? [{ label: "Toute l'année", montant: plan.resteMensualites }] : []),
      ],
      obligation: "Scolarité mensuelle",
      typePaiement: "MENSUALITE",
      cible: { inscriptionId: plan.inscriptionId },
    });
  }
  for (const line of plan.annexes.filter((item) => item.reste > 0))
    dues.push({
      ...base,
      key: line.id,
      label: line.libelle,
      detail: before(line.dateLimite) || (line.paye > 0 ? `${formatMoney(line.paye)} déjà payés` : ""),
      reste: line.reste,
      retard: late(line.dateLimite),
      montants: [{ label: "Tout", montant: line.reste }],
      obligation: line.libelle,
      typePaiement: "FRAIS_ANNEXE",
      cible: { inscriptionId: plan.inscriptionId, ligneScolariteId: line.id },
    });
  return dues;
}

/** Une ligne de l'addition : ce qui est à payer aujourd'hui, et pourquoi. */
export type OwedLine = { key: string; label: string; detail: string; montant: number };

/**
 * Ce qui s'additionne dans « Doit … » : les frais d'inscription, puis chaque mois
 * et chaque frais en retard. Sans le détail, ou s'il ne fait pas le même total
 * (un paiement pas encore envoyé), on ne montre que les grandes parts.
 */
export function owedToday(money: StudentMoney, plan: TuitionPlan | null, now = new Date()): OwedLine[] {
  if (plan) {
    const line = (item: TuitionPlan["mensualites"][number], why: string): OwedLine => ({ key: item.id, label: item.libelle, detail: [why, item.paye > 0 ? `${formatMoney(item.paye)} déjà payés sur ${formatMoney(item.montant)}` : ""].filter(Boolean).join(", "), montant: item.reste });
    const lines = [
      ...plan.fraisInscription.filter((item) => item.reste > 0).map((item) => line(item, "")),
      ...[...plan.mensualites, ...plan.annexes].filter((item) => item.reste > 0 && item.dateLimite && new Date(item.dateLimite) < now).map((item) => line(item, `En retard depuis le ${formatDate(item.dateLimite!)}`)),
    ];
    if (lines.length && round(lines.reduce((total, item) => total + item.montant, 0)) === round(money.aujourdhui)) return lines;
  }
  return [
    { key: "inscription", label: "Inscription", detail: "", montant: money.inscription },
    { key: "scolarite", label: "Scolarité et autres frais", detail: "En retard", montant: money.scolarite },
  ].filter((item) => item.montant > 0);
}

/** « Novembre 2026 et POLO » */
export const owedNames = (lines: OwedLine[]) => list(lines.map((item) => item.label));

/** Sans connexion, le détail des mois manque : on encaisse d'après ce que la liste dit qu'il reste. */
export function duesWithoutPlan(file: SheetEnrollment, finance: ApplicationFinance | null): Due[] {
  const base = { dossierId: file.inscriptionId, dossierType: "inscription" as const, dossier: `Inscription · ${file.filiere}` };
  const fees = (finance?.obligations ?? []).filter((item) => item.categorie === "FRAIS" && Number(item.resteAPayer) > 0).map((item): Due => ({
    ...base,
    key: item.id,
    label: item.nom,
    detail: Number(item.montantPaye) > 0 ? `${formatMoney(item.montantPaye)} déjà payés` : "Pour avoir son matricule et sa carte",
    reste: Number(item.resteAPayer),
    retard: false,
    montants: [{ label: "Tout", montant: Number(item.resteAPayer) }],
    obligation: item.nom,
    typePaiement: "FRAIS_INSCRIPTION",
    cible: { inscriptionId: file.inscriptionId, elementDossierId: item.id },
  }));
  const year = file.argent ? round(file.argent.annee - file.argent.inscription) : 0;
  if (year <= 0) return fees;
  const late = file.argent?.scolarite ?? 0;
  return [...fees, {
    ...base,
    key: "scolarite",
    label: "Scolarité",
    detail: late > 0 ? `${formatMoney(late)} en retard` : "Rien en retard",
    reste: year,
    retard: late > 0,
    maintenant: late > 0 ? partOf(year, { label: "Dû", montant: late }) : undefined,
    montants: [...(late > 0 ? [{ label: "Tout ce qui est en retard", montant: late }] : []), ...(late !== year ? [{ label: "Toute l'année", montant: year }] : [])],
    obligation: "Scolarité mensuelle",
    typePaiement: "MENSUALITE",
    cible: { inscriptionId: file.inscriptionId },
  }];
}

/** Ce que doit une demande de bourse : ses frais de dépôt. */
export function duesOfApplication(application: { id: string; filiereSouhaitee: string }, finance: ApplicationFinance): Due[] {
  // Un trop-perçu sur un frais compte pour les autres : on n'encaisse jamais plus que le total dû.
  const total = Math.max(0, round(Number(finance.totalAttendu) - Number(finance.totalPaye)));
  return finance.obligations.flatMap((item) => {
    const reste = Math.min(Number(item.resteAPayer), total);
    if (reste <= 0) return [];
    return [{
      key: item.id,
      label: item.nom,
      detail: Number(item.montantPaye) > 0 ? `${formatMoney(item.montantPaye)} déjà payés` : "Pour sa demande de bourse",
      reste,
      retard: false,
      montants: [{ label: "Tout", montant: reste }],
      dossierId: application.id,
      dossierType: "demande-bourse" as const,
      dossier: `Demande de bourse · ${application.filiereSouhaitee}`,
      obligation: item.nom,
      typePaiement: "FRAIS_DEPOT",
      cible: { demandeBourseId: application.id, elementDossierId: item.id },
    }];
  });
}
