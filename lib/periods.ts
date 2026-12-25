// Les dates telles qu'on les choisit partout : un jour, une semaine, un mois,
// une année, puis « avant » et « après ».

export type Scale = "jour" | "semaine" | "mois" | "annee";
export const SCALE_LABELS: Record<Scale, string> = { jour: "Jour", semaine: "Semaine", mois: "Mois", annee: "Année" };

const pad = (value: number) => String(value).padStart(2, "0");
/** Le jour en heure locale, écrit AAAA-MM-JJ. */
export const localDay = (value: Date | string = new Date()) => {
  const date = typeof value === "string" ? new Date(value) : value;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
const at = (day: string) => new Date(`${day}T12:00:00`);
/** Une date en toutes lettres : « 24 décembre 2026 », « 1er janvier 2027 ». */
export const dayText = (day: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) =>
  new Intl.DateTimeFormat("fr-FR", options).format(at(day)).replace(/(^|\s)1(?=\s\p{L})/u, "$11er");

export type Period = { debut: string; fin: string; label: string };

const yearOf = (years: Period[], day: string) => years.find((year) => day >= year.debut && day <= year.fin);

/** La période qui contient le jour choisi : la semaine va du lundi au dimanche. `years` : les années de budget, quand elles ne suivent pas le calendrier. */
export function periodOf(scale: Scale, day: string, years: Period[] = []): Period {
  const own = scale === "annee" ? yearOf(years, day) : undefined;
  if (own) return own;
  const date = at(day);
  if (scale === "jour") return { debut: day, fin: day, label: dayText(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) };
  if (scale === "semaine") {
    const monday = new Date(date);
    monday.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const [debut, fin] = [localDay(monday), localDay(sunday)];
    return { debut, fin, label: `Du ${dayText(debut, { day: "numeric", month: "long" })} au ${dayText(fin)}` };
  }
  if (scale === "mois") return { debut: `${day.slice(0, 7)}-01`, fin: localDay(new Date(date.getFullYear(), date.getMonth() + 1, 0)), label: dayText(day, { month: "long", year: "numeric" }) };
  return { debut: `${day.slice(0, 4)}-01-01`, fin: `${day.slice(0, 4)}-12-31`, label: `Année ${day.slice(0, 4)}` };
}

/** Le même jour, une période avant ou après. */
export function stepPeriod(scale: Scale, day: string, by: number, years: Period[] = []) {
  const own = scale === "annee" ? yearOf(years, day) : undefined;
  const date = at(own ? (by < 0 ? own.debut : own.fin) : day);
  if (scale === "mois") return localDay(new Date(date.getFullYear(), date.getMonth() + by, 1));
  if (scale === "annee" && !own) return `${date.getFullYear() + by}-01-01`;
  date.setDate(date.getDate() + (scale === "semaine" ? 7 : 1) * by);
  return localDay(date);
}

/** « Aujourd'hui », « Ce mois-ci » : le nom courant de la période en cours. */
export const currentName = (scale: Scale) => ({ jour: "Aujourd'hui", semaine: "Cette semaine", mois: "Ce mois-ci", annee: "Cette année" })[scale];
