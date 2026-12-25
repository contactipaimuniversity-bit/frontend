// Ce que le serveur répond quand il refuse. Ses phrases sont faites pour être lues ;
// celles du cadre technique, en anglais, ne disent rien à personne.
const TECHNICAL = /^(internal server error|bad request|bad gateway|forbidden|unauthorized|not found|conflict|payload too large|request entity|cannot (get|post|put|patch|delete)\b|file too large|too many|throttlerexception|unexpected|multipart|service unavailable|gateway timeout)/i;

/** La phrase du serveur, ou rien si elle est technique. */
export function serverSentence(payload: unknown): string | null {
  const message = (payload as { message?: string | string[] } | null)?.message;
  const text = Array.isArray(message) ? message.join(". ") : message;
  return text && !TECHNICAL.test(text) ? text : null;
}

/** Ce qui s'affiche quand une demande n'a pas abouti. */
export function refusalText(payload: unknown, status: number) {
  const text = serverSentence(payload);
  if (text) return text;
  if (status === 403) return "Vous n'avez pas ce droit. Demandez-le à un administrateur.";
  if (status === 404) return "Ceci n'existe plus. Actualisez la page.";
  if (status === 413) return "Ce fichier est trop lourd : 10 Mo au plus.";
  if (status === 429) return "Trop d'essais à la suite. Attendez une minute, puis réessayez.";
  return "Le serveur n'a pas réussi. Réessayez dans un instant.";
}
