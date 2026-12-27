import type { LucideIcon } from "lucide-react";
import { hasAccess, opens } from "@/lib/access";
import { keepsFinances, seesAllExpenses } from "@/lib/expenses";
import { PROBLEMS, teacherOnly } from "@/lib/guide";
import { NAV_SECTIONS, canOpenView, pathForTab } from "@/lib/navigation";
import { helpsOf, pageHelp } from "@/lib/page-help";
import { HelpedView } from "@/lib/routes";
import { matchLevel, normalizeSearch, rankAnswers } from "@/lib/search-match";
import { PERSONAL_SETTINGS, SETTING_GROUPS, pathForSetting } from "@/lib/settings";
import { TASKS, Task } from "@/lib/tasks";
import { User } from "@/lib/types";

// « Comment faire ? » : quoi toucher, dans l'ordre, et le bouton pour y aller.
// Les tâches, le guide, les réglages et l'aide des écrans répondent déjà à
// beaucoup ; il ne manque que ce qui se fait à l'intérieur d'une fiche.
// L'assistant, l'aide, le guide et la recherche du haut lisent tous cette liste.

export type HowTo = {
  key: string;
  /** Un geste se demande avec « Comment… ? » ; un problème et un écran portent leur nom tel quel. */
  kind: "geste" | "probleme" | "ecran";
  title: string;
  words: string;
  steps: string[];
  button?: string;
  path?: string;
  /** Le bouton mène au point de départ : la suite se fait ensuite, et reste écrite en haut de l'écran. */
  follow?: boolean;
  /** Le chapitre du guide où il est rangé. */
  section?: string;
  /** Une tâche de tous les jours : son bouton ouvre directement le bon endroit. */
  icon?: LucideIcon;
  /** Pour un écran : ce qu'on y trouve. */
  hint?: string;
  when: (user: User | null) => boolean;
};

type Gesture = Pick<HowTo, "title" | "words" | "steps" | "when"> & { button: string; path: string; direct?: boolean };

const edits = (...areas: Parameters<typeof hasAccess>[1][]) => opens("edit", ...areas);
const sees = (...areas: Parameters<typeof hasAccess>[1][]) => opens("view", ...areas);
const admin = (user: User | null) => user?.role === "admin";
const both = (...tests: Array<(user: User | null) => boolean>) => (user: User | null) => tests.every((test) => test(user));

const STUDENT = { button: "Choisir l'étudiant", path: "/academique/etudiants" };
const CLASS = { button: "Choisir la classe", path: "/academique/classes" };
const CANDIDATE = { button: "Choisir le candidat", path: "/demandes" };
const RESULTS = { button: "Choisir la classe", path: "/academique/deliberations" };
const STAFF = { button: "Choisir la personne", path: "/personnel?vue=dossiers" };
const SHEET = "Ouvrez sa fiche, puis « Autres actions ».";

