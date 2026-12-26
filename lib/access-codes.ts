import { toast } from "@/components/feedback";
import { API_URL } from "@/lib/connectivity";
import { StudentAccessBatchSlip, loadPdfTools, studentAccessPdf, studentAccessSlipsPdf } from "@/lib/pdf-docs";
import { logPrint } from "@/lib/print-log";
import { sessionToken } from "@/lib/session-store";
import { fileSlug } from "@/lib/words";

// Les codes d'accès à l'application étudiant : donner un code à un étudiant ou
// à toute une classe, imprimer la fiche à lui remettre, fermer un accès.

export type AccountState = {
  matricule: string | null;
  etat: "AUCUN" | "EN_ATTENTE" | "ACTIF" | "DESACTIVE";
  codeEnCours: boolean;
  codeExpireLe: string | null;
  codeCreeLe: string | null;
  codeCreeParNom: string | null;
  activeLe: string | null;
  derniereConnexion: string | null;
  desactiveLe: string | null;
};
export type IssuedCode = AccountState & { codeActivation: string; etudiant: string };

// Requête directe (sans clé d'idempotence) : la réponse contient le code en
// clair, elle ne doit être conservée nulle part, ni ici ni sur le serveur.
async function call<T>(path: string, method: "GET" | "POST" = "GET", body?: unknown): Promise<T> {
  const token = sessionToken();
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Il faut une connexion internet pour donner un code d'accès.");
  }
  const payload = (await response.json().catch(() => null)) as { message?: string | string[] } | null;
  if (!response.ok) {
    const message = Array.isArray(payload?.message) ? payload.message.join(" ") : payload?.message;
    throw new Error(message || "Il faut une connexion internet pour donner un code d'accès.");
  }
  return payload as T;
}

const base = (personId: string) => `/comptes-etudiants/${encodeURIComponent(personId)}`;
export const accessState = (personId: string) => call<AccountState>(base(personId));
export const issueCode = (personId: string) => call<IssuedCode>(`${base(personId)}/code`, "POST");
export const closeAccess = (personId: string) => call<AccountState>(`${base(personId)}/desactivation`, "POST");

/** L'adresse que l'étudiant ouvre sur son téléphone. */
export const studentAppAddress = () => `${window.location.host}/etudiant`;

/**
 * Le lien qui remplit tout seul la première entrée : il ne reste qu'à choisir un mot
 * de passe. Le code suit le « # » : le navigateur ne l'envoie à aucun serveur.
 */
const accessLink = (matricule: string, code: string) => `${window.location.origin}/etudiant?activation=1&matricule=${encodeURIComponent(matricule)}#code=${encodeURIComponent(code)}`;

/** La fiche papier d'un étudiant : son matricule, son code, la marche à suivre et un QR code. */
export async function printAccessSlip(issued: IssuedCode) {
  const matricule = issued.matricule ?? "";
  await studentAccessPdf(
    { etudiant: issued.etudiant, matricule, code: issued.codeActivation, adresse: studentAppAddress(), lien: accessLink(matricule, issued.codeActivation), expireLe: issued.codeExpireLe, remisPar: issued.codeCreeParNom },
    `acces-espace-etudiant-${issued.matricule ?? "etudiant"}.pdf`,
  );
  logPrint({ typeDocument: "ACCES_ETUDIANT", mode: "PDF", libelle: `${issued.etudiant} · ${matricule}`, reference: issued.matricule ?? undefined });
}

/** Le même contenu à envoyer par message. */
export async function copyAccess(issued: IssuedCode) {
  try {
    const matricule = issued.matricule ?? "";
    await navigator.clipboard.writeText(`IPAIM Étudiant : ouvre ce lien sur ton téléphone, puis choisis ton mot de passe.\n${accessLink(matricule, issued.codeActivation)}\nTon matricule : ${matricule}\nTon code : ${issued.codeActivation}`);
    toast("Copié : collez-le dans un message à l'étudiant.");
  } catch {
    toast("La copie n'a pas marché : recopiez le code à la main.", "error");
  }
}

/** Une classe entière prend plusieurs secondes : on avance par petits groupes, en disant où l'on en est. */
const GROUP = 8;

/**
 * Un code pour chacun, et les fiches à découper (10 par page). Ceux qui utilisent
 * déjà l'application, ou dont le code marche encore, gardent le leur. Si la connexion
 * se coupe en route, les codes déjà créés s'impriment et « left » dit qui attend encore.
 */
export async function giveCodes(personIds: string[], options: { days: number; replace: boolean; name: string }, onProgress: (done: number) => void) {
  const slips: StudentAccessBatchSlip[] = [];
  let active = 0;
  let kept = 0;
  let left: string[] = [];
  let failure = "";
  await loadPdfTools();
  for (let start = 0; start < personIds.length; start += GROUP) {
    onProgress(start);
    try {
      const result = await call<{ fiches?: StudentAccessBatchSlip[]; ignores?: string[]; codesConserves?: string[] }>("/comptes-etudiants/codes", "POST", { personneIds: personIds.slice(start, start + GROUP), dureeJours: options.days, remplacerCodesEnCours: options.replace });
      slips.push(...(result.fiches ?? []));
      active += result.ignores?.length ?? 0;
      kept += result.codesConserves?.length ?? 0;
    } catch (error) {
      if (!slips.length) throw error;
      left = personIds.slice(start);
      failure = error instanceof Error ? error.message : "";
      break;
    }
  }
  if (slips.length) await studentAccessSlipsPdf(slips, { address: studentAppAddress(), linkOf: (slip) => accessLink(slip.matricule ?? "", slip.codeActivation), fileName: `codes-acces-${fileSlug(options.name) || "etudiants"}.pdf` });
  return { given: slips.length, active, kept, left, failure };
}
