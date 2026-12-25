import { PAYMENT_MODE_LABELS, formatMoney, statusLabels } from "@/lib/types";
import { momentText } from "@/lib/words";

// Ce qui a été écrit, changé ou supprimé, avec les mots des écrans. Les numéros
// internes du système ne disent rien à personne : ils ne se montrent pas.
export type AuditChange = { champ: string; avant: unknown; apres: unknown };

const FIELD_LABELS: Record<string, string> = {
  absents: "Absents", adresse: "Adresse", anneeScolaire: "Année scolaire", annee: "Année", approuve: "Accepté", autres: "Banque et mobile money", bareme: "Noté sur", caisse: "Caisse", capacite: "Places",
  categorie: "Catégorie", coefficient: "Coefficient", commentaire: "Commentaire", contenu: "Ce qui a été fait", credits: "Crédits", date: "Date", dateDebut: "Début", dateDecision: "Date de la décision",
  dateDepot: "Date de la demande", dateEmbauche: "Date d'embauche", dateEntretien: "Date de l'entretien", dateFacture: "Date de la facture", dateFin: "Fin", dateInscription: "Date d'inscription", dateNaissance: "Date de naissance",
  datePaiement: "Date du paiement", dateProchaineRelance: "À rappeler le", dateReception: "Date de livraison", dateSortie: "Date de départ", diplome: "Diplôme", dureeMinutes: "Durée (minutes)", ecoleOrigine: "École d'origine", email: "Adresse e-mail",
  equipeEntretien: "Équipe de l'entretien", filiere: "Filière", filiereSecondaireSouhaitee: "Deuxième filière", filiereSouhaitee: "Filière demandée", fonction: "Métier", heureArrivee: "Heure d'arrivée", heureDebut: "Heure de début",
  heureDepart: "Heure de départ", heureFin: "Heure de fin", intention: "Intention", joursCongeAnnuel: "Jours de congé par an", joursOuvresMois: "Jours de travail par mois", justifiee: "Excusée", justification: "Pourquoi", libelle: "Nom",
  lieuNaissance: "Lieu de naissance", livraisonRequise: "Il faut une livraison", mode: "Payé en", modePaiement: "Payé en", mois: "Mois", montant: "Montant", montantAttendu: "Montant à payer", montantFacture: "Montant de la facture", motif: "Raison",
  moyenneValidation: "Moyenne pour réussir", niveau: "Niveau", niveauDemande: "Niveau demandé", nom: "Nom", noteEliminatoire: "Note éliminatoire", numeroBonLivraison: "Bon de livraison", numeroCnss: "Numéro CNSS", numeroFacture: "Numéro de facture",
  objet: "Objet", observations: "Remarques", permissions: "Droits", poidsControleContinu: "Part des devoirs (%)", prenom: "Prénom", president: "Président du jury", quartier: "Quartier", reference: "Référence", remarques: "Remarques",
  role: "Compte", salaireBase: "Salaire de base", semestre: "Semestre", service: "Service", seuilAbsences: "Absences avant alerte", sexe: "Sexe", sourceConnaissance: "A connu l'école par", statut: "État", statutRelance: "Suivi", tauxHoraire: "Prix de l'heure",
  tauxReduction: "Réduction (%)", telephone: "Téléphone", titre: "Titre", toleranceRetard: "Retard permis (minutes)", tuteurNom: "Nom du parent", tuteurPrenom: "Prénom du parent", tuteurTelephone: "Téléphone du parent", type: "Sorte",
  typePaiement: "Pour", valeur: "Valeur", viaBourse: "Avec une bourse", ville: "Ville", volumeHoraire: "Heures de cours", message: "Message", texte: "Texte", fournisseur: "Fournisseur", nouvellePersonne: "Personne", personne: "Personne",
  actif: "En service", aLaUne: "À la une", blocageImpayes: "Bulletin retenu si l'étudiant doit de l'argent", anonymatObligatoire: "Examens sans nom", boutonLibelle: "Texte du bouton", boutonLien: "Adresse du bouton",
  budgetBloquant: "Refuser ce qui dépasse le budget", categories: "Pour qui", classe: "Classe", cloture: "Année terminée", compensationAnnuelle: "Les deux semestres se compensent",
  compensationSemestre: "Les matières se compensent", compteNumero: "Compte", conforme: "Livraison conforme", contacte: "Déjà appelé", contexte: "Demandé à", coordonneesPaiement: "Compte ou numéro du fournisseur",
  creditsPassage: "Crédits pour passer", cycle: "Diplôme préparé", dateEcheance: "À payer avant le", dateEffet: "À partir du", dateLimite: "À payer avant le", datePublication: "Publié le", decision: "Décision",
  description: "Description", dureeJours: "Durée (jours)", echeances: "Mois à payer", ecole: "École", elements: "Pièces", epinglee: "Gardée en haut", expireLe: "Jusqu'au", finSemestre1: "Fin du premier semestre",
  fraisInscription: "Frais d'inscription", groupe: "Groupe", identifiantFiscal: "Numéro fiscal", importance: "Importance", jour: "Jour", journal: "Où", jours: "Jours", lien: "Adresse", lienLibelle: "Texte du lien",
  lignes: "Lignes", matricule: "Matricule", membres: "Membres du jury", modeScolarite: "Scolarité", moyenneMinimale: "Moyenne à garder", niveauApplicable: "Pour quel niveau", niveauFinal: "Dernière année du diplôme",
  nombre: "Nombre", notes: "Notes", numero: "Numéro", obligatoire: "Obligatoire", observation: "Remarque", ordre: "Rang", payer: "À payer", periode: "Période", periodicitePaie: "Payé", plafond: "Jusqu'à", presents: "Présents",
  publieeLe: "Publiée le", question: "Question", rang: "Rang", reponse: "Réponse", reductionSurInscription: "Réduction sur l'inscription", resume: "Résumé", retards: "En retard", separationPaiement: "Qui accepte ne paie pas",
  serie: "Série", session: "Session", seuilDoubleValidation: "Deuxième accord à partir de", site: "Site", source: "D'où", superieur: "Responsable", surtitre: "Petit titre", surveillant: "Surveillant",
  tarifMinutes: "Pour combien de minutes", tarifMontant: "Prix", tarifs: "Prix", taux: "Taux (%)", troncCommun: "Tronc commun", unites: "Unités", verificationMoyenne: "Moyenne vérifiée", contrat: "Contrat",
  objectifs: "Objectifs", competences: "Compétences", poste: "Fiche de poste",
};
const VALUE_LABELS: Record<string, string> = {
  ...PAYMENT_MODE_LABELS,
  FRAIS_DEPOT: "Frais de dépôt", FRAIS_INSCRIPTION: "Frais d'inscription", ECHEANCE_BOURSE: "Scolarité", MENSUALITE: "Scolarité", FRAIS_ANNEXE: "Autre frais", REMBOURSEMENT: "Argent rendu", REPORT: "Argent gardé pour un autre frais", ANNULATION: "Paiement annulé",
  PREMIERE_ANNEE: "1re année", DEUXIEME_ANNEE: "2e année", DEUXIEME_ANNEE_PLUS: "2e année et plus", F: "Femme", M: "Homme", admin: "Administrateur", employe: "Collègue",
  COURS: "Cours", DEVOIR: "Devoir", EXAMEN: "Examen", RATTRAPAGE: "Rattrapage", TP: "Travaux pratiques", TD: "Travaux dirigés", ACTIF: "Actif", SORTI: "Parti", FOURNI: "Reçue", MANQUANT: "Manquante", ATTENDU: "Attendue", SUBSTITUE: "Remplacée",
};
const MONEY = /^(montant|salaire|taux[A-Z]|tarifMontant|seuilDouble|plafond|prix|caisse$|autres$|frais[A-Z])/;
// Clés techniques : identifiants, horodatages internes, mots de passe.
const HIDDEN = /(Id|Ids)$|^(id|code|jeton|modifieLe|creeLe|createdAt|updatedAt|motDePasse|password|ancienMotDePasse|nouveauMotDePasse|horsCreneau|coursLies|terminer|permissions|statuses|preparation)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const fieldLabel = (key: string) =>
  FIELD_LABELS[key] ?? key.replace(/([a-z])([A-Z])/g, (_, before: string, after: string) => `${before} ${after.toLowerCase()}`).replace(/^./, (letter) => letter.toUpperCase());