const GESTURES: Record<string, Gesture[]> = {
  etudiants: [
    { title: "Changer un étudiant de classe", words: "déplacer mettre autre groupe élève erreur trompé", steps: ["Ouvrez sa fiche, puis « Classe et notes ».", "Touchez « Changer de classe »."], ...STUDENT, when: edits("academics") },
    { title: "Changer un étudiant de filière ou de niveau", words: "trompé erreur corriger parcours études élève L1 L2 L3", steps: [SHEET, "Touchez « Changer de filière ou de niveau » : sa classe suit toute seule."], ...STUDENT, when: edits("enrollments") },
    { title: "Corriger les informations d'un étudiant", words: "modifier changer nom prénom téléphone numéro naissance parent tuteur adresse email fiche faute erreur élève", steps: [SHEET, "Touchez « Corriger ses informations »."], ...STUDENT, when: edits("people") },
    { title: "Mettre ou changer la photo d'un étudiant", words: "ajouter prendre portrait image caméra élève", steps: ["Ouvrez sa fiche et touchez sa photo, en haut.", "Prenez-la avec la caméra, ou choisissez une image."], ...STUDENT, when: edits("people", "scholarships", "enrollments") },
    { title: "Remplacer une carte perdue", words: "carte étudiant perdu volée cassée refaire nouvelle badge élève", steps: [SHEET, "Touchez « Remplacer une carte perdue » : l'ancienne ne marchera plus."], ...STUDENT, when: edits("enrollments", "academics") },
    { title: "Noter une pièce apportée par un étudiant", words: "dossier document papier acte naissance relevé manque manquante cocher compléter pièces fournir déposer", steps: ["Ouvrez sa fiche, puis « Pièces ».", "Cochez ce qui est apporté : c'est enregistré aussitôt."], button: "Voir à qui il manque une pièce", path: "/academique/etudiants?manque=pieces", when: edits("enrollments") },
    { title: "Voir les notes d'un étudiant", words: "moyenne résultat relevé bulletin absences élève regarder", steps: ["Ouvrez sa fiche, puis « Classe et notes » : ses notes, ses absences et ses résultats y sont."], ...STUDENT, when: sees("academics", "deliberations") },
    { title: "Noter qu'un étudiant a quitté l'école", words: "abandon abandonner départ parti partir arrêté arrêter sortir quitter retour revenu élève", steps: [SHEET, "Touchez « Départ de l'école » : son nom sort des listes, mais rien n'est effacé."], ...STUDENT, when: edits("enrollments") },
    { title: "Supprimer un étudiant inscrit par erreur", words: "effacer enlever retirer annuler inscription élève faux liste", steps: [SHEET, "Touchez « Supprimer cette inscription ». Elle part dans la corbeille : un administrateur peut la remettre."], ...STUDENT, when: edits("enrollments") },
    { title: "Créer une classe", words: "ajouter nouvelle ouvrir classe", steps: ["Choisissez le niveau et la filière : le nom est proposé tout seul."], button: "Créer une classe", path: "/academique/classes?nouveau=1", direct: true, when: edits("academics") },
    { title: "Donner une matière à un professeur", words: "attribuer confier affecter choisir changer cours enseignant prof classe", steps: ["Ouvrez la classe, puis « Matières et professeurs ».", "Sur la ligne de la matière, choisissez le nom du professeur."], ...CLASS, when: edits("academics") },
    { title: "Imprimer la liste d'une classe", words: "étudiants noms matricules téléphones feuille présence élèves sortir", steps: ["Ouvrez la classe, puis « Imprimer ».", "Touchez « La liste de la classe »."], ...CLASS, when: sees("academics", "deliberations") },
    { title: "Envoyer chacun dans sa filière après les cours communs", words: "tronc commun séparer diviser répartir classe étudiants", steps: ["Ouvrez la classe, puis « Autres actions ».", "Touchez « Envoyer chacun dans sa filière »."], ...CLASS, when: edits("academics") },
  ],
  candidats: [
    { title: "Fixer l'entretien d'un candidat", words: "rendez-vous date heure bourse demande programmer convoquer", steps: ["Ouvrez sa fiche.", "Touchez « Fixer l'entretien », en haut."], ...CANDIDATE, when: edits("scholarships") },
    { title: "Accorder ou refuser une bourse", words: "décider décision accepter valider demande candidat réponse donner étudiant", steps: ["Ouvrez sa fiche, puis touchez « Décider ».", "La bourse est accordée ? « Inscrire » reprend tout ce qui est déjà écrit."], ...CANDIDATE, when: edits("scholarships") },
    { title: "Rendre gratuite une demande de bourse", words: "frais dépôt dossier 10000 exonérer exonération offrir dispenser sans payer enfant personnel candidat", steps: ["Ouvrez sa fiche.", "À côté des frais à payer, touchez « Rendre gratuit », puis écrivez pourquoi."], ...CANDIDATE, when: edits("tuition-adjustments") },
  ],
  paiements: [
    { title: "Retrouver ou réimprimer un reçu", words: "imprimer sortir numéro RC paiement quittance perdu copie", steps: ["Écrivez le numéro du reçu, ou le nom.", "Sur la ligne du paiement, touchez « Actions », puis « Imprimer le reçu »."], button: "Voir les paiements reçus", path: "/paiements?vue=journal", when: sees("payments") },
    { title: "Corriger ou annuler un paiement", words: "supprimer effacer modifier mauvais montant erreur trompé argent encaissement reçu", steps: ["Sur la ligne du paiement, touchez « Actions », puis « Annuler ce paiement ».", "Encaissez ensuite le bon montant."], button: "Voir les paiements reçus", path: "/paiements?vue=journal", when: both(sees("payments"), edits("payment-cancellation")) },
    { title: "Voir ce qu'un étudiant a payé", words: "situation reste doit versement versé solde scolarité compte élève regarder", steps: ["Ouvrez sa fiche, puis « Paiements » : ce qui est payé, ce qui reste, et chaque reçu."], ...STUDENT, when: sees("payments") },
    { title: "Faire payer moins cher un étudiant", words: "réduction remise gratuit arrangement rabais prix diminuer baisser exonérer accorder scolarité mensualité", steps: ["Ouvrez sa fiche, puis « Paiements ».", "Touchez « Faire un arrangement » : gratuit, moins cher, ou un autre prix."], ...STUDENT, when: both(sees("payments"), edits("tuition-adjustments")) },
    { title: "Ajouter un frais à un étudiant", words: "polo badge tenue sortie autre somme faire payer", steps: ["Ouvrez sa fiche, puis « Paiements ».", "Touchez « Ajouter un frais »."], ...STUDENT, when: both(sees("payments"), edits("payments", "tuition-adjustments")) },
    { title: "Rendre l'argent payé en trop", words: "trop perçu rembourser remboursement surplus rendre étudiant", steps: ["Ouvrez la fiche de l'étudiant, puis « Paiements » : c'est écrit en haut.", "Touchez « Rendre l'argent », ou « Payer autre chose avec »."], ...STUDENT, when: edits("payments") },
  ],
  cours: [
    { title: "Ajouter un examen", words: "date examens épreuve session programmer planifier calendrier partiel rattrapage salle", steps: ["Touchez « Ajouter un examen », puis choisissez la matière, le jour et la salle."], button: "Voir les dates des examens", path: "/academique/notes?vue=examens", when: edits("grades") },
    { title: "Valider les notes", words: "devoir examen terminer fermer notes complètes bulletin", steps: ["Les notes complètes sont en haut de la page : « Les valider toutes », ou « Valider » une par une."], button: "Voir ce qui reste à terminer", path: "/academique/tableau-de-bord", when: edits("deliberations") },
    { title: "Corriger une note", words: "modifier changer erreur trompé fausse validée rouvrir devoir examen notes", steps: ["Ouvrez la matière, puis le devoir, et tapez la bonne note.", "Les notes sont déjà validées ? Touchez d'abord « Rouvrir pour corriger »."], button: "Choisir la matière", path: "/academique/notes", when: edits("grades") },
    { title: "Mettre ou changer un cours dans l'emploi du temps", words: "ajouter déplacer retirer supprimer enlever horaire heure jour salle semaine programmer planning", steps: ["Choisissez la classe. Pour un nouveau cours : « Ajouter un cours ».", "Pour changer son jour, son heure ou sa salle, ou pour le retirer, touchez-le."], button: "Ouvrir l'emploi du temps", path: "/academique/enseignement?vue=emploi", when: edits("academics") },
    { title: "Excuser l'absence d'un étudiant", words: "justifier excuse motif certificat médical maladie absent élève permission", steps: ["Ouvrez le jour, puis le cours où l'étudiant était absent.", "À côté de son nom, touchez « Noter son excuse »."], button: "Voir les cours", path: "/academique/enseignement?vue=cahier", when: edits("teaching") },
    { title: "Noter l'absence d'un professeur", words: "enseignant prof pas venu absent cours", steps: ["Touchez le cours. À « Le professeur est-il venu ? », répondez « Non ».", "Écrivez son excuse s'il y en a une."], button: "Voir les cours", path: "/academique/enseignement?vue=cahier", when: (user) => edits("teaching")(user) && !teacherOnly(user) },
    { title: "Imprimer le bulletin d'un seul étudiant", words: "relevé notes attestation diplôme élève sortir", steps: ["Choisissez le semestre, puis la classe, puis l'étudiant.", "Touchez « Imprimer son bulletin » : il est là dès que les résultats sont validés."], ...RESULTS, when: sees("deliberations") },
    { title: "Corriger des résultats déjà validés", words: "rouvrir annuler validation délibération jury notes changer", steps: ["Ouvrez la classe, puis « Autres actions ».", "Touchez « Rouvrir les résultats ». Il faudra les valider de nouveau."], ...RESULTS, when: edits("deliberations") },
    { title: "Faire passer les étudiants en année supérieure", words: "réinscrire réinscription passage niveau L2 L3 suivante fin d'année prochaine élèves", steps: ["Choisissez « Année entière », puis la classe.", "Les résultats sont validés ? Touchez « Inscrire pour l'année suivante »."], ...RESULTS, when: edits("deliberations") },
  ],
  personnel: [
    { title: "Faire le contrat d'un employé", words: "renouveler prolonger signer CDD CDI vacataire professeur personnel nouveau", steps: ["Ouvrez sa fiche, puis « Faire son contrat »."], ...STAFF, when: edits("hr") },
    { title: "Changer la paye d'un employé", words: "salaire augmenter augmentation base taux horaire professeur modifier", steps: [SHEET, "Touchez « Changer sa paye »."], ...STAFF, when: edits("hr") },
    { title: "Ajouter une prime ou une avance", words: "retenue acompte bonus salaire mois paie employé enlever", steps: ["Touchez le nom de la personne dans la paie du mois.", "Puis « Ajouter une prime ou une avance »."], button: "Ouvrir la paie", path: "/paie?vue=periodes", when: edits("payroll") },
    { title: "Noter l'absence d'un employé", words: "absent maladie retard pas venu personnel collègue", steps: ["Sur sa ligne, touchez « Absence »."], button: "Voir les présences", path: "/personnel?vue=pointage", when: edits("hr") },
    { title: "Imprimer la carte d'un employé", words: "badge personnel professeur collègue", steps: [SHEET, "Touchez « Imprimer sa carte »."], ...STAFF, when: edits("hr") },
    { title: "Noter le départ d'un employé", words: "démission licencier licenciement quitter partir fin renvoyer professeur supprimer", steps: [SHEET, "Touchez « Départ de l'école » : son nom sort de la liste, mais rien n'est effacé."], ...STAFF, when: edits("hr") },
    { title: "Embaucher une personne qui a postulé", words: "recruter recrutement candidature candidat retenir travail", steps: ["Ouvrez sa candidature, puis « Retenir ».", "Touchez « Embaucher » : sa fiche d'employé est créée."], button: "Voir les candidatures", path: "/recrutement", when: both(edits("recruiting"), edits("hr")) },
  ],
  depenses: [
    { title: "Annuler une dépense", words: "supprimer effacer retirer enlever corriger dépense erreur trompé montant double payée validée livre comptes", steps: ["Touchez-la dans la liste, puis « Annuler la dépense ».", "Elle quitte le livre des comptes, mais reste dans la liste avec votre raison."], button: "Voir les dépenses", path: "/etats-de-besoin?etat=validees", when: keepsFinances },
    { title: "Voir les dépenses validées", words: "retrouver chercher liste dépense dépenses payée payées validée déjà faites historique où", steps: ["Dans « Liste des dépenses », elles portent l'étiquette verte « Validée ».", "Touchez « Validées » au-dessus de la liste pour ne voir qu'elles.", "Touchez une dépense pour voir qui l'a payée, quel jour et comment."], button: "Voir les dépenses validées", path: "/etats-de-besoin?etat=validees", when: seesAllExpenses },
  ],
  comptabilite: [
    { title: "Voir ce qui coûte le plus", words: "cher catégorie comparer dépense dépenses mois trop sortie total", steps: ["Choisissez le mois, puis cochez « Par catégorie » : la plus grosse dépense est en premier."], button: "Ouvrir le livre des comptes", path: "/journal", when: sees("accounting", "payment-validation") },
    { title: "Ajouter une écriture à la main", words: "opération comptable passer saisir débit crédit journal", steps: ["Touchez « Ajouter une écriture », puis dites d'où vient l'argent et où il va."], button: "Voir les écritures", path: "/comptabilite?vue=journal", when: edits("accounting") },
  ],
  reglages: [
    { title: "Ouvrir une nouvelle année scolaire", words: "rentrée créer ajouter année suivante prochaine académique", steps: ["Touchez « Ouvrir une année » : les dates sont déjà proposées, et les matières sont reprises."], button: "Voir les années scolaires", path: "/academique/structure?vue=annees", when: edits("academics") },
    { title: "Ajouter une matière", words: "matières coefficient crédit maquette unité programme créer nouvelle cours", steps: ["Choisissez la filière et le niveau, puis « Ajouter une matière »."], button: "Voir les matières", path: "/academique/structure?vue=maquettes", when: edits("academics") },
    { title: "Changer le prix de la scolarité", words: "mensualité tarif augmenter mois coûte montant modifier frais", steps: ["Touchez la filière dont le prix change, ou « Prix ordinaire ».", "Écrivez le prix. Les mois déjà payés ne bougent pas."], button: "Voir les prix", path: "/finances/scolarite?vue=tarifs", when: edits("tuition-settings") },
    { title: "Donner un droit à un collègue", words: "accès autorisation permission ouvrir écran poste voir utilisateur compte droits", steps: ["Touchez son nom, puis cochez ce que cette personne peut faire."], button: "Voir les comptes", path: "/parametres/utilisateurs", when: admin },
  ],
};

