import { apiFetch } from "@/lib/api";
import { LOGO_DATA_URL } from "@/lib/brand-logo-data";
import { checkServer, isOffline } from "@/lib/connectivity";
import { currentOfflineSession } from "@/lib/offline";
import { enrollmentCertificateNumber, enrollmentCertificatePdf } from "@/lib/pdf-docs";
import { dayText, localDay } from "@/lib/periods";
import { logPrint } from "@/lib/print-log";
import { printStarted, savePdf } from "@/lib/print-progress";
import { generatedByLine } from "@/lib/session";
import { Application, ApplicationFinance, Enrollment, Person, formatMoney, fullName, pdfSafe } from "@/lib/types";
import { phoneText } from "@/lib/words";

// Les trois certificats remis aux étudiants : le document lui-même, puis sa
// trace dans le journal des impressions. Tout écran qui en donne un passe par ici.

type Balance = {
  montantAttenduCumule: string;
  montantPayeCumule: string;
  resteAPayer: string;
};
function isPaid(balance: Balance) {
  return Number(balance.montantAttenduCumule) > 0 && Number(balance.resteAPayer) <= 0;
}


// Revérifie un seul dossier au moment d'éditer son certificat.
async function loadEnrollmentBalance(enrollmentId: string): Promise<Balance> {
  const finance = await apiFetch<ApplicationFinance>(`/inscriptions/${enrollmentId}/finance`);
  return {
    montantAttenduCumule: finance.totalAttendu,
    montantPayeCumule: finance.totalPaye,
    resteAPayer: (Number(finance.totalAttendu) - Number(finance.totalPaye)).toFixed(2),
  };
}

function displayDate(date?: string | null) {
  if (!date) return "Non renseignée";
  return dayText(localDay(date));
}

function safeFileName(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

async function loadLogo() {
  const image = new Image();
  image.src = LOGO_DATA_URL;
  await image.decode();
  return image;
}

function addField(
  pdf: import("jspdf").jsPDF,
  x: number,
  y: number,
  width: number,
  label: string,
  value: string,
) {
  pdf.setFillColor(245, 247, 250);
  pdf.roundedRect(x, y, width, 16, 2, 2, "F");
  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.text(label.toUpperCase(), x + 4, y + 5.5);
  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text(pdf.splitTextToSize(value || "-", width - 8)[0], x + 4, y + 11.5);
}

function addCertificateFrame(
  pdf: import("jspdf").jsPDF,
  logo: HTMLImageElement,
  title: string,
) {
  pdf.setFillColor(20, 40, 92);
  pdf.rect(0, 0, 210, 57, "F");
  pdf.setFillColor(200, 148, 27);
  pdf.rect(0, 56, 210, 2, "F");
  pdf.setFillColor(255, 255, 255);
  pdf.roundedRect(17, 12, 38, 34, 2, 2, "F");
  pdf.addImage(logo, "JPEG", 19, 13, 34, 32);
  pdf.setTextColor(255, 255, 255);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(17);
  pdf.text("IPAIM UNIVERSITY", 65, 25);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.setTextColor(222, 232, 247);
  pdf.text("INNOVER - FORMER - TRANSFORMER", 65, 33);
  pdf.setTextColor(228, 177, 59);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(9);
  pdf.text(title, 65, 42);
}

function addStudentName(pdf: import("jspdf").jsPDF, name: string, y: number) {
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(22);
  const fittedSize = Math.max(13, Math.min(22, (170 / pdf.getTextWidth(name)) * 22));
  pdf.setFontSize(fittedSize);
  pdf.text(name, 105, y, { align: "center" });
}

// Zone de visa : emplacement du cachet de l'administration et de la signature.
function addCertificateVisa(pdf: import("jspdf").jsPDF) {
  pdf.setTextColor(78, 88, 108);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8.5);
  pdf.text(`Délivré le ${displayDate(new Date().toISOString())}`, 18, 259);

  pdf.setDrawColor(155, 168, 187);
  pdf.setLineWidth(0.3);
  pdf.setLineDashPattern([1.6, 1.4], 0);
  pdf.roundedRect(18, 262, 66, 20, 2, 2, "S");
  pdf.setLineDashPattern([], 0);
  pdf.setTextColor(102, 114, 140);
  pdf.setFontSize(7);
  pdf.text("CACHET DE L’ADMINISTRATION", 51, 266.5, { align: "center" });

  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.text("Pour l’administration", 157, 259, { align: "center" });
  pdf.setTextColor(102, 114, 140);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7);
  pdf.text("Nom, qualité et signature", 157, 263.5, { align: "center" });
  pdf.setDrawColor(155, 168, 187);
  pdf.line(122, 281, 192, 281);
}

