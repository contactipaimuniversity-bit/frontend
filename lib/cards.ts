"use client";

import { printTask } from "@/lib/print-progress";
import { send } from "@/components/ui-kit";
import { API_URL } from "@/lib/offline";
import { StaffCard, StudentCard, loadPdfTools, staffCardsPdf, studentCardsPdf } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { sessionToken } from "@/lib/session-store";

type IssuedCard = {
  carteId: string;
  jeton: string;
  valableJusquau: string;
  creeLe?: string;
  inscriptionId: string;
  personne: { id: string; nom: string; prenom: string; matricule: string; photoUrl?: string | null };
  annee: string;
  filiere: string;
  niveau: string;
};

// Photo d'identité lue via le serveur (avec la session), recadrée au format
// 4:5 et compressée en JPEG pour le PDF. Sans photo, la carte affiche les initiales.
async function cardPhoto(personId: string): Promise<string | null> {
  try {
    const token = sessionToken();
    const response = await fetch(`${API_URL}/personnes/${personId}/photo`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!response.ok) return null;
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 450;
    const ratio = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const width = bitmap.width * ratio;
    const height = bitmap.height * ratio;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    return canvas.toDataURL("image/jpeg", 0.86);
  } catch {
    return null;
  }
}

/** Étudiant de la liste resté sans carte, et ce qui lui manque (frais, filière...). */
export type MissingCard = { inscriptionId: string; nom: string; raison: string };

/**
 * Édite les cartes d'étudiant : le serveur délivre (ou retrouve) la carte de
 * chaque inscription et son jeton, puis le PDF recto verso est produit ici.
 * « renouveler » remplace la carte : l'ancienne ne passe plus au contrôle.
 * Les étudiants sans matricule n'ont pas de carte : ils sont rendus à part.
 */
export function printStudentCards(inscriptionIds: string[], options: { renouveler?: boolean; fileName: string; libelle: (card: IssuedCard) => string }) {
  return printTask(inscriptionIds.length > 1 ? `Préparation de ${inscriptionIds.length} cartes d'étudiant…` : "Préparation de la carte d'étudiant…", () => issueAndPrint(inscriptionIds, options));
}

async function issueAndPrint(inscriptionIds: string[], options: { renouveler?: boolean; fileName: string; libelle: (card: IssuedCard) => string }) {
  await loadPdfTools();
  const { cartes: issued, sansCarte } = await send<{ cartes: IssuedCard[]; sansCarte: MissingCard[] }>("/cartes", "POST", { inscriptionIds, renouveler: Boolean(options.renouveler) }, true);
  // Personne n'a pu avoir sa carte : rien à imprimer, l'écran dit pourquoi.
  if (!issued.length) return { missing: sansCarte };
  const photos = await Promise.all(issued.map((card) => (card.personne.photoUrl ? cardPhoto(card.personne.id) : Promise.resolve(null))));
  const cards: StudentCard[] = issued.map((card, index) => ({
    carteId: card.carteId,
    jeton: card.jeton,
    nom: card.personne.nom,
    prenom: card.personne.prenom,
    matricule: card.personne.matricule,
    filiere: card.filiere,
    niveau: card.niveau,
    annee: card.annee,
    valableJusquau: card.valableJusquau,
    creeLe: card.creeLe,
    photo: photos[index],
  }));
  await studentCardsPdf(cards, options.fileName);
  for (const card of issued)
    logPrint({ typeDocument: "CARTE_ETUDIANT", mode: "PDF", dossierType: "inscription", dossierId: card.inscriptionId, libelle: options.libelle(card), reference: `${card.personne.matricule} · ${card.carteId.slice(0, 8).toUpperCase()}` });
  return { missing: sansCarte };
}

type IssuedStaffCard = {
  carteId: string;
  jeton: string;
  valableJusquau: string;
  creeLe: string;
  employe: { id: string; matricule: string; nom: string; prenom: string; categorie: string; fonction: string; service?: string | null };
};

/**
 * Édite la carte professionnelle d'employés (enseignants, administration) :
 * elle sert au pointage par scan. « renouveler » remplace une carte perdue.
 */
export function printStaffCards(employeIds: string[], options: { renouveler?: boolean; fileName: string }) {
  return printTask(employeIds.length > 1 ? `Préparation de ${employeIds.length} cartes professionnelles…` : "Préparation de la carte professionnelle…", async () => {
    await loadPdfTools();
    const issued = await send<IssuedStaffCard[]>("/rh/cartes", "POST", { employeIds, renouveler: Boolean(options.renouveler) }, true);
    const cards: StaffCard[] = issued.map((card) => ({ carteId: card.carteId, jeton: card.jeton, valableJusquau: card.valableJusquau, creeLe: card.creeLe, ...card.employe }));
    await staffCardsPdf(cards, options.fileName);
    for (const card of issued)
      logPrint({ typeDocument: "CARTE_EMPLOYE", mode: "PDF", libelle: `${card.employe.prenom} ${card.employe.nom}`, reference: `${card.employe.matricule} · ${card.carteId.slice(0, 8).toUpperCase()}` });
    return issued.length;
  });
}
