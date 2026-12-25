/** Le petit mot juste devant un nom : « de Jordan », « d'Alice », « d'octobre ». */
export const de = (name: string) => (/^(?:[aeiouàâäéèêëîïôöùûüœæ]|yv)/i.test(name.trim()) ? `d'${name}` : `de ${name}`);

/** L'heure comme on la dit : « 9 h », « 13 h 54 ». */
export const hourText = (value: string | number | Date) => {
  const date = new Date(value);
  const minutes = date.getMinutes();
  return `${date.getHours()}\u00a0h${minutes ? `\u00a0${String(minutes).padStart(2, "0")}` : ""}`;
};

/** Un jour et son heure : « mardi 29 décembre à 9 h ». */
export const momentText = (value: string | number | Date, day: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) =>
  `${new Date(value).toLocaleDateString("fr-FR", day)} à ${hourText(value)}`;

const LOCAL_NUMBER = /(^|[^\d+])(?:(?:\+|00)\s?242[\s.-]?)?(0\d(?:[\s.-]?\d){7})(?!\d)/g;
/** Un numéro de téléphone comme on le dicte : « 06 611 22 33 ». Celui d'un autre pays reste tel qu'il a été écrit. */
export const phoneText = (value?: string | null) =>
  (value ?? "").trim()
    .replace(LOCAL_NUMBER, (_, before: string, number: string) => before + number.replace(/\D/g, "").replace(/(\d\d)(\d{3})(\d\d)(\d\d)/, "$1\u00a0$2\u00a0$3\u00a0$4"))
    .replace(/(\d)\s*\/\s*(?=\d)/g, "$1 / ");

/** « Pièces à apporter » donne « pieces-a-apporter » : un nom de fichier que tout ordinateur accepte. */
export const fileSlug = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