function addCertificateFooter(pdf: import("jspdf").jsPDF, identifier: string, provisional = false) {
  pdf.setDrawColor(200, 148, 27);
  pdf.setLineWidth(0.5);
  pdf.line(18, 284.5, 192, 284.5);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.setTextColor(102, 114, 140);
  pdf.text(`Référence : IPAIM-${identifier.slice(0, 8).toUpperCase()}${provisional ? " - PROVISOIRE" : ""}`, 18, 289.5);
  pdf.text(
    `IPAIM UNIVERSITY | ${new Date().getFullYear()} | Tous droits réservés`,
    192,
    289.5,
    { align: "right" },
  );
  // Traçabilité du document : qui l'a édité, quel jour et à quelle heure.
  pdf.setFontSize(7.5);
  pdf.text(pdfSafe(generatedByLine()), 105, 293.8, { align: "center" });
}

function addStudentDetails(
  pdf: import("jspdf").jsPDF,
  person: Application["personne"] | Enrollment["personne"],
) {
  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("INFORMATIONS DE L’ÉTUDIANT", 18, 189);
  addField(pdf, 18, 193, 84, "Date de naissance", displayDate(person?.dateNaissance));
  addField(pdf, 108, 193, 84, "Lieu de naissance", person?.lieuNaissance ?? "-");
  addField(pdf, 18, 211, 84, "Téléphone", pdfSafe(phoneText(person?.telephone)) || "-");
  addField(pdf, 108, 211, 84, "Quartier", person?.quartier ?? "-");
  const guardian = [person?.tuteurPrenom, person?.tuteurNom].filter(Boolean).join(" ");
  addField(pdf, 18, 229, 84, "Tuteur légal", guardian || "-");
  addField(pdf, 108, 229, 84, "Téléphone du tuteur", pdfSafe(phoneText(person?.tuteurTelephone)) || "-");
}

const PRINT_FRAME_ATTRIBUTE = "data-certificate-print";

// Ouvre la boîte d'impression du navigateur sur le PDF. L'impression est
// déclenchée explicitement une fois le document chargé : le script d'impression
// automatique intégré au PDF n'est pas exécuté par tous les navigateurs.
function printPdf(pdf: import("jspdf").jsPDF): Promise<void> {
  return new Promise((resolve, reject) => {
    // Un seul document d'impression à la fois : on retire celui du clic précédent.
    document.querySelectorAll(`iframe[${PRINT_FRAME_ATTRIBUTE}]`).forEach((frame) => frame.remove());
    const objectUrl = URL.createObjectURL(pdf.output("blob"));
    const printFrame = document.createElement("iframe");
    printFrame.setAttribute(PRINT_FRAME_ATTRIBUTE, "");
    printFrame.title = "Certificat à imprimer";
    printFrame.setAttribute("aria-hidden", "true");
    printFrame.tabIndex = -1;
    printFrame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";

    let settled = false;
    const cleanup = () => {
      window.clearTimeout(expiry);
      window.removeEventListener("focus", cleanupAfterDialog);
      printFrame.remove();
      URL.revokeObjectURL(objectUrl);
    };
    // La fenêtre reprend le focus à la fermeture de la boîte d'impression.
    const cleanupAfterDialog = () => window.setTimeout(cleanup, 1000);
    const expiry = window.setTimeout(cleanup, 300_000);
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("L’impression n’a pas pu être lancée. Téléchargez le PDF puis imprimez-le."));
    };

    printFrame.onload = () => {
      // Le lecteur PDF a besoin d'un court instant après le chargement du cadre.
      window.setTimeout(() => {
        if (settled) return;
        try {
          const target = printFrame.contentWindow;
          if (!target) throw new Error("Cadre d’impression indisponible");
          target.focus();
          target.print();
          settled = true;
          window.setTimeout(() => window.addEventListener("focus", cleanupAfterDialog, { once: true }), 1500);
          resolve();
        } catch {
          // Navigateur qui refuse l'impression d'un cadre : on ouvre le PDF dans un onglet.
          const opened = window.open(objectUrl, "_blank");
          if (!opened) return fail();
          settled = true;
          window.clearTimeout(expiry);
          printFrame.remove();
          window.setTimeout(() => URL.revokeObjectURL(objectUrl), 300_000);
          resolve();
        }
      }, 400);
    };
    printFrame.onerror = fail;
    printFrame.src = objectUrl;
    document.body.appendChild(printFrame);
  });
}

