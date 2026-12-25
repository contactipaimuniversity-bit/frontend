import { localDay } from "./periods";
import type { Remark } from "./students";

// Les cours d'une journée : ce qui était prévu à l'emploi du temps, ce qui a eu
// lieu, et l'appel de chaque classe.

export type TeacherName = { id: string; nom: string; prenom: string; matricule?: string | null };
/** Un cours commun a une ligne par classe : chacune a son appel. */
export type ClassLesson = { coursId: string; classeId: string; classe: string; seanceId: string | null; appelFait: boolean; absents: number; _offline?: boolean };
type State = "PRESENT" | "ABSENT" | "A_POINTER";
type Kept = { id: string; dureeMinutes: number; cahierRempli: boolean; heureArrivee: string | null; heureDepart: string | null; retardMinutes: number; departAnticipeMinutes: number };
export type PlannedLesson = {
  creneauId: string;
  heureDebut: string;
  heureFin: string;
  classe: string;
  commun: boolean;
  parClasse: ClassLesson[];
  matiere: string;
  salle: string | null;
  enseignant: TeacherName | null;
  etat: State;
  /** La paie de ce mois est faite pour ce professeur : ses heures ne changent plus. */
  heuresFigees?: boolean;
  seance: Kept | null;
  absence: { id: string; justifiee: boolean; motif?: string | null } | null;
};
export type ExtraLesson = { id: string; coursId: string; classeId: string; heureDebut: string; dureeMinutes: number; heuresFigees?: boolean; appelFait: boolean; absents: number; classe: string; matiere: string; enseignant: TeacherName | null; _offline?: boolean };
export type LessonDay = {
  date: string;
  /** Un compte de professeur : il ne voit que ses propres cours. */
  seulementLesSiens: boolean;
  synthese: { creneaux: number; presents: number; absents: number; aPointer: number };
  lignes: PlannedLesson[];
  exceptionnelles: ExtraLesson[];
};

/** Un cours, tel que l'écran et sa fenêtre le montrent. */
export type Lesson = {
  key: string;
  date: string;
  start: string;
  end: string;
  subject: string;
  room: string | null;
  teacher: TeacherName | null;
  /** Vide pour un cours donné en dehors de l'emploi du temps. */
  slotId: string | null;
  state: State;
  /** La paie est faite : l'appel se corrige encore, pas les heures. */
  paid: boolean;
  kept: Kept | null;
  absence: PlannedLesson["absence"];
  classes: ClassLesson[];
};

