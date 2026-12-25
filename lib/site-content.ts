// Textes du site public d'IPAIM University. Les grandes images, les actualités
// et les questions se changent dans « Site internet » ; le reste est ici.

export const CONTACT = {
  phone: "+242 06 400 04 71",
  phoneHref: "tel:+242064000471",
  phone2: "+242 06 782 08 44",
  phone2Href: "tel:+242067820844",
  whatsapp: "https://wa.me/242064000471",
  facebook: "https://www.facebook.com/profile.php?id=61590977258855",
  instagram: "https://www.instagram.com/IPAIM_University",
  email: "contact.ipaimuniversity@gmail.com",
  address: "Moukondo, en face de la station Total de Mazala (Western Union), Brazzaville",
  maps: "https://www.google.com/maps/search/?api=1&query=Station+Total+Mazala+Moukondo+Brazzaville",
};

export const MENU = [
  { href: "#formations", label: "Formations" },
  { href: "#admission", label: "S'inscrire" },
  { href: "#financement", label: "Prix et bourses" },
  { href: "#actualites", label: "Actualités" },
  { href: "#institution", label: "L'université" },
  { href: "#contact", label: "Contact" },
];

// Montrées tant que l'école n'a mis aucune grande image.
export const DEFAULT_SLIDES = [
  {
    id: "defaut-1",
    surtitre: "Inscriptions 2026-2027 ouvertes",
    titre: "Construisez votre avenir professionnel au Congo",
    texte: "Des BTS et des Licences pour trouver un travail : numérique, gestion, droit et industrie.",
    boutonLibelle: "Choisir une formation",
    boutonLien: "#formations",
    image: null,
  },
  {
    id: "defaut-2",
    surtitre: "Prix et bourses",
    titre: "Jusqu'à 100 000 FCFA de bourse, et 30 % de frais en moins",
    texte: "Une bourse gardée pendant trois ans, et une réduction pour toute inscription à l'année 2026-2027.",
    boutonLibelle: "Voir les prix et les bourses",
    boutonLien: "#financement",
    image: null,
  },
  {
    id: "defaut-3",
    surtitre: "L'application des étudiants",
    titre: "Toutes vos études dans votre téléphone",
    texte: "Carte d'étudiant, notes, emploi du temps et paiements, à tout moment.",
    boutonLibelle: "Ouvrir l'espace étudiant",
    boutonLien: "/etudiant",
    image: null,
  },
];

export type Pole = "Technologique" | "Management" | "Industriel" | "Agricole & environnement";

export const PROGRAMS: Array<{ pole: Pole; name: string; summary: string; learn: string[]; careers: string[] }> = [
  {
    pole: "Technologique",
    name: "Génie informatique",
    summary: "Programmer, gérer des données, réparer des ordinateurs.",
    learn: ["Programmation et algorithmes", "Bases de données et systèmes d'exploitation", "Maintenance du matériel informatique"],
    careers: ["Programmeur", "Technicien de support", "Gestionnaire de bases de données"],
  },
  {
    pole: "Technologique",
    name: "Développement web et mobile",
    summary: "Créer des sites internet et des applications pour téléphone.",
    learn: ["Dessin des écrans et facilité d'utilisation", "Programmation côté serveur", "Applications pour téléphone"],
    careers: ["Développeur web", "Développeur d'applications mobiles", "Intégrateur"],
  },
  {
    pole: "Technologique",
    name: "Télécoms, réseaux et cybersécurité",
    summary: "Installer des réseaux et protéger les données.",
    learn: ["Architecture des réseaux", "Télécommunications", "Sécurité des systèmes d'information"],
    careers: ["Technicien réseaux", "Administrateur systèmes et réseaux", "Analyste sécurité"],
  },
  {
    pole: "Management",
    name: "Management",
    summary: "Gérer une équipe ou une entreprise, ou créer la sienne.",
    learn: ["Comptabilité et gestion financière", "Marketing et vente", "Gestion des ressources humaines"],
    careers: ["Assistant de direction", "Conseiller commercial", "Entrepreneur"],
  },
  {
    pole: "Management",
    name: "Logistique et transport",
    summary: "Stocker et transporter les marchandises, du port à l'entreprise.",
    learn: ["Gestion des stocks et des entrepôts", "Transport et transit", "Commerce international et douane"],
    careers: ["Logisticien", "Déclarant en douane", "Chef d'entrepôt"],
  },
  {
    pole: "Management",
    name: "Droit",
    summary: "Connaître les lois de l'entreprise, de l'administration et des citoyens.",
    learn: ["Droit des affaires et droit civil", "Institutions et droit public", "Rédaction et méthode juridiques"],
    careers: ["Assistant juridique", "Agent de l'administration", "Poursuite en Master"],
  },
  {
    pole: "Industriel",
    name: "Métiers industriels",
    summary: "Installer l'électricité et entretenir les machines.",
    learn: ["Électrotechnique", "Maintenance des équipements", "Santé, sécurité et environnement"],
    careers: ["Technicien de maintenance", "Électricien d'installation", "Animateur sécurité et environnement"],
  },
  {
    pole: "Agricole & environnement",
    name: "Agriculture et environnement",
    summary: "Les métiers de la terre et de l'environnement.",
    learn: [],
    careers: [],
  },
];