async function deliverCertificate(pdf: import("jspdf").jsPDF, fileName: string, shouldPrint = false) {
  if (!shouldPrint) {
    savePdf(pdf, fileName);
    return;
  }
  await printPdf(pdf);
}

// Sans le serveur, l'état réel du dossier ne peut pas être vérifié : le certificat
// reste délivrable, mais il est marqué provisoire sur le document et dans le journal.
// Le serveur est interrogé à l'instant de l'édition : une panne survenue depuis la
// dernière lecture ne doit pas laisser sortir un certificat définitif tiré de la copie locale.
async function isProvisional() {
  return Boolean(currentOfflineSession()) || !(await checkServer()) || isOffline();
}

function addProvisionalNotice(pdf: import("jspdf").jsPDF) {
  const issuedAt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date());
  pdf.setFillColor(251, 245, 231);
  pdf.setDrawColor(200, 148, 27);
  pdf.setLineWidth(0.4);
  pdf.setLineDashPattern([1.6, 1.2], 0);
  pdf.roundedRect(18, 61, 174, 9.5, 1.5, 1.5, "FD");
  pdf.setLineDashPattern([], 0);
  pdf.setTextColor(124, 97, 30);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text(pdfSafe(`CERTIFICAT PROVISOIRE - établi sans connexion le ${issuedAt}, sous réserve de vérification`), 105, 67, { align: "center" });
}

// Renvoie true quand le certificat a été établi hors ligne (provisoire).
async function scholarshipPdf(applicationId: string, shouldPrint: boolean) {
  const current = await apiFetch<Application>(`/demandes-bourse/${applicationId}`);
  // Vérifié après la lecture du dossier : si elle vient de la copie locale, le certificat est provisoire.
  const provisional = await isProvisional();
  if (current.statut !== "ACCEPTEE" || !current.typeBourse) {
    throw new Error("Ce dossier n’est plus éligible à un certificat de bourse.");
  }

  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), loadLogo()]);
  printStarted();
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  addCertificateFrame(pdf, logo, provisional ? "CERTIFICAT D’ATTRIBUTION DE BOURSE - PROVISOIRE" : "CERTIFICAT D’ATTRIBUTION DE BOURSE");
  if (provisional) addProvisionalNotice(pdf);
  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text("Il est certifié que", 105, 77, { align: "center" });
  addStudentName(pdf, fullName(current.personne), 91);
  pdf.setDrawColor(200, 148, 27);
  pdf.setLineWidth(0.8);
  pdf.line(76, 99, 134, 99);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(10.5);
  pdf.text("bénéficie d’une bourse d’études accordée par IPAIM University.", 105, 112, { align: "center" });
  pdf.setTextColor(200, 148, 27);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(15);
  pdf.text(current.typeBourse.nom, 105, 126, { align: "center" });

  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("PARCOURS ACADÉMIQUE", 18, 143);
  addField(pdf, 18, 148, 84, "Filière principale", current.filiereSouhaitee);
  addField(pdf, 108, 148, 84, "Filière secondaire", current.filiereSecondaireSouhaitee ?? "-");
  addField(pdf, 18, 166, 84, "Niveau d’admission", current.niveauDemande.replaceAll("_", " "));
  addField(pdf, 108, 166, 84, "Établissement d’origine", current.ecoleOrigine ?? "-");
  addStudentDetails(pdf, current.personne);
  pdf.setTextColor(78, 88, 108);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(
    "Félicitations pour cette distinction. Votre inscription est désormais à portée de main.",
    105,
    252,
    { align: "center" },
  );
  addCertificateVisa(pdf);
  addCertificateFooter(pdf, current.id, provisional);
  await deliverCertificate(pdf, `certificat-bourse-${provisional ? "provisoire-" : ""}${safeFileName(fullName(current.personne))}.pdf`, shouldPrint);
  return provisional;
}

