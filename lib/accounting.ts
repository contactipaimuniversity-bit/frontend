import { RecordLink } from "@/lib/records";
import { Period, localDay } from "@/lib/periods";
import { budgetYearName } from "@/lib/expenses";
import { FiscalYear } from "@/lib/types";

// La comptabilité telle que le serveur la donne, et les mots pour la dire.

export type Account = { id: string; numero: string; libelle: string; classe: number; actif: boolean };
export type EntryLine = { id: string; libelle?: string | null; debit: string; credit: string; compte: Account };
export type Entry = {
  id: string;
  numero: string;
  journal: string;
  date: string;
  libelle: string;
  reference?: string | null;
  sourceType: string;
  statut: "BROUILLON" | "VALIDEE";
  extourneParId?: string | null;
  creeParNom: string;
  lignes: EntryLine[];
  /** La fiche où l'opération a été faite, quand elle s'est écrite seule. */
  origine?: RecordLink | null;
};
/** Les anciennes écritures disent encore « Extourne » : on dit ce que c'est. */
export const entryName = (libelle: string) => libelle.replace(/^Extourne (de )?/, "Annulation de ");
export type EntryPage = { data: Entry[]; meta: { page: number; total: number; totalPages: number } };
export type BalanceLine = { compteId: string; numero: string; libelle: string; classe: number; debit: number; credit: number; soldeDebiteur: number; soldeCrediteur: number };
export type Balance = { lignes: BalanceLine[]; totaux: { debit: number; credit: number; soldeDebiteur: number; soldeCrediteur: number } };
export type Ledger = { compte: Account; report: number; solde: number; lignes: Array<{ id: string; date: string; numero: string; libelle: string; reference?: string | null; debit: number; credit: number; solde: number }> };
export type AccountAmount = { numero: string; libelle: string; montant: number };
export type Statements = {
  resultat: { charges: AccountAmount[]; produits: AccountAmount[]; totalCharges: number; totalProduits: number; resultat: number };
  bilan: { actif: AccountAmount[]; passif: AccountAmount[]; totalActif: number; totalPassif: number; resultat: number };
  tresorerie: { caisse: number; banque: number; mobileMoney: number; dettesFournisseurs: number; dettesPersonnel: number; dettesSociales: number };
};

/** Où l'argent a bougé. */
export const PLACES: Record<string, string> = { CA: "Caisse", BQ: "Banque", MM: "Mobile money", AC: "Achats à payer", PA: "Paie", OD: "Autres" };
/** D'où vient une écriture, et ce qu'il faut corriger quand elle est fausse. */
export const ORIGINS: Record<string, { from: string; fix: string }> = {
  PAIEMENT: { from: "le paiement d'un étudiant", fix: "annulez ce paiement dans sa fiche" },
  FACTURE_DEPENSE: { from: "la facture d'une dépense", fix: "corrigez cette dépense" },
  DECAISSEMENT: { from: "le paiement d'une dépense", fix: "corrigez cette dépense" },
  PAIE: { from: "la paie du mois", fix: "rouvrez cette paie" },
  PAIE_PAIEMENT: { from: "le versement des salaires", fix: "rouvrez cette paie" },
  EXTOURNE: { from: "l'annulation d'une autre écriture", fix: "" },
};

/** Les comptes, rangés par ce qu'ils disent plutôt que par leur numéro. */
export const ACCOUNT_GROUPS: Array<{ classe: number; nom: string }> = [
  { classe: 5, nom: "Argent disponible" },
  { classe: 7, nom: "Recettes" },
  { classe: 6, nom: "Dépenses" },
  { classe: 4, nom: "Ce qu'on doit et ce qu'on nous doit" },
  { classe: 2, nom: "Biens de l'école" },
  { classe: 3, nom: "Stocks" },
  { classe: 1, nom: "Capital et emprunts" },
  { classe: 8, nom: "Autres comptes" },
];

/** Les mots de tous les jours, pour retrouver un compte dont le nom officiel parle autrement. */
const EVERYDAY: Array<[start: string, words: string]> = [
  ["16", "prêt dette banque"], ["23", "construction maison"], ["244", "ordinateur table chaise meuble"], ["245", "voiture moto véhicule"],
  ["401", "achat à payer facture"], ["411", "parents scolarité à recevoir"], ["421", "avance sur salaire employé"], ["422", "salaire paie employé professeur"],
  ["431", "cotisation"], ["447", "taxe"], ["521", "chèque virement compte bancaire"], ["552", "Airtel MTN téléphone"], ["571", "espèces liquide argent billets"],
  ["604", "marchandise craie papier"], ["6047", "papier stylo cahier encre"], ["605", "courant internet facture"], ["6056", "outils"], ["618", "voyage taxi carburant déplacement"],
  ["622", "loyer"], ["624", "travaux panne réparation"], ["627", "affiche radio communication"], ["628", "téléphone internet crédit forfait"], ["632", "prestataire avocat consultant"],
  ["641", "impôt patente"], ["661", "salaire paie prime employé professeur vacataire"], ["664", "CNSS cotisation"], ["7061", "bourse dossier"], ["7063", "mois mensualité étudiant écolage"], ["707", "polo badge tenue sortie autres frais"],
];
/** Ce qu'on peut taper pour trouver un compte : son nom, son numéro, ou un mot de tous les jours. */
export const accountTexts = ({ numero, libelle }: { numero: string; libelle: string }) => {
  const [closest] = EVERYDAY.filter(([start]) => numero.startsWith(start)).sort((a, b) => b[0].length - a[0].length);
  return [libelle, numero, closest?.[1]];
};

/**
 * Ce qui reste sur un compte, dit simplement : l'argent, les achats et les recettes
 * s'écrivent en positif ; une banque à découvert se voit au signe moins. Les
 * comptes des fournisseurs et du personnel disent plutôt qui doit.
 */
export const plainBalance = (classe: number, solde: number) => (classe === 4 ? Math.abs(solde) : [1, 7].includes(classe) ? -solde || 0 : solde);
export const owes = (classe: number, solde: number) => (classe !== 4 || !solde ? undefined : solde > 0 ? "à recevoir" : "à payer");

/** Où ranger une écriture : le compte d'argent touché le dit tout seul. */
export const placeOf = (numbers: string[]) =>
  ([["57", "CA"], ["52", "BQ"], ["55", "MM"], ["401", "AC"]] as const).find(([start]) => numbers.some((number) => number.startsWith(start)))?.[1] ?? "OD";

export const entryTotal = (entry: Entry) => entry.lignes.reduce((total, line) => total + Number(line.debit), 0);

/** Les années de budget de l'école, pour choisir « Année 2026 » même quand elle commence en octobre. */
export const yearPeriods = (years: FiscalYear[] | null): Period[] =>
  (years ?? []).map((year) => {
    const [debut, fin] = [localDay(year.dateDebut), localDay(year.dateFin)];
    return { debut, fin, label: `Année ${budgetYearName(debut, fin)}` };
  });

/** Du premier au dernier instant de la période, à l'heure de l'école. */
export const rangeQuery = ({ debut, fin }: Pick<Period, "debut" | "fin">) =>
  `du=${encodeURIComponent(new Date(`${debut}T00:00:00`).toISOString())}&au=${encodeURIComponent(new Date(`${fin}T23:59:59.999`).toISOString())}`;