const slug = (text: string) => normalizeSearch(text).replace(/ /g, "-");
const fromTask = (task: Task): HowTo => ({ key: task.key, kind: "geste", title: task.label, words: task.words, steps: task.how, button: task.label, path: task.path, icon: task.icon, when: task.when });
const fromGesture = (section: string) => ({ direct, ...item }: Gesture): HowTo => ({ ...item, key: slug(item.title), kind: "geste", section, follow: !direct });

const ALL: HowTo[] = [
  ...TASKS.map(fromTask),
  ...Object.entries(GESTURES).flatMap(([section, items]) => items.map(fromGesture(section))),
  ...PROBLEMS.map(({ question, answer, words = "", button, path, when = () => true }): HowTo => ({ key: slug(question), kind: "probleme", title: question, words, steps: [answer], button, path, follow: true, when })),
  ...[...SETTING_GROUPS.flatMap((group) => group.items), ...PERSONAL_SETTINGS].map((item): HowTo => ({
    key: slug(item.label), kind: "ecran", title: item.label, words: `${item.hint} ajouter créer changer modifier corriger supprimer régler`, hint: item.view === "Profil" ? "Mon compte" : "Réglage", button: "Ouvrir", path: pathForSetting(item),
    steps: [PERSONAL_SETTINGS.includes(item) && item.view === "Profil" ? "C'est dans « Mon compte » : touchez votre nom, en bas du menu." : "C'est dans « Réglages », en bas du menu."],
    when: item.when ?? ((user) => canOpenView(user, item.view)),
  })),
  ...NAV_SECTIONS.flatMap((section) => section.tabs.flatMap((tab) => {
    const view = tab.view as HelpedView;
    return helpsOf(view).map(({ steps }): HowTo => ({
      key: `${section.key}-${slug(tab.label)}`, kind: "ecran", title: tab.label, words: `${tab.hint} ${section.label}`, hint: tab.hint, section: section.key, button: "Ouvrir", path: pathForTab(tab),
      // Un même écran s'explique autrement selon ce qu'on y fait : chacun ne lit que son texte.
      steps, when: (user) => canOpenView(user, tab.view) && (!tab.when || tab.when(user)) && pageHelp(user, view).steps === steps,
    }));
  })),
];

