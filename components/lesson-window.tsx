"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ScanLine } from "lucide-react";
import { AbsentPicker } from "@/components/absent-picker";
import type { Course } from "@/components/academic-classes-page";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { TeacherSelect, useTeachers } from "@/components/teacher-select";
import { FormActions, LoadingBlock, Modal, PillChoice, messageOf, personName, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { Lesson, TeacherName, classNames, hourAt, lasting, minutesOf } from "@/lib/lessons";
import { dayText, localDay } from "@/lib/periods";
import { scanAddress } from "@/lib/teacher-space";
import { User } from "@/lib/types";
import { de } from "@/lib/words";

// Un cours, du début à la fin : le professeur est-il venu, qui est absent, et ce
// qui a été fait. Tout se note, se lit et se corrige dans cette fenêtre.

type Enrolled = { id: string; statut: string; personne: { nom: string; prenom: string } };
type Session = {
  id: string;
  dureeMinutes: number;
  contenu: string;
  saisieParNom: string;
  absences: Array<{ id: string; inscriptionId: string; justifiee: boolean; motif?: string | null; inscription: Enrolled }>;
  retards?: Array<{ inscriptionId: string; minutes: number; inscription: Enrolled }>;
};
type Roll = { classId: string; name: string; people: Array<{ id: string; name: string }> };

/** Plusieurs lectures d'un coup : un cours commun a la liste de chacune de ses classes. */
function useLoadAll<T>(paths: string[]) {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const key = paths.join("|");
  useEffect(() => {
    let active = true;
    Promise.all(key.split("|").filter(Boolean).map((path) => apiFetch<T>(path)))
      .then((value) => { if (active) { setData(value); setError(""); } })
      .catch((failure) => { if (active) setError(messageOf(failure, "Données indisponibles.")); });
    return () => { active = false; };
  }, [key, version]);
  return { data, error, reload: () => setVersion((current) => current + 1) };
}

const rollOf = (classId: string, name: string, detail: { inscriptions: Enrolled[] }): Roll => ({
  classId, name,
  people: detail.inscriptions.filter((item) => item.statut !== "ABANDONNEE").map((item) => ({ id: item.id, name: personName(item.personne) })).sort((a, b) => a.name.localeCompare(b.name, "fr")),
});
const longDate = (day: string) => dayText(day, { weekday: "long", day: "numeric", month: "long" });
const LESSONS = "/scolarite/seances";
const PRESENCE = "/rh/pointage/enseignants";

export function LessonWindow({ lesson, user, own, onClose, onSaved }: { lesson: Lesson; user: User | null; /** Un professeur note seulement ses propres cours. */ own: boolean; onClose: () => void; onSaved: () => void }) {
  const canCall = hasAccess(user, "teaching", "edit");
  const canSign = !own && Boolean(lesson.slotId) && (canCall || hasAccess(user, "hr", "edit"));
  const waiting = lesson.classes.some((item) => item._offline);
  const done = lesson.state === "PRESENT" && lesson.classes.every((item) => item.appelFait);
  const [editing, setEditing] = useState(!done && (canCall || (canSign && !paidHours(lesson))));
  const students = useLoadAll<{ inscriptions: Enrolled[] }>(canCall && !waiting ? lesson.classes.map((item) => `/academique/classes/${item.classeId}`) : []);
  const recorded = lesson.classes.filter((item) => item.seanceId && item.appelFait && !item._offline);
  const lists = useLoadAll<Session[]>(recorded.map((item) => `${LESSONS}?classeId=${item.classeId}&du=${lesson.date}&au=${lesson.date}`));
  const sessions = (lists.data ?? []).flat().filter((session) => recorded.some((item) => item.seanceId === session.id));
  const about = <p className="quiet-note">{classNames(lesson)} · {longDate(lesson.date)}, {lesson.start} à {lesson.end}{lesson.teacher ? ` · ${personName(lesson.teacher)}` : ""}{lesson.room ? ` · ${lesson.room}` : ""}</p>;
  const saved = () => { onSaved(); onClose(); };
  const failed = students.error || lists.error;
  return (
    <Modal title={lesson.subject} wide={editing && canCall} onClose={onClose} onBack={editing && done ? () => setEditing(false) : undefined}>
      {waiting ? (
        <div className="entity-form">{about}<p className="notice">L&apos;appel est gardé sur cet appareil. Il partira tout seul au retour d&apos;internet.</p></div>
      ) : failed ? (
        <div className="entity-form">{about}<p className="notice warn">{failed}</p></div>
      ) : !students.data || !lists.data ? <LoadingBlock lines={7} /> : editing ? (
        <LessonForm lesson={lesson} about={about} sessions={sessions} rolls={students.data.map((detail, index) => rollOf(lesson.classes[index].classeId, lesson.classes[index].classe, detail))} user={user} own={own} canCall={canCall} canSign={canSign} onCancel={() => (done ? setEditing(false) : onClose())} onSaved={saved} />
      ) : (
        <LessonView lesson={lesson} about={about} sessions={sessions} canCall={canCall} canSign={canSign} onCorrect={() => setEditing(true)} onChanged={() => { lists.reload(); onSaved(); }} onErased={saved} />
      )}
    </Modal>
  );
}

/** Tout ce qui est écrit sur ce cours est effacé : l'appel est à refaire. */
async function erase(lesson: Lesson) {
  const called = lesson.classes.some((item) => item.appelFait);
  if (!(await askConfirm({ title: called ? "Effacer l'appel ?" : "Effacer cette réponse ?", message: called ? "Les absents et ce qui a été fait seront perdus. L'appel sera à refaire." : "On ne saura plus si le professeur est venu.", confirmLabel: "Effacer", danger: true }))) return false;
  if (called) for (const item of lesson.classes) { if (item.seanceId) await send(`${LESSONS}/${item.seanceId}`, "DELETE", undefined, true); }
  else await send(`${PRESENCE}/${lesson.slotId}?date=${lesson.date}`, "DELETE", undefined, true);
  return true;
}

/** Des heures déjà comptées par la paie : elles ne s'effacent plus et ne changent plus. */
const paidHours = (lesson: Lesson) => lesson.paid && lesson.state === "PRESENT";

// ---------- Un cours déjà noté ----------

function LessonView({ lesson, about, sessions, canCall, canSign, onCorrect, onChanged, onErased }: { lesson: Lesson; about: React.ReactNode; sessions: Session[]; canCall: boolean; canSign: boolean; onCorrect: () => void; onChanged: () => void; onErased: () => void }) {
  const action = useAction();
  const absences = sessions.flatMap((session) => session.absences);
  const late = sessions.flatMap((session) => session.retards ?? []);
  const contents = [...new Set(sessions.map((session) => session.contenu))];
  const excuse = async (absence: Session["absences"][number]) => {
    const motif = absence.justifiee ? null : await askReason({ title: `L'excuse ${de(personName(absence.inscription.personne))}`, confirmLabel: "Enregistrer l'excuse", reason: { label: "Son excuse", minLength: 3, placeholder: "Maladie, convocation…" } });
    if (!absence.justifiee && !motif) return;
    void action.run(async () => { await send(`/scolarite/absences/${absence.id}`, "PATCH", { justifiee: !absence.justifiee, motif }, true); onChanged(); });
  };
  return (
    <div className="entity-form">
      {about}
      {lesson.state === "ABSENT" ? <p className="notice">Le professeur n&apos;est pas venu{lesson.absence?.justifiee ? ` : ${lesson.absence.motif}` : ", sans excuse"}.</p> : lesson.state === "A_POINTER" ? <p className="notice">L&apos;appel n&apos;est pas encore fait.</p> : !sessions.length ? <p className="notice">Le professeur est venu. L&apos;appel n&apos;est pas encore fait.</p> : (
        <>
          <dl className="facts">
            <div><dt>Ce qui a été fait</dt><dd>{contents.join(" ")}</dd></div>
            {(lesson.kept?.retardMinutes || lesson.kept?.departAnticipeMinutes) ? <div><dt>Heures du professeur</dt><dd>{lesson.kept.heureArrivee} à {lesson.kept.heureDepart}, soit {lasting(lesson.kept.dureeMinutes)} de cours</dd></div> : null}
            {late.length > 0 && <div><dt>En retard</dt><dd>{late.map((item) => `${personName(item.inscription.personne)} (${item.minutes} min)`).join(", ")}</dd></div>}
          </dl>
          <div className="field">
            <span className="field-label">{absences.length > 1 ? `${absences.length} absents` : absences.length ? "1 absent" : "Absents"}</span>
            {absences.length ? (
              <ul className="absent-lines">
                {absences.map((absence) => (
                  <li key={absence.id}><span><strong>{personName(absence.inscription.personne)}</strong>{absence.justifiee && <small>Excuse : {absence.motif}</small>}</span>{canCall && <button type="button" className="link-button" disabled={action.busy} onClick={() => void excuse(absence)}>{absence.justifiee ? "Retirer l'excuse" : "Noter son excuse"}</button>}</li>
                ))}
              </ul>
            ) : <p className="quiet-note">Personne n&apos;était absent.</p>}
          </div>
        </>
      )}
      {(canCall || (canSign && !lesson.classes.some((item) => item.appelFait))) && lesson.state !== "A_POINTER" && !paidHours(lesson) && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void action.run(async () => { if (await erase(lesson)) { toast("C'est effacé."); onErased(); } })}>Effacer ce cours</button></div>}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {canCall && <div className="form-actions"><button type="button" className="primary-button compact" onClick={onCorrect}>Corriger</button></div>}
    </div>
  );
}