async function enrollmentPdf(enrollmentId: string, shouldPrint: boolean) {
  const current = await apiFetch<Enrollment>(`/inscriptions/${enrollmentId}`);
  const balance = await loadEnrollmentBalance(current.id);
  const provisional = await isProvisional();
  if (current.statut === "ABANDONNEE" || !isPaid(balance)) {
    throw new Error("Le paiement complet de cette inscription n’est pas confirmé.");
  }

  const [{ jsPDF }, logo] = await Promise.all([import("jspdf"), loadLogo()]);
  printStarted();
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  addCertificateFrame(pdf, logo, provisional ? "CERTIFICAT D’INSCRIPTION - PROVISOIRE" : "CERTIFICAT D’INSCRIPTION");
  if (provisional) addProvisionalNotice(pdf);
  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text("IPAIM University certifie l’inscription de", 105, 79, { align: "center" });
  addStudentName(pdf, fullName(current.personne), 95);
  pdf.setDrawColor(200, 148, 27);
  pdf.setLineWidth(0.8);
  pdf.line(76, 103, 134, 103);
  pdf.setTextColor(78, 88, 108);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(11);
  pdf.text("au titre de l’année universitaire", 105, 116, { align: "center" });
  pdf.setTextColor(200, 148, 27);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.text(current.anneeScolaire, 105, 128, { align: "center" });
  pdf.setTextColor(78, 88, 108);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(current.viaBourse ? "Inscription au titre d’une bourse" : "Inscription directe", 105, 137, { align: "center" });

  pdf.setTextColor(20, 40, 92);
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("DÉTAILS DE L’INSCRIPTION", 18, 143);
  addField(pdf, 18, 148, 84, "Filière", current.filiere);
  addField(pdf, 108, 148, 84, "Niveau", current.niveau);
  addField(pdf, 18, 166, 84, "Année universitaire", current.anneeScolaire);
  addField(pdf, 108, 166, 84, "Date d’inscription", displayDate(current.dateInscription));
  addStudentDetails(pdf, current.personne);
  pdf.setTextColor(78, 88, 108);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.text(
    `Frais intégralement réglés : ${pdfSafe(formatMoney(balance.montantPayeCumule))}. Bienvenue à IPAIM University.`,
    105,
    252,
    { align: "center" },
  );
  addCertificateVisa(pdf);
  addCertificateFooter(pdf, current.id, provisional);
  await deliverCertificate(pdf, `certificat-inscription-${provisional ? "provisoire-" : ""}${safeFileName(fullName(current.personne))}.pdf`, shouldPrint);
  return provisional;
}

const reference = (id: string) => `IPAIM-${id.slice(0, 8).toUpperCase()}`;
const provisionalNote = (label: string, provisional: boolean) => (provisional ? `${label} · provisoire, fait sans internet` : label);

/** Certificat de bourse : la bourse accordée à un candidat accepté. */
export async function scholarshipCertificate(applicationId: string, label: string, shouldPrint = false) {
  const provisional = await scholarshipPdf(applicationId, shouldPrint);
  logPrint({ typeDocument: "CERTIFICAT_BOURSE", mode: shouldPrint ? "IMPRESSION" : "PDF", dossierType: "demande-bourse", dossierId: applicationId, libelle: provisionalNote(label, provisional), reference: reference(applicationId) });
}

/** Certificat d'inscription : ses frais d'inscription sont entièrement payés. */
export async function enrollmentCertificate(enrollmentId: string, label: string, shouldPrint = false) {
  const provisional = await enrollmentPdf(enrollmentId, shouldPrint);
  logPrint({ typeDocument: "CERTIFICAT_INSCRIPTION", mode: shouldPrint ? "IMPRESSION" : "PDF", dossierType: "inscription", dossierId: enrollmentId, libelle: provisionalNote(label, provisional), reference: reference(enrollmentId) });
}

/** Certificat de scolarité : il suit les cours d'une classe cette année. */
export async function schoolCertificate(person: Pick<Person, "nom" | "prenom" | "matricule" | "dateNaissance" | "lieuNaissance">, file: { inscriptionId: string; annee: string; niveau: string; filiere: string; classe: string }) {
  const etudiant = { nom: person.nom, prenom: person.prenom, matricule: person.matricule ?? null, dateNaissance: person.dateNaissance ?? null, lieuNaissance: person.lieuNaissance ?? null };
  const document = { etudiant, annee: file.annee, niveau: file.niveau, filiere: file.filiere, classe: file.classe };
  await enrollmentCertificatePdf(document, `certificat-scolarite-${person.matricule ?? person.nom}-${file.annee}.pdf`);
  logPrint({ typeDocument: "CERTIFICAT_SCOLARITE", mode: "PDF", dossierType: "inscription", dossierId: file.inscriptionId, libelle: `${person.nom} ${person.prenom} · ${file.classe}`, reference: enrollmentCertificateNumber(document) });
}