export const howToFor = (user: User | null, key: string) => ALL.find((item) => item.key === key && item.when(user)) ?? null;
/** Ce qu'on peut faire, sans les écrans : la liste complète de « Comment faire ? ». */
export const gesturesFor = (user: User | null) => ALL.filter((item) => item.kind === "geste" && item.when(user));
export const problemsFor = (user: User | null) => ALL.filter((item) => item.kind === "probleme" && item.when(user));
/** Les chapitres du guide, rangés comme le menu : ses écrans, puis ce qu'on y fait dans les fiches. */
export function chaptersFor(user: User | null) {
  const of = (key: string) => ALL.filter((item) => item.section === key && item.when(user)).sort((a, b) => Number(b.kind === "ecran") - Number(a.kind === "ecran"));
  return [...NAV_SECTIONS.map(({ key, label }) => ({ key, label })), { key: "reglages", label: "Réglages" }].map(({ key, label }) => {
    const items = of(key);
    const screens = items.filter((item) => item.kind === "ecran");
    return { key, label, items, about: (screens.length ? screens : items).map((item) => item.title).join(", ") };
  }).filter((chapter) => chapter.items.length > 0);
}
/** Tel qu'on le demanderait : « Comment remplacer une carte perdue ? ». */
export const asQuestion = (item: HowTo) => (item.kind === "geste" ? `Comment ${item.title[0].toLowerCase()}${item.title.slice(1)} ?` : item.title);