export const auditDateTime = (value: string) => momentText(value, { day: "numeric", month: "long", year: "numeric" });

const empty = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length);

/** Une valeur en clair, ou rien quand elle ne parle qu'au système. */
export function displayValue(value: unknown, key = ""): string | null {
  if (HIDDEN.test(key)) return null;
  if (empty(value)) return "rien";
  if (typeof value === "boolean") return value ? "oui" : "non";
  if (Array.isArray(value)) {
    if (value.some((item) => item && typeof item === "object")) return value.length > 1 ? `${value.length} lignes` : "1 ligne";
    const words = value.flatMap((item) => displayValue(item) ?? []);
    return words.length ? words.join(", ") : null;
  }
  if (typeof value === "object") return null;
  const text = String(value);
  if (UUID.test(text)) return null;
  if (MONEY.test(key) && Number.isFinite(Number(text))) return formatMoney(text);
  if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.0+)?Z$/.test(text) || /^\d{4}-\d{2}-\d{2}$/.test(text)) return new Date(`${text.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return auditDateTime(text);
  return statusLabels[text] ?? VALUE_LABELS[text] ?? text;
}

/** Les valeurs d'un objet, l'une sous l'autre, sans celles qui sont vides ou techniques. */
export function flattenValues(value: unknown): Array<[string, string]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const lines = Object.entries(value as Record<string, unknown>).flatMap(([key, item]): Array<[string, string]> => {
    if (HIDDEN.test(key) || empty(item)) return [];
    if (typeof item === "object" && !Array.isArray(item)) return flattenValues(item);
    const text = displayValue(item, key);
    return text === null ? [] : [[fieldLabel(key), text]];
  });
  return [...new Map(lines.map((line) => [line.join("|"), line])).values()];
}

/** Les changements qui se lisent : « Niveau : L1, maintenant L2 ». */
export function readableChanges(changes: AuditChange[]): Array<{ label: string; before: string; after: string }> {
  return changes.flatMap(({ champ, avant, apres }) => {
    const [before, after] = [displayValue(avant, champ), displayValue(apres, champ)];
    return before === null || after === null || before === after ? [] : [{ label: fieldLabel(champ), before, after }];
  });
}

export function ChangesTable({ changes }: { changes: AuditChange[] }) {
  const lines = readableChanges(changes);
  if (!lines.length) return null;
  return (
    <section className="sheet-part">
      <h2>Ce qui a changé</h2>
      <div className="table-wrap">
        <table className="plain-table">
          <thead><tr><th>Quoi</th><th>Avant</th><th>Maintenant</th></tr></thead>
          <tbody>{lines.map((line) => <tr key={line.label}><td>{line.label}</td><td>{line.before}</td><td><strong>{line.after}</strong></td></tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

export function ValuesList({ title, values }: { title: string; values: unknown }) {
  const rows = flattenValues(values);
  if (!rows.length) return null;
  return (
    <section className="sheet-part">
      <h2>{title}</h2>
      <dl className="facts">{rows.map(([label, value]) => <div key={`${label}|${value}`}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
  );
}