export const PATHWAY = [
  { step: "Le bac", detail: "Toutes les séries sont admises : générale, technique ou professionnelle." },
  { step: "Le BTS, en 2 ans", detail: "Un diplôme court, pour travailler vite." },
  { step: "La Licence, en 3 ans", detail: "Pour un emploi plus qualifié." },
  { step: "Et ensuite", detail: "Un travail, un Master, ou des études en France après deux années à l'IPAIM." },
];

export const FUNDING = [
  { value: "100 000 FCFA", title: "La bourse de l'université", text: "Jusqu'à ce montant, après un entretien. Vous la gardez pendant trois ans. Il y en a deux : Excellence et Premium." },
  { value: "−30 %", title: "La réduction des frais", text: "Pour l'année 2026-2027, à toute inscription." },
  { value: "7 amis inscrits", title: "Le parrainage", text: "Si sept de vos amis s'inscrivent à l'IPAIM, vous ne payez pas vos frais de scolarité." },
];

export const FILE_PIECES = [
  "Copie de l'acte de naissance",
  "Lettre de demande adressée à la Direction générale",
  "Deux photos d'identité",
  "Attestation de réussite et relevé de notes du bac",
  "Frais de dossier : 10 000 FCFA",
];

export const COMMUNITY = [
  { title: "Les ambassadeurs", text: "Des étudiants font connaître l'université autour d'eux. Leur engagement est récompensé." },
  { title: "L'entraide", text: "Des campagnes de sensibilisation et des actions collectives toute l'année." },
  { title: "Les débats", text: "Les étudiants prennent la parole et disent leur vision de l'avenir." },
];

// L'équipe : photo (facultative, dans public/site/equipe), nom, fonction, et ce qu'on peut lui demander.
export const TEAM: Array<{ name: string; role: string; text: string; photo?: string; initials: string }> = [
  { name: "Pascale M'VOULA", role: "Directrice générale", initials: "PM", text: "Dirige l'université et ses partenariats." },
  { name: "Axel Mauriel YINDOULA", role: "Responsable académique", initials: "AY", photo: "/site/equipe/yindoula.jpg", text: "Organise les cours et suit les études." },
  { name: "Dylanh MISSIANDOT", role: "Responsable administratif", initials: "DM", photo: "/site/equipe/missiandot.jpg", text: "S'occupe de l'accueil et des dossiers." },
  { name: "Rebecca LOUVOUMBOU", role: "Responsable financière", initials: "RL", text: "Suit le budget, les paiements et les dépenses." },
  { name: "Louange MICK", role: "Responsable financière adjointe", initials: "LM", text: "Suit les paiements et la caisse." },
  { name: "Juvena POHO", role: "Responsable informatique", initials: "JP", photo: "/site/equipe/poho.jpg", text: "Crée et gère les outils numériques de l'université." },
];