// ---------- Reconnaître « comment faire ? » ----------

const list = (words: string) => words.split(" ");
// De petits mots qui n'aident pas à trouver.
const LINKS = new Set(list("l la le les un une des du mon ma mes c ca est sont etre se trouve trouvent"));

// À ressemblance égale : d'abord ce qu'on fait tous les jours, puis les autres gestes ; un écran seul explique moins.
// Quand la phrase dit que ça bloque, c'est le problème qui le dit aussi qu'on cherche.
const troubles = (text: string) => normalizeSearch(text).split(" ").flatMap((word) => /^(pas$|erreur|trompe|oublie|bloque)/.exec(word)?.[0] ?? []);
const bonus = (item: HowTo, stuck: string[]) => (item.icon ? 0.1
  : item.kind === "geste" ? 0.04
  : item.kind === "ecran" ? -0.08
  : stuck.length && troubles(`${item.title} ${item.words}`).some((word) => stuck.includes(word)) ? 0.2 : -0.12);
/** « gesture » : ce qu'on veut faire, sans « comment » ni « je n'arrive pas à ». */
function rank(items: HowTo[], text: string, gesture = wantedGesture(text) ?? text) {
  const wanted = normalizeSearch(gesture).split(" ").filter((word) => word && !LINKS.has(word)).join(" ");
  const stuck = troubles(/\b(arrive\w*|peu[xt]|reussi\w*) pas\b/.test(normalizeSearch(text)) ? `${wanted} pas` : wanted);
  return rankAnswers(items, wanted, (item) => [item.title, item.words], true).map((line) => ({ ...line, score: line.score + bonus(line.item, stuck) })).sort((a, b) => b.score - a.score);
}
/** Un écran déjà ouvert par une tâche n'est pas proposé deux fois. */
function distinct(items: HowTo[]) {
  const paths = new Set<string>();
  return items.filter((item) => (item.kind !== "ecran" || !paths.has(item.path!)) && (paths.add(item.path ?? item.key), true));
}

