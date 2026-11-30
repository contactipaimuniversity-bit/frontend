// Villes proposées à la saisie ; une autre ville ou un village peut toujours s'écrire.
export const CITIES = ["Brazzaville", "Pointe-Noire", "Dolisie", "Nkayi", "Ouesso", "Owando", "Impfondo", "Madingou", "Sibiti", "Mossendjo", "Kinkala", "Djambala", "Ewo", "Oyo", "Gamboma", "Makoua"];
// L'université est à Brazzaville : une fiche sans ville y est rattachée.
const DEFAULT_CITY = "Brazzaville";

const key = (city: string) => city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, " ").trim().toUpperCase();

/** La ville d'une personne : « POINTE NOIRE » et « pointe-noire » sont la même. */
export function cityOf(city: string | null | undefined): string {
  const wanted = key(city ?? "");
  if (!wanted) return DEFAULT_CITY;
  return CITIES.find((item) => key(item) === wanted) ?? (city as string).trim();
}

/** Les villes d'une liste, pour le choix : Brazzaville et Pointe-Noire d'abord. */
export function citiesOf(people: Array<{ ville?: string | null }>): string[] {
  const rank = (city: string) => (CITIES.indexOf(city) + 1 || CITIES.length + 1);
  return [...new Set(people.map((person) => cityOf(person.ville)))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "fr"));
}