// ---------- Noter un cours ----------

function LessonForm({ lesson, about, sessions, rolls, user, own, canCall, canSign, onCancel, onSaved }: { lesson: Lesson; about: React.ReactNode; sessions: Session[]; rolls: Roll[]; user: User | null; own: boolean; canCall: boolean; canSign: boolean; onCancel: () => void; onSaved: () => void }) {
  const planned = { from: lesson.kept?.heureArrivee ?? lesson.start, to: lesson.kept?.heureDepart ?? lesson.end };
  const [came, setCame] = useState<"oui" | "non">(lesson.state === "ABSENT" ? "non" : "oui");
  const [excuse, setExcuse] = useState(lesson.absence?.motif ?? "");
  const [later, setLater] = useState(!canCall);
  const [content, setContent] = useState(sessions[0]?.contenu ?? "");
  const [absent, setAbsent] = useState<Set<string>>(() => new Set(sessions.flatMap((session) => session.absences.map((absence) => absence.inscriptionId))));
  const [hours, setHours] = useState(planned);
  const [showHours, setShowHours] = useState(planned.from !== lesson.start || planned.to !== lesson.end);
  const [end, setEnd] = useState(lesson.end);
  const [teacher, setTeacher] = useState<TeacherName | null>(lesson.teacher);
  const action = useAction();
  const presence = () => send(`${PRESENCE}/presence`, "POST", { creneauId: lesson.slotId, date: lesson.date, heureArrivee: hours.from, heureDepart: hours.to }, true);
  const called = lesson.classes.some((item) => item.appelFait);
  const recorded = lesson.state !== "A_POINTER";
  const fixed = paidHours(lesson);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      if (came === "non") {
        if (lesson.state === "PRESENT" && !(await erase(lesson))) return;
        await send(`${PRESENCE}/absence`, "POST", { creneauId: lesson.slotId, date: lesson.date, justifiee: Boolean(excuse.trim()), motif: excuse.trim() }, true);
        toast("C'est noté : le professeur n'est pas venu.");
        return onSaved();
      }
      if (later) {
        await presence();
        toast("C'est noté : le professeur est venu.");
        return onSaved();
      }
      let waiting = false;
      // La paie de ce mois est faite : sa présence d'abord, ses heures iront dans la prochaine paie.
      const late = lesson.paid && !fixed && canSign && Boolean(lesson.slotId);
      if (late) await presence();
      for (const item of lesson.classes) {
        const people = rolls.find((roll) => roll.classId === item.classeId)?.people ?? [];
        const before = sessions.find((session) => session.id === item.seanceId);
        // Une excuse déjà notée reste attachée à l'étudiant.
        const absents = people.filter((person) => absent.has(person.id)).map((person) => {
          const known = before?.absences.find((absence) => absence.inscriptionId === person.id);
          return { inscriptionId: person.id, justifiee: known?.justifiee ?? false, motif: known?.motif ?? null };
        });
        const length = Math.max(30, minutesOf(lesson.slotId ? lesson.end : end) - minutesOf(lesson.start));
        if (before) {
          const retards = (before.retards ?? []).filter((late) => !absent.has(late.inscriptionId)).map((late) => ({ inscriptionId: late.inscriptionId, minutes: late.minutes }));
          await send(`${LESSONS}/${before.id}`, "PATCH", { contenu: content, absents, retards, ...(lesson.slotId ? {} : { dureeMinutes: length }) }, true);
        } else {
          const saved = await send<{ _offline?: boolean }>(LESSONS, "POST", { coursId: item.coursId, date: lesson.date, heureDebut: lesson.start, dureeMinutes: length, contenu: content, horsCreneau: !lesson.slotId, absents }, true);
          waiting ||= Boolean(saved._offline);
        }
      }
      if (canSign && !late && !waiting && (hours.from !== planned.from || hours.to !== planned.to)) await presence();
      if (!waiting) toast("Cours enregistré.");
      onSaved();
    });
  };
  if (lesson.paid && !recorded && !canSign) return <div className="entity-form">{about}<p className="notice warn">La paie de ce mois est déjà faite pour ce professeur. L&apos;administration doit noter qu&apos;il est venu : l&apos;appel se fera ensuite ici.</p></div>;
  if (!teacher) return <div className="entity-form">{about}<MissingTeacher courseId={lesson.classes[0].coursId} user={user} onChosen={setTeacher} /></div>;
  return (
    <form className="entity-form" onSubmit={submit}>
      {about}
      {canSign && !fixed && <PillChoice label="Le professeur est-il venu ?" value={came} onChange={setCame} choices={[{ value: "oui", label: "Oui" }, { value: "non", label: "Non" }]} />}
      {came === "non" ? (
        <label>Son excuse, s&apos;il y en a une (facultatif)<input minLength={3} maxLength={300} autoComplete="off" placeholder="Maladie, mission…" value={excuse} onChange={(event) => setExcuse(event.target.value)} /></label>
      ) : (
        <>
          {canCall && canSign && !called && <label className="check-line"><input type="checkbox" checked={later} onChange={(event) => setLater(event.target.checked)} /><span>L&apos;appel sera fait plus tard</span></label>}
          {!later && <RollCall content={content} onContent={setContent} rolls={rolls} absent={absent} onAbsent={setAbsent} scan={own && !called && lesson.slotId && lesson.date === localDay() ? scanAddress(lesson.slotId) : undefined} />}
          {!lesson.slotId && !fixed && <label>Heure de fin<input required type="time" min={lesson.start} value={end} onChange={(event) => setEnd(event.target.value)} /></label>}
          {canSign && !fixed && (showHours ? (
            <div className="field">
              <span className="field-label">Heures du professeur</span>
              <div className="form-grid">
                <label>Arrivée<input required type="time" value={hours.from} onChange={(event) => setHours({ ...hours, from: event.target.value })} /></label>
                <label>Départ<input required type="time" min={hours.from} value={hours.to} onChange={(event) => setHours({ ...hours, to: event.target.value })} /></label>
              </div>
            </div>
          ) : <button type="button" className="link-button" onClick={() => setShowHours(true)}>Le professeur est arrivé en retard ou parti plus tôt ?</button>)}
        </>
      )}
      {recorded && !fixed && (canCall || !called) && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void action.run(async () => { if (await erase(lesson)) { toast("C'est effacé."); onSaved(); } })}>Effacer ce qui est noté</button></div>}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <FormActions busy={action.busy} label={came === "non" ? "Noter son absence" : later ? "Noter sa présence" : "Enregistrer le cours"} onCancel={onCancel} />
    </form>
  );
}