// Ce qu'on écrit avant de dire ce qu'on veut : « bonjour, je n'arrive pas à… ».
const BEFORE = new Set(list("me suis ai as avons bonjour bonsoir salut svp stp s il vous te plait merci alors et mais donc ok dis dites moi je j tu on nous veux voudrais voulais aimerais dois doit devons peux peut pouvons puis faut faudrait est ce que qu c possible impossible de d pour savoir apprendre aide aidez aider explique expliquez montre montrez besoin a quoi n ne sais pas arrive arrivons arriver plus"));
const ACTIONS = list("ajouter inscrire enregistrer imprimer reimprimer generer mettre changer modifier corriger supprimer effacer creer encaisser payer annuler donner noter preparer valider ecrire envoyer ouvrir rouvrir remplacer rendre rembourser accorder accepter refuser retirer enlever deplacer remettre recuperer scanner verifier demander saisir entrer remplir fixer justifier excuser terminer installer publier attribuer fermer commencer embaucher");
const TROUBLES = list("perdu perdue oublie trompe erreur probleme bloque bloquee");
const REFUSED = list("marche fonctionne arrive imprime sort apparait avance affiche ouvre trouve voit vois recoit");
// Une question sur les données de l'école : l'assistant y répond avec les chiffres et les noms.
const ABOUT_DATA = new Set(list("combien qui quel quelle quels quelles quand total liste nombre moyenne hier janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre"));

