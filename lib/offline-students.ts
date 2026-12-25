import type { OfflineOperation } from "./offline";
import type { PersonSheet, SheetApplication, SheetEnrollment, StudentFile, StudentMoney, StudentRow, StudentsList } from "./students";
import type { Application, Enrollment, Person, Prospect } from "./types";

// Sans connexion, la liste des étudiants et la fiche d'une personne se refont sur
// l'appareil : listes déjà téléchargées, plus ce qui attend encore d'être envoyé.

type Body = Record<string, unknown>;
const bodyOf = (operation: OfflineOperation): Body => (operation.body && typeof operation.body === "object" ? (operation.body as Body) : {});
const word = (value: unknown) => (typeof value === "string" && value ? value : null);
const minus = (value: number, paid: number) => Math.max(0, Math.round((value - paid) * 100) / 100);

/** L'argent reçu sans connexion compte déjà : on ne le réclame pas deux fois. */
function moneyLeft(file: Pick<StudentFile, "inscriptionId" | "argent">, operations: OfflineOperation[]): StudentMoney | null {
  const money = file.argent;
  const waiting = operations.filter((operation) => operation.path === "/paiements" && operation.method === "POST").map(bodyOf).filter((payment) => payment.inscriptionId === file.inscriptionId);
  if (!money || !waiting.length) return money;
  const received = (registration: boolean) => waiting.filter((payment) => (payment.typePaiement === "FRAIS_INSCRIPTION") === registration).reduce((sum, payment) => sum + Number(payment.montant ?? 0), 0);
  const inscription = minus(money.inscription, received(true));
  const scolarite = minus(money.scolarite, received(false));
  return { inscription, scolarite, aujourdhui: inscription + scolarite, annee: minus(money.annee, received(true) + received(false)), echeancesEnRetard: scolarite > 0 ? money.echeancesEnRetard : 0, enTrop: money.enTrop };
}

const newFile = (operation: OfflineOperation): StudentFile => {
  const body = bodyOf(operation);
  return { inscriptionId: operation.temporaryId, niveau: word(body.niveau) ?? "", filiere: word(body.filiere) ?? "", filiereConnue: true, pole: null, classe: null, statut: "EN_COURS", dateInscription: new Date(operation.createdAt).toISOString(), bourse: null, piecesManquantes: [], carte: false, argent: null };
};

/** La liste des étudiants, avec ceux inscrits sur cet appareil et pas encore envoyés. */
export function mergeStudents(list: StudentsList, operations: OfflineOperation[], people: Map<string, Body>): StudentsList {
  const waiting = operations
    .filter((operation) => operation.path === "/inscriptions" && operation.method === "POST" && (!list.annee || bodyOf(operation).anneeScolaire === list.annee))
    .map((operation): StudentRow => {
      const body = bodyOf(operation);
      const created = body.nouvellePersonne as Body | undefined;
      const known = created ?? people.get(String(body.personneId ?? "")) ?? {};
      return {
        ...newFile(operation),
        personneId: word(body.personneId) ?? operation.temporaryRelatedId ?? `${operation.temporaryId}:person`,
        nom: word(known.nom) ?? "",
        prenom: word(known.prenom) ?? "",
        sexe: word(known.sexe),
        matricule: word(known.matricule),
        telephone: word(known.telephone),
        tuteurTelephone: word(known.tuteurTelephone),
        ville: word(known.ville),
        photo: false,
        acces: "AUCUN",
        _offline: true,
      };
    });
  return { ...list, etudiants: [...waiting.reverse(), ...list.etudiants.map((row) => ({ ...row, argent: moneyLeft(row, operations) }))] };
}

type Lists = { people: Person[]; enrollments: Enrollment[]; applications: Application[]; prospects: Prospect[]; students: StudentRow[] };

/** La fiche d'une personne, ouverte par elle ou par l'un de ses dossiers. */
export function composeSheet(id: string, { people, enrollments, applications, prospects, students }: Lists): PersonSheet | undefined {
  const files = [...enrollments, ...applications, ...prospects];
  const person = people.find((item) => item.id === id) ?? files.find((item) => item.id === id || item.personne?.id === id)?.personne;
  if (!person) return undefined;
  const mine = <T extends { personne?: Person }>(rows: T[]) => rows.filter((row) => row.personne?.id === person.id);
  const rows = students.filter((row) => row.personneId === person.id);
  const prospect = mine(prospects)[0];
  return {
    personne: person,
    acces: rows[0]?.acces ?? "AUCUN",
    inscriptions: mine(enrollments).map((item): SheetEnrollment => {
      const known = rows.find((row) => row.inscriptionId === item.id);
      const file: StudentFile = known ?? { inscriptionId: item.id, niveau: item.niveau, filiere: item.filiere, filiereConnue: true, pole: null, classe: null, statut: item.statut, dateInscription: item.dateInscription, bourse: null, piecesManquantes: item.elementsManquants ?? [], carte: false, argent: null };
      return { ...file, annee: item.anneeScolaire, viaBourse: Boolean(item.viaBourse), demandeBourseId: null, manqueMatricule: [] };
    }),
    demandes: mine(applications).map((item): SheetApplication => ({
      id: item.id,
      statut: item.statut,
      niveauDemande: item.niveauDemande,
      filiereSouhaitee: item.filiereSouhaitee,
      filiereSecondaireSouhaitee: item.filiereSecondaireSouhaitee ?? null,
      ecoleOrigine: item.ecoleOrigine ?? null,
      dateDepot: item.dateDepot,
      dateEntretien: item.dateEntretien ?? null,
      equipeEntretien: item.equipeEntretien ?? null,
      dateDecision: item.dateDecision ?? null,
      typeBourse: item.typeBourse ? { id: item.typeBourse.id, nom: item.typeBourse.nom, tauxReduction: item.typeBourse.tauxReduction ?? null } : null,
      inscriptions: (item.inscriptions ?? []).map((file) => file.id),
      piecesManquantes: item.elementsManquants ?? [],
      frais: (item.obligationsImpayees ?? []).reduce((sum, fee) => sum + Number(fee.reste), 0),
    })),
    prospect: prospect ? { id: prospect.id, statutRelance: prospect.statutRelance, filiereSouhaitee: prospect.filiereSouhaitee ?? null, intention: prospect.intention ?? null, sourceConnaissance: prospect.sourceConnaissance ?? null } : null,
  };
}
