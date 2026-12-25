import { apiFetch } from "./api";
import { sameName } from "./search-match";
import { Person, PersonPage } from "./types";

type Candidate = { nom?: string | null; prenom?: string | null; dateNaissance?: string | null; telephone?: string | null };
export type Similar = Pick<Person, "id" | "nom" | "prenom" | "dateNaissance" | "telephone" | "matricule">;

const digits = (value?: string | null) => (value ?? "").replace(/\s/g, "");

// Même règle que le serveur : même nom et même prénom, même écrits autrement ; si la date
// de naissance ou le téléphone sont connus des deux côtés, l'un des deux doit concorder.
function resembles(candidate: Candidate, existing: Similar) {
  if (!sameName(`${existing.prenom} ${existing.nom}`, `${candidate.prenom ?? ""} ${candidate.nom ?? ""}`)) return false;
  const sameDay = candidate.dateNaissance && existing.dateNaissance ? existing.dateNaissance.slice(0, 10) === candidate.dateNaissance.slice(0, 10) : null;
  const samePhone = digits(candidate.telephone) && digits(existing.telephone) ? digits(existing.telephone) === digits(candidate.telephone) : null;
  if (sameDay === null && samePhone === null) return true;
  return sameDay === true || samePhone === true;
}

/** Les personnes déjà connues qui ressemblent à celle qu'on est en train d'écrire. */
export async function similarPeople(candidate: Candidate): Promise<Similar[]> {
  const query = new URLSearchParams({ nom: candidate.nom ?? "", prenom: candidate.prenom ?? "" });
  if (candidate.dateNaissance) query.set("dateNaissance", candidate.dateNaissance);
  if (candidate.telephone) query.set("telephone", candidate.telephone);
  try {
    const found = await apiFetch<Similar[]>(`/personnes/doublons?${query}`, { skipCache: true });
    if (Array.isArray(found)) return found;
  } catch {
    // Hors ligne ou serveur absent : on cherche dans les personnes connues de l'appareil.
  }
  const local = await apiFetch<PersonPage>(`/personnes?page=1&limit=100&q=${encodeURIComponent(`${candidate.nom ?? ""} ${candidate.prenom ?? ""}`.trim())}`, { skipCache: true }).catch(() => null);
  return (local?.data ?? []).filter((person) => resembles(candidate, person)).slice(0, 5);
}