const near = (word: string, target: string) => word === target || (word.length > 3 && matchLevel(word, target) >= 2 && Math.abs(word.length - target.length) < 3);
/** « Combien », « qui », « en novembre » : c'est aux données de l'école de répondre. */
export const asksForData = (text: string) => normalizeSearch(text).split(" ").some((word) => ABOUT_DATA.has(word));
const isAction = (word: string) => ACTIONS.some((action) => near(word, action));

/** Ce qu'on veut savoir faire, sans « bonjour » ni « comment » ; null quand la phrase demande des chiffres ou des noms. */
export function wantedGesture(text: string): string | null {
  const words = normalizeSearch(text).split(" ").filter(Boolean);
  const first = words.findIndex((word) => near(word, "comment") || !BEFORE.has(word));
  if (first < 0) return null;
  const lead = words[first];
  const after = words.slice(first + 1);
  const next = after.join(" ");
  // « Comment va l'école », « comment s'est passé novembre » attendent une réponse, pas un chemin.
  if (near(lead, "comment")) return /^(va|vont|sont|etai\w*|ont|evolue\w*|s est|se (pass|port|repart)\w*|est(?! ce))\b/.test(next) ? null : next;
  // « Où en est… », « où habitent… » aussi ; « où voir… » demande le chemin.
  if (lead === "ou") return /^(en|habit\w*|ont|bien)\b/.test(next) ? null : next;
  if (words.some((word) => ABOUT_DATA.has(word))) return null;
  if (words.some((word) => TROUBLES.some((trouble) => near(word, trouble))) || (words.includes("pas") && words.some((word) => REFUSED.includes(word)))) return words.slice(first).join(" ");
  // « Faire l'appel », « que faire si… » ; « faire » seul ne dit encore rien.
  if (lead === "faire" || lead === "fais" || lead === "fait") return after.some((word) => !BEFORE.has(word)) ? next : null;
  return isAction(lead) ? words.slice(first).join(" ") : null;
}

export type HowFound = { item: HowTo; others: HowTo[]; score: number };

/** La meilleure explication, et deux ou trois autres au cas où ; « closed » : elle existe, mais ce poste ne l'ouvre pas. */
export function findHow(user: User | null, text: string, count = 3): HowFound | { closed: HowTo; score: number } | null {
  const wanted = wantedGesture(text);
  if (!wanted) return null;
  const lines = rank(ALL, text, wanted);
  const best = lines[0];
  // « Imprimer la carte de Jordan Bemba » : deux mots reconnus suffisent, le reste est un nom.
  if (!best || best.told < 0.6 || (best.share < 0.6 && best.named < 0.5 && best.known < 2)) return null;
  // Un seul mot reconnu : il doit dire l'essentiel (« l'appel »), pas passer par là (« l'école »).
  if (best.known === 1 && best.named < 0.34 && (best.named > 0 || (best.item.kind === "ecran" && best.item.section))) return null;
  const open = lines.filter((line) => line.told >= 0.6 && line.item.when(user));
  if (!open.length || open[0].score < best.score - 0.2) return { closed: best.item, score: best.score };
  const items = distinct(open.map((line) => line.item));
  return { item: items[0], others: items.slice(1, count + 1), score: open[0].score };
}

/** Dans une recherche, un mot suffit : tout ce qui y ressemble, du plus proche au plus lointain. */
export const searchHow = (user: User | null, text: string, count = 8) =>
  distinct(rank(ALL.filter((item) => item.when(user)), text).map((line) => line.item)).slice(0, count);
/** Un geste cherché qui existe, mais que le poste n'ouvre pas : autant le dire que laisser chercher. */
export const closedHow = (user: User | null, text: string) => rank(ALL.filter((item) => item.kind === "geste" && !item.when(user)), text)[0]?.item ?? null;
