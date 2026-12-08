export type User = { id?: string; nom: string; prenom?: string | null; email: string; role: string; posteId?: string | null; poste?: { id: string; nom: string } | null; permissions?: string[]; photoUrl?: string | null };
export type DateOrder = "asc" | "desc";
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
export type Summary = Partial<SummaryFigures> & {
  dernieresDemandes?: Array<{ id: string; filiereSouhaitee: string; statut: string; dateDepot: string; personne?: Pick<Person, "nom" | "prenom"> }>;
  dernieresInscriptions?: Array<{ id: string; filiere: string; anneeScolaire: string; dateInscription: string; personne?: Pick<Person, "nom" | "prenom"> }>;
};
type SummaryFigures = {
  prospectsActifs: number;
  demandesEnCours: number;
  demandesTotal: number;
  effectifsTotal: number;
  inscriptionsTotal: number;
  inscriptionsParType: Array<{ typeBourseId: string | null; typeBourse: string; total: number; inscrits: number; acceptesEnAttente: number }>;
  totalEncaisse: string;
  resteBourses: string;
  resteInscriptions: string;
  resteScolarite: string;
  totalResteARecouvrer: string;
  tendance: Array<{ label: string; demandes: number; inscriptions: number }>;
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
export type EnrollmentPage = {
  data: Enrollment[];
  meta: { page: number; limit: number; total: number; totalPages: number };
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
export type LatePayment = {
  echeance: {
    id?: string;
    libelle: string;
    dateEcheance?: string;
    typeBourse?: { nom: string };
  };
  montantAttendu: string;
  montantPaye: string;
  resteAPayer: string;
  dossiers?: Array<{ demandeBourseId: string; personne?: Person; montantPaye: string; resteAPayer: string }>;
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
export type IncompleteReport = {
  total: number;
  dossiers: Array<{
    dossierType: "demande-bourse" | "inscription";
    dossierId: string;
    personne: Person;
    dossier: Application | Enrollment;
    elementsManquants: Array<{
      id: string;
      statut: string;
      elementRequis: { id: string; nom: string; obligatoire?: boolean };
    }>;
  }>;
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
export type PersonnelApplicationPage = {
  data: PersonnelApplication[];
  meta: { page: number; limit: number; total: number; totalPages: number };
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
export type ViewName = "Fiches d'accès" | "Annonces" | "Frais de scolarité" | "Vue d'ensemble" | "Demandes de bourse" | "Inscriptions" | "Fiche dossier" | "Aide de la page" | "Suppression des dossiers" | "Résumé de la journée" | "Certificats" | "Paiements" | "États de besoin" | "Validation des dépenses" | "Exécution des dépenses" | "Budget" | "Paramètres finances" | "Prospects" | "Futurs étudiants" | "Personnes" | "Recrutement" | "Référentiels" | "Synchronisation" | "Rapports" | "Corbeille" | "Suggestions" | "Impressions" | "Tableau de bord académique" | "Structure académique" | "Classes et étudiants" | "Enseignement" | "Évaluations et notes" | "Délibérations" | "Statistiques académiques" | "Personnel" | "Paie" | "Comptabilité" | "Sauvegardes" | "Audit" | "Profil" | "Paramètres" | "À propos du SGI" | "Manuel d'utilisation" | "Contrôle des cartes" | "Validation des encaissements" | "Espace" | "Site vitrine" | "Évaluation du personnel" | "Mon évaluation" | "Assistant" | "Journal des entrées et dépenses";

export type DailyActivityReport = {
  date: string;
  total: number;
  parCategorie: Record<string, number>;
  elementsParCategorie?: Record<string, number>;
  activites: Array<{
    id: string;
    date: string;
    action: string;
    detail: string;
    utilisateur: string | null;
    categorie: string;
    montant?: string;
  }>;
};

export const statusLabels: Record<string, string> = {
  EN_ATTENTE: "En attente",
  ENTRETIEN_PROGRAMME: "Entretien programmé",
  EN_DELIBERATION: "En délibération",
  ACCEPTEE: "Acceptée",
  REFUSEE: "Refusée",
  EN_COURS: "En cours",
  COMPLETE: "Complète",
  ABANDONNEE: "Abandonnée",
  A_RELANCER: "À relancer",
  RELANCE: "Relancé",
  CONVERTI: "Converti",
  ABANDONNE: "Abandonné",
  ATTENDU: "Attendu",
  FOURNI: "Fourni",
  MANQUANT: "Manquant",
  SUBSTITUE: "Substitué",
  DEPOSE: "Dossier déposé",
  ENTRETIEN_REALISE: "Entretien réalisé",
  RETENU: "Retenu",
  FRAIS_DEPOT: "Frais de dépôt",
  FRAIS_INSCRIPTION: "Frais d'inscription",
  ECHEANCE_BOURSE: "Échéance de bourse",
  MENSUALITE: "Scolarité mensuelle",
  FRAIS_ANNEXE: "Frais annexe",
  REMBOURSEMENT: "Remboursement",
  REPORT: "Report de trop-perçu",
  ANNULATION: "Annulation d'un encaissement",
  REFUSE: "Refusé",
};

export const formatDate = (date?: string) =>
  date
    ? new Intl.DateTimeFormat("fr-FR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(new Date(date))
    : "-";
export const formatMoney = (value: string | number) =>
  `${Number(value).toLocaleString("fr-FR", { minimumFractionDigits: 0 })} F`;
// Le badge d'une exception : « Exonéré », « −50 % » ou « fixé à 20 000 F ».
export const tuitionExceptionLabel = (exception: TuitionException) =>
  exception.mode === "EXONERATION" ? "Exonéré" : exception.mode === "POURCENTAGE" ? `−${exception.valeur ?? 0} %` : `fixé à ${formatMoney(exception.valeur ?? 0)}`;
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
  blocageValidation: string | null;
  receptionner: boolean;
  facturer: boolean;
  payer: boolean;
  blocagePaiement: string | null;
  annuler: boolean;
};
export type ExpenseCategory = { id: string; nom: string; livraisonRequise: boolean; actif: boolean; compteNumero?: string | null; /** Compte réellement utilisé en comptabilité (choisi, ou déduit du nom). */ compteApplique?: string; compteAppliqueLibelle?: string | null };
export type Supplier = { id: string; nom: string; telephone?: string | null; email?: string | null; adresse?: string | null; identifiantFiscal?: string | null; actif: boolean };
export type FiscalYear = { id: string; libelle: string; dateDebut: string; dateFin: string; cloture: boolean };
export type FinanceRules = { seuilDoubleValidation: string; budgetBloquant: boolean; separationPaiement: boolean };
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
  actions: ExpenseActions;
};
export type ExpensePiece = { id: string; type: string; nom: string; url: string; ajouteParNom: string; date: string };
export type ExpenseDetail = ExpenseSummary & {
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
};
export type ExpensePage = { data: ExpenseSummary[]; meta: { page: number; limit: number; total: number; totalPages: number } };
export type BudgetReport = {
  exercice: FiscalYear | null;
  exercices: FiscalYear[];
  lignes: Array<{ categorieId: string; categorie: string; actif: boolean; budget: string; reserve: string; engage: string; paye: string; disponible: string; taux: number | null }>;
  totaux: { budget: string; reserve: string; engage: string; paye: string; disponible: string; recettes: string; solde: string } | null;
};