export const minutesOf = (hour: string) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
export const hourAt = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
/** « 2 h », « 1 h 30 », « 45 min ». */
export const lasting = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}`);

export const plannedLesson = (date: string, line: PlannedLesson): Lesson => ({
  key: `${line.creneauId}@${date}`, date, start: line.heureDebut, end: line.heureFin, subject: line.matiere, room: line.salle, teacher: line.enseignant,
  slotId: line.creneauId, state: line.etat, paid: Boolean(line.heuresFigees), kept: line.seance, absence: line.absence, classes: line.parClasse,
});
export const extraLesson = (date: string, line: ExtraLesson): Lesson => ({
  key: line.id, date, start: line.heureDebut, end: hourAt(Math.min(24 * 60 - 1, minutesOf(line.heureDebut) + line.dureeMinutes)), subject: line.matiere, room: null, teacher: line.enseignant,
  slotId: null, state: "PRESENT", paid: Boolean(line.heuresFigees), kept: null, absence: null,
  classes: [{ coursId: line.coursId, classeId: line.classeId, classe: line.classe, seanceId: line.id, appelFait: line.appelFait, absents: line.absents, _offline: line._offline }],
});
export const lessonsOf = (date: string, day: LessonDay): Lesson[] =>
  [...day.lignes.map((line) => plannedLesson(date, line)), ...day.exceptionnelles.map((line) => extraLesson(date, line))].sort((a, b) => a.start.localeCompare(b.start) || a.classes[0].classe.localeCompare(b.classes[0].classe, "fr"));

export const classNames = (lesson: Lesson) => lesson.classes.map((item) => item.classe).join(", ");
/** Rien ne reste à faire : le professeur est venu et l'appel est fait, ou il n'est pas venu. */
export const isNoted = (lesson: Lesson) => lesson.state === "ABSENT" || (lesson.state === "PRESENT" && lesson.classes.every((item) => item.appelFait));
export const hasStarted = (lesson: Lesson, now = new Date()) => lesson.date < localDay(now) || (lesson.date === localDay(now) && minutesOf(lesson.start) <= now.getHours() * 60 + now.getMinutes());

export function lessonMarks(lesson: Lesson): Remark[] {
  const marks: Remark[] = [];
  if (lesson.classes.some((item) => item._offline)) marks.push({ text: "Pas encore envoyé", tone: "wait" });
  if (lesson.state === "ABSENT") marks.push(lesson.absence?.justifiee ? { text: "Avec excuse", tone: "off" } : { text: "Sans excuse", tone: "bad" });
  else if (isNoted(lesson)) {
    const absent = lesson.classes.reduce((sum, item) => sum + item.absents, 0);
    marks.push(absent ? { text: absent > 1 ? `${absent} absents` : "1 absent", tone: "off" } : { text: "Personne d'absent", tone: "ok" });
  } else if (!lesson.teacher) marks.push({ text: "Pas de professeur", tone: "bad" });
  else if (lesson.state === "PRESENT") marks.push({ text: "Le professeur est venu", tone: "off" });
  return marks;
}

// ---------- Sans internet ----------

type StoredSlot = { id: string; jour: number; heureDebut: string; heureFin: string; regroupement?: string | null; classeNom: string; salle?: { nom: string } | null; cours: { id: string; classeId?: string; matiere: { nom: string }; enseignant?: TeacherName | null } };
export type WaitingLesson = { id: string; coursId: string; date: string; heureDebut: string; dureeMinutes: number; horsCreneau: boolean; absents: number };
export type StoredCourse = { id: string; classeId: string; classeNom: string; matiere: { nom: string }; enseignant?: TeacherName | null };

/** Les cours d'un jour, retrouvés dans les emplois du temps déjà téléchargés. */
export function dayFromSlots(date: string, slots: StoredSlot[]): LessonDay {
  const weekday = new Date(`${date}T12:00:00`).getDay();
  const groups = new Map<string, StoredSlot[]>();
  for (const slot of new Map(slots.map((item) => [item.id, item])).values()) {
    if (slot.jour !== weekday) continue;
    const key = slot.regroupement ?? slot.id;
    groups.set(key, [...(groups.get(key) ?? []), slot]);
  }
  const lignes = [...groups.values()].map((group): PlannedLesson => ({
    creneauId: group[0].id,
    heureDebut: group[0].heureDebut,
    heureFin: group[0].heureFin,
    classe: group.map((slot) => slot.classeNom).join(" · "),
    commun: group.length > 1,
    parClasse: group.map((slot) => ({ coursId: slot.cours.id, classeId: slot.cours.classeId ?? "", classe: slot.classeNom, seanceId: null, appelFait: false, absents: 0 })),
    matiere: group[0].cours.matiere.nom,
    salle: group[0].salle?.nom ?? null,
    enseignant: group[0].cours.enseignant ?? null,
    etat: "A_POINTER",
    seance: null,
    absence: null,
  }));
  return { date, seulementLesSiens: false, synthese: { creneaux: lignes.length, presents: 0, absents: 0, aPointer: lignes.length }, lignes, exceptionnelles: [] };
}

/** Les cours notés sur cet appareil et pas encore envoyés se voient déjà dans la journée. */
export function mergeLessons(day: LessonDay, waiting: WaitingLesson[], courses: StoredCourse[]): LessonDay {
  const left = [...waiting];
  const lignes = day.lignes.map((line) => {
    const parClasse = line.parClasse.map((item) => {
      const index = left.findIndex((lesson) => lesson.coursId === item.coursId && lesson.heureDebut === line.heureDebut);
      if (index < 0) return item;
      const [lesson] = left.splice(index, 1);
      return { ...item, seanceId: item.seanceId ?? lesson.id, appelFait: true, absents: lesson.absents, _offline: true };
    });
    return parClasse.some((item) => item._offline) ? { ...line, parClasse, etat: "PRESENT" as const, absence: null } : line;
  });
  const extra = left.flatMap((lesson): ExtraLesson[] => {
    const course = courses.find((item) => item.id === lesson.coursId);
    if (!course || day.exceptionnelles.some((item) => item.id === lesson.id)) return [];
    return [{ id: lesson.id, coursId: course.id, classeId: course.classeId, heureDebut: lesson.heureDebut, dureeMinutes: lesson.dureeMinutes, appelFait: true, absents: lesson.absents, classe: course.classeNom, matiere: course.matiere.nom, enseignant: course.enseignant ?? null, _offline: true }];
  });
  return { ...day, lignes, exceptionnelles: [...day.exceptionnelles, ...extra] };
}