/** Ce qui a été fait, puis les absents. */
function RollCall({ content, onContent, rolls, absent, onAbsent, scan }: { content: string; onContent: (value: string) => void; rolls: Roll[]; absent: Set<string>; onAbsent: (value: Set<string>) => void; /** Un professeur, pendant son cours : l'appel avec les cartes. */ scan?: string }) {
  const total = rolls.reduce((sum, roll) => sum + roll.people.length, 0);
  const away = rolls.reduce((sum, roll) => sum + roll.people.filter((person) => absent.has(person.id)).length, 0);
  return (
    <>
      <label>Ce qui a été fait<textarea required minLength={5} maxLength={2000} rows={2} placeholder="Chapitre 2, exercices 1 à 4…" value={content} onChange={(event) => onContent(event.target.value)} /></label>
      {total > 0 ? (
        <div className="field">
          <span className="field-label">Qui est absent ? <b>{away ? `${away} sur ${total}` : "Personne pour l'instant"}</b></span>
          {scan && <Link className="link-button" href={scan}><ScanLine size={18} aria-hidden="true" /> Scanner les cartes à la place</Link>}
          <AbsentPicker groups={rolls.filter((roll) => roll.people.length).map((roll) => ({ key: roll.classId, title: rolls.length > 1 ? roll.name : undefined, people: roll.people }))} absent={absent} onChange={onAbsent} />
        </div>
      ) : <p className="quiet-note">Il n&apos;y a pas encore d&apos;étudiant dans cette classe : pas d&apos;appel à faire.</p>}
    </>
  );
}

