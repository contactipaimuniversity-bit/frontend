"use client";

import { useState } from "react";
import { Plus, Printer, ScanLine } from "lucide-react";
import { Course, NoClassYet, useClassPicker } from "@/components/academic-classes-page";
import { ExtraLessonWindow, LessonWindow } from "@/components/lesson-window";
import { PeriodPicker } from "@/components/period-picker";
import { StaffScan } from "@/components/staff-scan";
import { ListItem, ListRows } from "@/components/student-rows";
import { Filters, LoadingBlock, Modal, PageActions, number, personName, useAction, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { Lesson, LessonDay, TeacherName, classNames, hasStarted, isNoted, lasting, lessonMarks, lessonsOf } from "@/lib/lessons";
import { tablePdf } from "@/lib/pdf-docs";
import { dayText, localDay } from "@/lib/periods";
import { printTask } from "@/lib/print-progress";
import { User, formatDate } from "@/lib/types";
import { de } from "@/lib/words";

// Les cours donnés : chaque jour, une ligne par cours. On touche la ligne pour
// dire si le professeur est venu et qui est absent.

export const dayPath = (day: string) => `/rh/pointage/enseignants?date=${day}`;

export function LessonsSection({ user, own, signal }: { user: User | null; own: boolean; signal: number }) {
  const [view, setView] = useKept<"jour" | "classe">("cours:vue", "jour");
  return (
    <>
      <div className="list-tools"><Filters label="Voir" value={view} onChange={setView} choices={[{ value: "jour", label: "Les cours du jour" }, { value: "classe", label: "Tous les cours d'une classe" }]} /></div>
      {view === "jour" ? <DayLessons user={user} own={own} signal={signal} /> : <ClassLessons user={user} own={own} signal={signal} />}
    </>
  );
}

function DayLessons({ user, own, signal }: { user: User | null; own: boolean; signal: number }) {
  const [day, setDay] = useKept("cours:jour", localDay());
  const [classId, setClassId] = useKept("cours:classe", "");
  const loaded = useLoad<LessonDay>(dayPath(day), signal);
  const [opened, setOpened] = useState<Lesson | null>(null);
  const [window, setWindow] = useState<"carte" | "autre" | null>(null);
  const canCall = hasAccess(user, "teaching", "edit");
  const canSign = !own && (canCall || hasAccess(user, "hr", "edit"));
  // Tant que le jour demandé se charge, on ne montre pas les cours du jour d'avant.
  const current = loaded.data && String(loaded.data.date).slice(0, 10) === day ? loaded.data : null;
  const all = current ? lessonsOf(day, current) : [];
  const classes = [...new Map(all.flatMap((lesson) => lesson.classes.map((item) => [item.classeId, item.classe] as const))).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true }));
  // Peu de cours : la liste se lit d'un coup d'œil, sans choisir une classe.
  const choosing = classes.length > 1 && all.length > 8;
  const chosen = choosing && classes.some(([id]) => id === classId) ? classId : "";
  const lessons = chosen ? all.filter((lesson) => lesson.classes.some((item) => item.classeId === chosen)) : all;
  const noted = lessons.filter(isNoted);
  const rest = lessons.filter((lesson) => !isNoted(lesson));
  const groups = [
    { title: "Appel à faire", items: rest.filter((lesson) => hasStarted(lesson)) },
    { title: "Plus tard aujourd'hui", items: rest.filter((lesson) => !hasStarted(lesson)) },
    { title: "Le professeur n'est pas venu", items: noted.filter((lesson) => lesson.state === "ABSENT") },
    { title: "Cours faits", items: noted.filter((lesson) => lesson.state !== "ABSENT") },
  ].filter((group) => group.items.length);
  const row = (lesson: Lesson): ListItem<Lesson> => ({
    key: lesson.key,
    name: `${lesson.start} à ${lesson.end} · ${lesson.subject}`,
    detail: [classNames(lesson), own || !lesson.teacher ? "" : personName(lesson.teacher), lesson.room ?? "", lesson.slotId ? "" : "En dehors de l'emploi du temps"].filter(Boolean).join(" · "),
    marks: own && lesson.state === "PRESENT" && !isNoted(lesson) ? [] : lessonMarks(lesson),
    row: lesson,
  });
  return (
    <>
      <PageActions>
        {canSign && <button type="button" className="secondary-button" onClick={() => setWindow("carte")}><ScanLine size={18} aria-hidden="true" /> Scanner une carte</button>}
        {canCall && <button type="button" className="secondary-button" onClick={() => setWindow("autre")}><Plus size={18} aria-hidden="true" /> Ajouter un autre cours</button>}
      </PageActions>
      <div className="list-tools">
        <PeriodPicker scale="jour" scales={["jour"]} day={day} onChange={(_, next) => setDay(next)} />
        {choosing && <select aria-label="Classe" value={chosen} onChange={(event) => setClassId(event.target.value)}><option value="">Toutes les classes</option>{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
      </div>
      {!current ? loaded.error ? <p className="notice warn">{loaded.error}</p> : <LoadingBlock lines={7} /> : !lessons.length ? (
        <div className="list-empty">
          <p>{own ? "Vous n'avez pas de cours ce jour-là." : "Aucun cours n'est prévu ce jour-là."}</p>
          {canCall && <button type="button" className="secondary-button" onClick={() => setWindow("autre")}>Ajouter un cours quand même</button>}
        </div>
      ) : groups.map((group) => (
        <section key={group.title} className="list-group">
          <h2>{group.title} <b>{group.items.length}</b></h2>
          <ListRows faces={false} onOpen={setOpened} items={group.items.map(row)} empty={null} />
        </section>
      ))}
      {opened && <LessonWindow lesson={opened} user={user} own={own} onClose={() => setOpened(null)} onSaved={loaded.reload} />}
      {window === "autre" && <ExtraLessonWindow day={day} user={user} onClose={() => setWindow(null)} onSaved={(date) => { setDay(date); loaded.reload(); }} />}
      {window === "carte" && <ScanWindow onClose={() => { setWindow(null); loaded.reload(); }} />}
    </>
  );
}

/** La carte d'un professeur : un passage à l'arrivée, un autre au départ. */
export function ScanWindow({ onClose }: { onClose: () => void }) {
  return (
    <Modal wide title="Scanner la carte d'un professeur" onClose={onClose}>
      <div className="entity-form">
        <p className="quiet-note">À l&apos;arrivée, puis au départ : ses heures de cours s&apos;écrivent toutes seules.</p>
        <StaffScan />
        <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>C&apos;est fini</button></div>
      </div>
    </Modal>
  );
}

// ---------- Ce qui a été fait dans une classe, depuis le début ----------

type Kept = { id: string; date: string; heureDebut: string; dureeMinutes: number; contenu: string; enseignant?: TeacherName | null; cours: { id: string; matiere: { nom: string } }; absences: unknown[]; _offline?: boolean };
const NOT_CALLED = "Cahier de textes à compléter";

function ClassLessons({ user, own, signal }: { user: User | null; own: boolean; signal: number }) {
  const classes = useClassPicker(signal);
  // Un professeur choisit parmi les classes où il enseigne.
  const mine = useLoad<Course[]>(own ? "/academique/cours" : null, signal);
  const [ownClass, setOwnClass] = useKept("cours:ma-classe", "");
  const choices = [...new Map((mine.data ?? []).map((course) => [course.classeId, course.classeNom])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true }));
  const chosen = own ? choices.find(([id]) => id === ownClass) ?? choices[0] : classes.selected ? [classes.selected.id, classes.selected.nom] as const : undefined;
  if (own && !mine.data) return mine.error ? <p className="notice warn">{mine.error}</p> : <LoadingBlock lines={7} />;
  if (own && !chosen) return <div className="list-empty"><p>Aucune matière ne vous est encore confiée. L&apos;administration de l&apos;école peut vous en donner une.</p></div>;
  if (!own && classes.error) return <p className="notice warn">{classes.error}</p>;
  if (!own && classes.loaded && !chosen) return <NoClassYet user={user} classes={classes} />;
  if (!chosen) return <LoadingBlock lines={7} />;
  const picker = own ? <select aria-label="Classe" value={chosen[0]} onChange={(event) => setOwnClass(event.target.value)}>{choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select> : classes.picker;
  return <ClassLog key={chosen[0]} classId={chosen[0]} className={chosen[1]} picker={picker} user={user} own={own} signal={signal} />;
}

function ClassLog({ classId, className, picker, user, own, signal }: { classId: string; className: string; picker: React.ReactNode; user: User | null; own: boolean; signal: number }) {
  const kept = useLoad<Kept[]>(`/scolarite/seances?classeId=${classId}`, signal);
  const courses = useLoad<Course[]>(`/academique/cours?classeId=${classId}`, signal);
  const [courseId, setCourseId] = useState("");
  const [opened, setOpened] = useState<Lesson | null>(null);
  const action = useAction();
  const rows = (kept.data ?? []).filter((item) => !courseId || item.cours.id === courseId);
  const course = courses.data?.find((item) => item.id === courseId);
  const months = [...new Set(rows.map((item) => item.date.slice(0, 7)))];
  const minutes = rows.reduce((sum, item) => sum + item.dureeMinutes, 0);
  // La fenêtre d'un cours est la même que dans la journée : on relit ce jour-là.
  const open = (item: Kept) => action.run(async () => {
    const date = item.date.slice(0, 10);
    const day = await apiFetch<LessonDay>(dayPath(date), { skipCache: true });
    const lesson = lessonsOf(date, day).find((candidate) => candidate.classes.some((one) => one.seanceId === item.id));
    if (!lesson) throw new Error("Ce cours n'est pas lisible avec votre compte.");
    setOpened(lesson);
  });
  const print = () => action.run(() => printTask("Préparation de la liste des cours…", () => tablePdf({
    title: "COURS FAITS",
    subtitle: `Classe ${className}${course ? ` · ${course.matiere.nom}` : ""} · ${lasting(minutes)} en ${rows.length} cours`,
    columns: [{ label: "Date", width: 24 }, { label: "Heure", width: 16 }, { label: "Durée", width: 18 }, { label: "Matière", width: 48 }, { label: "Professeur", width: 46 }, { label: "Ce qui a été fait", width: 97 }, { label: "Absents", width: 18, align: "right" }],
    rows: [...rows].reverse().map((item) => [formatDate(item.date), item.heureDebut, lasting(item.dureeMinutes), item.cours.matiere.nom, personName(item.enseignant), item.contenu === NOT_CALLED ? "" : item.contenu, item.absences.length || ""]),
    fileName: `cours-faits-${className.replace(/\s+/g, "-").toLowerCase()}.pdf`,
  })));
  const row = (item: Kept): ListItem<Kept> => ({
    key: item.id,
    name: `${dayText(item.date.slice(0, 10), { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (letter) => letter.toUpperCase())}, ${item.heureDebut} · ${item.cours.matiere.nom}`,
    detail: item.contenu === NOT_CALLED ? "Ce qui a été fait n'est pas encore écrit" : item.contenu,
    side: lasting(item.dureeMinutes),
    marks: item._offline ? [{ text: "Pas encore envoyé", tone: "wait" }] : item.contenu === NOT_CALLED ? [{ text: "Appel à faire", tone: "wait" }] : item.absences.length ? [{ text: item.absences.length > 1 ? `${item.absences.length} absents` : "1 absent", tone: "off" }] : [],
    row: item,
  });
  return (
    <>
      <PageActions>{rows.length > 0 && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void print()}><Printer size={18} aria-hidden="true" /> Imprimer</button>}</PageActions>
      <div className="list-tools">
        {picker}
        {(courses.data?.length ?? 0) > 1 && <select aria-label="Matière" value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Toutes les matières</option>{courses.data!.map((item) => <option key={item.id} value={item.id}>{item.matiere.nom}</option>)}</select>}
      </div>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {!kept.data ? kept.error ? <p className="notice warn">{kept.error}</p> : <LoadingBlock lines={7} /> : !rows.length ? (
        <div className="list-empty"><p>{course ? `Aucun cours ${de(course.matiere.nom)} n'est encore enregistré.` : `Aucun cours n'est encore enregistré pour ${className}.`}</p></div>
      ) : (
        <>
          <p className="quiet-note">{rows.length > 1 ? `${rows.length} cours faits` : "1 cours fait"}, {lasting(minutes)}{course?.matiere.volumeHoraire ? ` sur ${number(course.matiere.volumeHoraire)} h prévues` : ""}.</p>
          {months.map((month) => (
            <section key={month} className="list-group">
              <h2>{dayText(`${month}-01`, { month: "long", year: "numeric" }).replace(/^./, (letter) => letter.toUpperCase())}</h2>
              <ListRows faces={false} onOpen={(item) => void open(item)} items={rows.filter((item) => item.date.startsWith(month)).map(row)} empty={null} />
            </section>
          ))}
        </>
      )}
      {opened && <LessonWindow lesson={opened} user={user} own={own} onClose={() => setOpened(null)} onSaved={kept.reload} />}
    </>
  );
}
