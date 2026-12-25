import { searchIn } from "@/lib/search-match";
import { Person, formatMoney } from "@/lib/types";

// Les étudiants tels que le serveur les donne : une ligne par inscription, et
// la fiche complète de chacun. Rien n'est recalculé ici.

/** Utilisée, code donné et encore bon, accès fermé exprès, ou rien encore. */
export type Access = "ACTIF" | "CODE_REMIS" | "FERME" | "AUCUN";
export type StudentMoney = { inscription: number; scolarite: number; aujourdhui: number; annee: number; echeancesEnRetard: number; enTrop?: number };

/** Une inscription : sa classe, ses pièces, sa carte et ce qu'elle doit. */
export type StudentFile = {
  inscriptionId: string;
  niveau: string;
  filiere: string;
  /** Faux : filière tapée à la main autrefois, absente de la liste de l'école. */
  filiereConnue: boolean;
  pole: { id: string; nom: string } | null;
  classe: { id: string; nom: string } | null;
  statut: string;
  dateInscription: string;
  bourse: string | null;
  piecesManquantes: string[];
  carte: boolean;
  /** Absent pour qui n'a pas à voir l'argent. */
  argent: StudentMoney | null;
};

export type StudentRow = StudentFile & {
  personneId: string;
  nom: string;
  prenom: string;
  sexe: string | null;
  matricule: string | null;
  telephone: string | null;
  tuteurTelephone: string | null;
  ville?: string | null;
  photo: boolean;
  acces: Access;
  /** Inscrit sans connexion : pas encore reçu par le serveur. */
  _offline?: boolean;
};
export type StudentsList = { annee: string | null; annees: string[]; etudiants: StudentRow[] };

export type SheetEnrollment = StudentFile & { annee: string; viaBourse: boolean; demandeBourseId: string | null; manqueMatricule: string[] };
export type SheetApplication = {
  id: string;
  statut: string;
  niveauDemande: string;
  filiereSouhaitee: string;
  filiereSecondaireSouhaitee: string | null;
  ecoleOrigine: string | null;
  dateDepot: string;
  dateEntretien: string | null;
  equipeEntretien: string | null;
  dateDecision: string | null;
  typeBourse: { id: string; nom: string; tauxReduction: string | number | null } | null;
  inscriptions: string[];
  piecesManquantes: string[];
  frais: number | null;
  /** De l'argent est déjà reçu : l'année demandée ne change plus. */
  niveauFige?: boolean;
};
export type PersonSheet = {
  personne: Person;
  acces: Access;
  inscriptions: SheetEnrollment[];
  demandes: SheetApplication[];
  prospect: { id: string; statutRelance: string; filiereSouhaitee: string | null; intention: string | null; sourceConnaissance: string | null } | null;
};

export const studentsPath = (annee?: string | null) => (annee ? `/etudiants?annee=${encodeURIComponent(annee)}` : "/etudiants");
export const sheetPath = (id: string) => `/etudiants/${encodeURIComponent(id)}`;

export const left = (row: Pick<StudentFile, "statut">) => row.statut === "ABANDONNEE";

const words = (row: StudentRow) => [`${row.prenom} ${row.nom}`, row.matricule, row.telephone, row.tuteurTelephone, row.classe?.nom, row.niveau, row.filiere];
/** Cherche comme on parle : un bout de nom, un matricule, un numéro, une classe. */
export const findStudents = (rows: StudentRow[], query: string, strict = false) => searchIn(rows, query, words, strict);

export type Remark = { text: string; tone: "bad" | "wait" | "off" | "ok" };
/** Ce qu'il faut remarquer d'un étudiant dans une liste : deux choses au plus, la plus pressante d'abord. */
export function remarksOf(row: StudentFile): Remark[] {
  if (left(row)) return [{ text: "A quitté l'école", tone: "off" }];
  const remarks: Remark[] = [];
  if (row.argent && row.argent.aujourdhui > 0) remarks.push({ text: `Doit ${formatMoney(row.argent.aujourdhui)}`, tone: "bad" });
  if (!row.classe) remarks.push({ text: "Sans classe", tone: "wait" });
  // Les pièces attendent : on ne les signale dans la liste que si rien de plus pressé n'est à faire.
  if (!remarks.length && row.piecesManquantes.length) remarks.push({ text: row.piecesManquantes.length > 1 ? `${row.piecesManquantes.length} pièces manquent` : "1 pièce manque", tone: "wait" });
  return remarks.length ? remarks.slice(0, 2) : [{ text: "Tout est en ordre", tone: "ok" }];
}

/** « 1re année », « 2e année » : le niveau demandé par un candidat à une bourse. */
export const requestedLevel = (niveau: string) => (niveau === "DEUXIEME_ANNEE" ? "2e année" : "1re année");
