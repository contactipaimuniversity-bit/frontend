export type User = { id?: string; nom: string; prenom?: string | null; email: string; role: string; posteId?: string | null; poste?: { id: string; nom: string } | null; permissions?: string[]; photoUrl?: string | null };
export type JobPosition = { id: string; nom: string; permissions: string[]; _count?: { utilisateurs: number } };
export type Person = {
  id: string;
  nom: string;
  prenom: string;
  telephone?: string;
  quartier?: string;
  ville?: string | null;
  dateNaissance?: string;
  lieuNaissance?: string;
  sexe?: string | null;
  matricule?: string | null;
  photoUrl?: string | null;
  tuteurNom?: string;
  tuteurPrenom?: string;
  tuteurTelephone?: string;
  dateEnregistrement?: string;
};
export type PersonPage = {
  data: Person[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};
// Le serveur n'envoie que les cartes attribuées à l'utilisateur.
// Exception accordée sur une ligne : exonération, réduction en % ou montant fixé.
export type TuitionException = { id: string; mode: "EXONERATION" | "POURCENTAGE" | "MONTANT"; valeur: number | null; montantInitial: number; motif: string; parNom: string; le: string };
export type TuitionLine = { id: string; libelle: string; dateLimite?: string | null; ordre?: number; montant: number; paye: number; reste: number; fraisAnnexeId?: string | null; exception?: TuitionException | null };
export type TuitionPlan = {
  inscriptionId: string;
  anneeScolaire: string;
  regime: string;
  reductionIndividuelle: number | null;
  personnalise: boolean;
  bourseRetiree: boolean;
  mensualites: TuitionLine[];
  annexes: TuitionLine[];
  fraisInscription: TuitionLine[];
  tropPercu: number;
  resteMensualites: number;
  resteAnnexes: number;
  resteTotal: number;
  annexesDisponibles: Array<{ id: string; nom: string; montant: string | number }>;
};
export type TuitionScholarship = {
  id: string;
  nom: string;
  modeScolarite: string;
  tauxReduction?: string | number | null;
  reductionSurInscription: boolean;
  moyenneMinimale: string | number | null;
  verificationMoyenne: string;
  echeances: Array<{ id: string; libelle: string; ordre: number; dateEcheance?: string | null; montantAttendu?: string | number | null }>;
  _count?: { demandesBourse: number };
};
export type TuitionAnnex = { id: string; nom: string; montant: string | number; anneeScolaire: string; cible: string; niveau?: string | null; filiereId?: string | null; filiere?: { nom: string } | null; dateLimite?: string | null; actif: boolean };
export type TuitionSettings = {
  annee: string;
  annees: Array<{ libelle: string; dateDebut: string; dateFin: string; statut: string }>;
  niveaux: Array<{ code: string; libelle: string }>;
  filieres: Array<{ id: string; code: string; nom: string; pole?: { nom: string; ordre: number } | null }>;
  mois: Array<{ id: string; ordre: number; libelle: string; dateLimite: string }>;
  tarifs: Array<{ niveau: string; filiereId: string | null; montantMensuel: string | number }>;
  bourses: TuitionScholarship[];
  annexes: TuitionAnnex[];
  aConfirmer: number;
};
export type Application = {
  id: string;
  statut: string;
  filiereSouhaitee: string;
  filiereSecondaireSouhaitee?: string | null;
  niveauDemande: string;
  ecoleOrigine?: string | null;
  dateDepot: string;
  dateDecision?: string | null;
  dateEntretien?: string | null;
  equipeEntretien?: string | null;
  personne?: Person;
  typeBourse?: ScholarshipType | null;
  dossierComplet?: boolean;
  elementsManquants?: string[];
  obligationsImpayees?: Array<{ nom: string; reste: string }>;
  paiementEnAttenteSync?: boolean;
  /** Les inscriptions faites avec cette bourse. */
  inscriptions?: Array<{ id: string }>;
  elementsDossier?: Array<{ statut: string; montantAttendu: string | number | null; elementRequis: { nom: string } }>;
  _offline?: boolean;
};
export type ApplicationPage = {
  data: Application[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};
export type Enrollment = {
  id: string;
  statut: string;
  filiere: string;
  niveau: string;
  anneeScolaire: string;
  viaBourse?: boolean;
  /** Classe de l'étudiant : année, niveau et filière la suivent. */
  classeId?: string | null;
  dateInscription: string;
  personne?: Person;
  demandeBourse?: { typeBourseId?: string | null } | null;
  dossierComplet?: boolean;
  elementsManquants?: string[];
  obligationsImpayees?: Array<{ nom: string; reste: string }>;
  paiementEnAttenteSync?: boolean;
};
export type Prospect = {
  id: string;
  statutRelance: string;
  filiereSouhaitee?: string;
  intention?: string;
  sourceConnaissance?: string | null;
  personne?: Person;
  relances?: ProspectRelance[];
};
export type ProspectRelance = {
  id: string;
  commentaire: string;
  intention?: string | null;
  statutRelance: string;
  date: string;
  dateProchaineRelance?: string | null;
  utilisateurNom: string;
  _offline?: boolean;
};
export type ProspectPage = {
  data: Prospect[];
  meta: { page: number; limit: number; total: number; totalPages: number };
};
export type UnassignedPayment = {
  id: string;
  montant: string | number;
  datePaiement: string;
  typePaiement: string;
  dossierId: string;
  dossierType: "demande-bourse" | "inscription";
  personne?: Person;
};
export type PaymentTransaction = UnassignedPayment & {
  dossier: string;
  /** Renseignés pour un remboursement, un report de trop-perçu ou une annulation. */
  motif?: string | null;
  saisiParNom?: string | null;
  /** Espèces, mobile money, virement ou chèque. */
  modePaiement?: string | null;
  /** Numéro de reçu suivi ; absent tant qu'une saisie hors ligne n'est pas arrivée au serveur. */
  numeroRecu?: string | null;
  /** Remise à la chargée des finances : EN_ATTENTE, VALIDE ou NON_RECU. */
  statutRemise?: string | null;
  remiseTraiteeParNom?: string | null;
  /** Encaissement saisi par erreur, neutralisé par une ligne d'annulation. */
  annule?: boolean;
  /** Sur une ligne d'annulation : le paiement qu'elle neutralise. */
  annulePaiementId?: string | null;
  obligation?: string | null;
  echeance?: string | null;
  affecte: boolean;
  /** Paiement saisi sans connexion, pas encore reçu par le serveur. */
  _offline?: boolean;
};
export const PAYMENT_MODE_LABELS: Record<string, string> = {
  ESPECES: "Espèces",
  MOBILE_MONEY: "Mobile money",
  VIREMENT: "Virement bancaire",
  CHEQUE: "Chèque",
};
export const paymentModeLabel = (mode?: string | null) => PAYMENT_MODE_LABELS[mode ?? "ESPECES"] ?? mode ?? "Espèces";
/** Le même, au milieu d'une phrase : « Encaisser 25 000 F en espèces ». */
export const PAID_BY: Record<string, string> = { ESPECES: "en espèces", MOBILE_MONEY: "par mobile money", VIREMENT: "par virement", CHEQUE: "par chèque" };
export type RequiredElement = {
  id: string;
  nom?: string;
  categorie?: string;
  contexte?: string;
  niveauApplicable?: string;
  obligatoire?: boolean;
  statut: string;
  montantAttendu?: string | number | null;
  paiements?: Array<{ montant: string | number }>;
  elementRequis: {
    id: string;
    nom: string;
    obligatoire?: boolean;
    elementSubstitutId?: string | null;
  };
};
export type CatalogElement = {
  id: string;
  nom: string;
  categorie: string;
  contexte: string;
  niveauApplicable: string;
  obligatoire: boolean;
  montantAttendu?: string | number | null;
  elementSubstitutId?: string | null;
  elementSubstitut?: { id: string; nom: string } | null;
  _count?: { elementsDossier: number };
};
export type ScholarshipType = {
  id: string;
  nom: string;
  fraisInscription: string | number;
  tauxReduction?: string | number | null;
  echeances?: Echeance[];
  echeancesAttendues?: number | null;
  echeancesConfigurees?: number;
};
export type Echeance = {
  id: string;
  libelle: string;
  ordre: number;
  dateEcheance?: string | null;
  montantAttendu?: string | number | null;
};
export type PersonnelApplication = {
  id: string;
  nom: string;
  prenom: string;
  dateNaissance?: string | null;
  diplome: string;
  fonction: string;
  quartier?: string | null;
  statut: string;
  dateEntretien?: string | null;
  equipeEntretien?: string | null;
  remarques?: string | null;
  dateDepot: string;
  elementsDossier: Array<{ id: string; nom: string; statut: string }>;
};
export type ApplicationFinance = {
  demandeId: string;
  obligations: Array<{
    id: string;
    nom: string;
    categorie: string;
    statut: string;
    montantAttendu: string;
    montantPaye: string;
    resteAPayer: string;
  }>;
  montantPayeNonAffecte: string;
  totalAttendu: string;
  totalPaye: string;
};
export type ViewName = "Fiches d'accès" | "Annonces" | "Frais de scolarité" | "Vue d'ensemble" | "Demandes de bourse" | "Étudiants" | "Inscriptions" | "Fiche dossier" | "Résumé de la journée" | "Certificats" | "Paiements" | "États de besoin" | "Validation des dépenses" | "Exécution des dépenses" | "Budget" | "Paramètres finances" | "Prospects" | "Futurs étudiants" | "Personnes" | "Recrutement" | "Référentiels" | "Synchronisation" | "Rapports" | "Corbeille" | "Suggestions" | "Impressions" | "Tableau de bord académique" | "Structure académique" | "Classes et étudiants" | "Enseignement" | "Évaluations et notes" | "Délibérations" | "Statistiques académiques" | "Personnel" | "Paie" | "Comptabilité" | "Sauvegardes" | "Audit" | "Profil" | "Paramètres" | "À propos du SGI" | "Manuel d'utilisation" | "Contrôle des cartes" | "Validation des encaissements" | "Site vitrine" | "Formations des étudiants" | "Évaluation du personnel" | "Mon évaluation" | "Assistant" | "Journal des entrées et dépenses";

export const statusLabels: Record<string, string> = {
  EN_ATTENTE: "En attente",
  ENTRETIEN_PROGRAMME: "Entretien prévu",
  EN_DELIBERATION: "Réponse à donner",
  ACCEPTEE: "Acceptée",
  REFUSEE: "Refusée",
  EN_COURS: "En cours",
  COMPLETE: "Terminée",
  ABANDONNEE: "A quitté l'école",
  A_RELANCER: "À rappeler",
  RELANCE: "On attend sa réponse",
  CONVERTI: "Veut s'inscrire",
  ABANDONNE: "Ne veut plus venir",
  ATTENDU: "Attendue",
  FOURNI: "Reçue",
  MANQUANT: "Manquante",
  SUBSTITUE: "Remplacée",
  DEPOSE: "Dossier reçu",
  ENTRETIEN_REALISE: "Entretien fait",
  RETENU: "Retenue",
  FRAIS_DEPOT: "Frais de dépôt",
  FRAIS_INSCRIPTION: "Frais d'inscription",
  ECHEANCE_BOURSE: "Scolarité",
  MENSUALITE: "Scolarité",
  FRAIS_ANNEXE: "Autre frais",
  REMBOURSEMENT: "Argent rendu",
  REPORT: "Argent gardé pour un autre frais",
  ANNULATION: "Paiement annulé",
  REFUSE: "Refusée",
};

/** « 1er oct. 2026 », « 25 déc. 2026 ». */
export const formatDate = (date?: string) =>
  date
    ? new Intl.DateTimeFormat("fr-FR", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
        .format(new Date(date))
        .replace(/^1 /, "1er ")
    : "-";
/** Les milliers bien séparés : l'espace du format français est trop fin pour lire un montant d'un coup d'œil. */
export const spacedNumber = (value: string | number, options?: Intl.NumberFormatOptions) =>
  Number(value).toLocaleString("fr-FR", options).replace(/\u202f/g, "\u00a0");
export const formatMoney = (value: string | number) => `${spacedNumber(value)} F`;
// L'arrangement en quelques mots : « gratuit », « 50 % en moins » ou « prix fixé à 20 000 F ».
export const tuitionExceptionLabel = (exception: TuitionException) =>
  exception.mode === "EXONERATION" ? "gratuit" : exception.mode === "POURCENTAGE" ? `${exception.valeur ?? 0} % en moins` : `prix fixé à ${formatMoney(exception.valeur ?? 0)}`;
export const fullName = (person?: Pick<Person, "nom" | "prenom">) =>
  person ? `${person.prenom} ${person.nom}` : "Personne inconnue";
// Les polices standard des PDF ne connaissent pas les espaces insécables du format fr-FR :
// sans ce remplacement, les montants s'impriment avec des caractères parasites.
export const pdfSafe = (text: string) => text.replace(/[\u202f\u00a0]/g, " ");

// ---------- Dépenses ----------
export type ExpenseActions = {
  modifier: boolean;
  soumettre: boolean;
  reprendre: boolean;
  valider: boolean;
  /** Valider sort aussi l'argent : la fenêtre demande quand et comment c'est payé. */
  validerPaie: boolean;
  blocageValidation: string | null;
  receptionner: boolean;
  facturer: boolean;
  payer: boolean;
  blocagePaiement: string | null;
  annuler: boolean;
};
export type ExpenseCategory = { id: string; nom: string; livraisonRequise: boolean; actif: boolean; compteNumero?: string | null; /** Compte réellement utilisé en comptabilité (choisi, ou déduit du nom). */ compteApplique?: string; compteAppliqueLibelle?: string | null };
export type Supplier = { id: string; nom: string; telephone?: string | null; email?: string | null; adresse?: string | null; identifiantFiscal?: string | null; actif: boolean };
export type FiscalYear = { id: string; libelle: string; dateDebut: string; dateFin: string; cloture: boolean; /** Dépenses qui attendent encore un accord ou un paiement. */ depensesEnCours?: number };
export type FinanceRules = { seuilDoubleValidation: string; budgetBloquant: boolean; /** Les noms de ceux qui tiennent les finances (ils valident et ils paient), de ceux qui donnent un accord et de ceux qui paient. */ qui: { finances: string[]; accord: string[]; deuxiemeAccord: string[]; paiement: string[] } };
export type ExpenseSummary = {
  id: string;
  numero: string;
  objet: string;
  justification: string;
  statut: string;
  montant: string;
  montantFacture?: string | null;
  niveauxRequis: number;
  horsBudget: boolean;
  initiateurId: string;
  initiateurNom: string;
  dateCreation: string;
  dateSoumission?: string | null;
  numeroBonCommande?: string | null;
  dateBonCommande?: string | null;
  categorieId: string;
  categorie: ExpenseCategory;
  fournisseurId?: string | null;
  fournisseur?: Supplier | null;
  totalPaye: string;
  resteAPayer: string;
  /** Les jours où l'argent est sorti ; absents d'une ancienne copie gardée sur l'appareil. */
  decaissements?: Array<{ montant: string; datePaiement: string }>;
  actions: ExpenseActions;
};
export type ExpensePiece = { id: string; type: string; nom: string; url: string; ajouteParNom: string; date: string };
export type ExpenseDetail = Omit<ExpenseSummary, "decaissements"> & {
  exercice?: FiscalYear | null;
  validation1ParNom?: string | null;
  dateValidation1?: string | null;
  validation2ParNom?: string | null;
  dateValidation2?: string | null;
  motifRejet?: string | null;
  motifAnnulation?: string | null;
  numeroBonLivraison?: string | null;
  dateReception?: string | null;
  receptionParNom?: string | null;
  receptionConforme?: boolean | null;
  receptionCommentaire?: string | null;
  numeroFacture?: string | null;
  dateFacture?: string | null;
  factureParNom?: string | null;
  lignes: Array<{ id: string; designation: string; quantite: string; prixUnitaire: string }>;
  pieces: ExpensePiece[];
  decaissements: Array<{ id: string; numero: string; montant: string; mode: string; reference?: string | null; datePaiement: string; payeParNom: string }>;
  historique: Array<{ id: string; action: string; statut: string; utilisateurNom: string; commentaire?: string | null; date: string }>;
  budget: { budget: string; disponibleAvant: string } | null;
  /** Ce qui empêche encore d'envoyer la demande (pour son auteur seulement). */
  manques: Array<{ quoi: "FOURNISSEUR" | "CATEGORIE" | "DEVIS" | "LETTRE" | "ANNEE" | "BUDGET"; texte: string }>;
  /** L'étape suivante, et les personnes qui peuvent la faire. */
  etape: "ACCORD" | "LIVRAISON" | "FACTURE" | "PAIEMENT" | null;
  attend: string[];
};
export type BudgetReport = {
  /** Une demande qui dépasse le budget ne peut pas être envoyée. */
  bloquant: boolean;
  /** Les personnes qui peuvent changer les montants. */
  gestionnaires: string[];
  exercice: FiscalYear | null;
  exercices: FiscalYear[];
  lignes: Array<{ categorieId: string; categorie: string; actif: boolean; budget: string; reserve: string; engage: string; paye: string; disponible: string; taux: number | null }>;
  totaux: { budget: string; reserve: string; engage: string; paye: string; disponible: string; recettes: string; solde: string } | null;
};