/** Pas de professeur : on le choisit ici, puis on continue. */
function MissingTeacher({ courseId, user, onChosen }: { courseId: string; user: User | null; onChosen: (teacher: TeacherName) => void }) {
  const canAssign = hasAccess(user, "academics", "edit");
  const teachers = useTeachers(canAssign);
  return (
    <>
      <p className="notice warn">Cette matière n&apos;a pas encore de professeur.{canAssign ? "" : " L'administration de l'école doit d'abord le choisir."}</p>
      {canAssign && <div className="field"><span className="field-label">Qui donne ce cours ?</span><TeacherSelect courseId={courseId} teachers={teachers.list} label="Qui donne ce cours ?" onChosen={onChosen} /></div>}
      {teachers.error && <p className="form-error" role="alert">{teachers.error}</p>}
    </>
  );
}

// ---------- Un cours donné en dehors de l'emploi du temps ----------

export function ExtraLessonWindow({ day, user, onClose, onSaved }: { day: string; user: User | null; onClose: () => void; onSaved: (day: string) => void }) {
  const courses = useLoad<Course[]>("/academique/cours");
  const [classId, setClassId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [date, setDate] = useState(day);
  const [hours, setHours] = useState({ from: "08:00", to: "10:00" });
  const [content, setContent] = useState("");
  const [absent, setAbsent] = useState<Set<string>>(new Set());
  const [assigned, setAssigned] = useState<string[]>([]);
  const students = useLoad<{ inscriptions: Enrolled[] }>(classId ? `/academique/classes/${classId}` : null);
  const action = useAction();
  const all = courses.data ?? [];
  const classes = [...new Map(all.map((item) => [item.classeId, item.classeNom])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true }));
  const course = all.find((item) => item.id === courseId);
  const ready = course && (course.enseignantId || assigned.includes(course.id));
  const length = Math.max(30, minutesOf(hours.to) - minutesOf(hours.from));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    void action.run(async () => {
      const saved = await send<{ _offline?: boolean }>(LESSONS, "POST", { coursId: courseId, date, heureDebut: hours.from, dureeMinutes: length, contenu: content, horsCreneau: true, absents: [...absent].map((inscriptionId) => ({ inscriptionId })) }, true);
      if (!saved._offline) toast("Cours enregistré.");
      onSaved(date);
      onClose();
    });
  };
  return (
    <Modal wide title="Un cours en dehors de l'emploi du temps" onClose={onClose}>
      {!courses.data ? courses.error ? <p className="notice warn">{courses.error}</p> : <LoadingBlock lines={6} /> : (
        <form className="entity-form" onSubmit={submit}>
          <p className="quiet-note">Pour un rattrapage ou un cours déplacé.</p>
          <div className="form-grid">
            <label>Classe<select required value={classId} onChange={(event) => { setClassId(event.target.value); setCourseId(""); setAbsent(new Set()); }}><option value="">Choisir la classe</option>{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
            <label>Matière<select required disabled={!classId} value={courseId} onChange={(event) => setCourseId(event.target.value)}><option value="">Choisir la matière</option>{all.filter((item) => item.classeId === classId).map((item) => <option key={item.id} value={item.id}>{item.matiere.nom}{item.enseignant ? ` (${personName(item.enseignant)})` : ""}</option>)}</select></label>
          </div>
          {course && !ready && <MissingTeacher courseId={course.id} user={user} onChosen={() => { setAssigned([...assigned, course.id]); courses.reload(); }} />}
          <div className="form-grid three">
            <label>Date<input required type="date" max={localDay()} value={date} onChange={(event) => setDate(event.target.value)} /></label>
            <label>Début<input required type="time" value={hours.from} onChange={(event) => event.target.value && setHours({ from: event.target.value, to: hourAt(Math.min(23 * 60 + 59, minutesOf(event.target.value) + length)) })} /></label>
            <label>Fin<input required type="time" min={hours.from} value={hours.to} onChange={(event) => setHours({ ...hours, to: event.target.value })} /></label>
          </div>
          {ready && (students.data ? <RollCall content={content} onContent={setContent} rolls={[rollOf(classId, "", students.data)]} absent={absent} onAbsent={setAbsent} /> : students.error ? <p className="notice warn">{students.error}</p> : <LoadingBlock lines={4} compact />)}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={!ready} label="Enregistrer le cours" onCancel={onClose} />
        </form>
      )}
    </Modal>
  );
}
