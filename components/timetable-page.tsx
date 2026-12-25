"use client";

import { FormEvent, useState } from "react";
import { Plus, Printer } from "lucide-react";
import { ClassSummary, Course, NoClassYet, useClassPicker } from "@/components/academic-classes-page";
import { askConfirm, toast } from "@/components/feedback";
import { HireWindow } from "@/components/staff-windows";
import { SubjectsWindow } from "@/components/subjects-editor";
import { Filters, LoadingBlock, Modal, PageActions, PillChoice, personName, send, useAction, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { TeacherName, hourAt, minutesOf } from "@/lib/lessons";
import { timetablePdf } from "@/lib/pdf-docs";
import { printTask } from "@/lib/print-progress";
import type { AcademicYear, Room } from "@/lib/school";
import { User } from "@/lib/types";

// L'emploi du temps : la semaine d'une classe, d'un professeur ou d'une salle.
// On touche un cours pour le déplacer ou le retirer.

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const TEACHERS = "/rh/employes?categorie=ENSEIGNANT&statut=ACTIF&limit=200";
type By = "classe" | "professeur" | "salle";
type Slot = {
  id: string;
  jour: number;
  heureDebut: string;
  heureFin: string;
  regroupement?: string | null;
  classeNom: string;
  communAvec?: string[];
  salleId?: string | null;
  salle?: { nom: string } | null;
  cours: { id: string; classeId: string; enseignantId?: string | null; matiere: { nom: string }; enseignant?: TeacherName | null };
};
type SharedCourse = { id: string; classeNom: string; enseignant?: TeacherName | null };
/** Un cours déjà placé, quelque part dans l'école. */
type Busy = { id: string; regroupement: string | null; jour: number; heureDebut: string; heureFin: string; salleId: string | null; enseignantId: string | null; classeId: string; classe: string; matiere: string };

const classesOf = (slot: Slot) => [slot.classeNom, ...(slot.communAvec ?? [])].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
/** Un cours commun à plusieurs classes ne se montre qu'une fois. */
const onlyOnce = (slots: Slot[]) => {
  const seen = new Set<string>();
  return slots.filter((slot) => {
    const key = slot.regroupement ?? slot.id;
    return !seen.has(key) && Boolean(seen.add(key));
  });
};

export function TimetableSection({ user, own, signal }: { user: User | null; own: boolean; signal: number }) {
  return own ? <Week path="/academique/emploi-du-temps" by="professeur" name={null} user={user} signal={signal} empty="Votre emploi du temps est encore vide. L'administration de l'école le remplit." /> : <SchoolTimetable user={user} signal={signal} />;
}

function SchoolTimetable({ user, signal }: { user: User | null; signal: number }) {
  const [by, setBy] = useKept<By>("emploi:par", "classe");
  const classes = useClassPicker(signal);
  const [teacherId, setTeacherId] = useKept("emploi:professeur", "");
  const [roomId, setRoomId] = useKept("emploi:salle", "");
  const teachers = useLoad<{ data: TeacherName[] }>(TEACHERS, signal);
  const rooms = useLoad<Room[]>("/academique/salles", signal);
  const courses = useLoad<Course[]>(by === "professeur" ? "/academique/cours" : null, signal);
  const canEdit = hasAccess(user, "academics", "edit");
  // Les professeurs qui ont des cours d'abord : les autres attendent en bas de la liste.
  const busy = new Set((courses.data ?? []).map((course) => course.enseignantId));
  const teaching = (teachers.data?.data ?? []).filter((teacher) => busy.has(teacher.id));
  const others = (teachers.data?.data ?? []).filter((teacher) => !busy.has(teacher.id));
  const teacher = [...teaching, ...others].find((item) => item.id === teacherId) ?? teaching[0] ?? others[0];
  const open = (rooms.data ?? []).filter((room) => room.actif);
  const room = open.find((item) => item.id === roomId) ?? open[0];
  const classe = classes.selected;
  return (
    <>
      <div className="list-tools">
        <Filters label="Voir la semaine" value={by} onChange={setBy} choices={[{ value: "classe", label: "D'une classe" }, { value: "professeur", label: "D'un professeur" }, { value: "salle", label: "D'une salle" }]} />
        {by === "classe" && classes.picker}
        {by === "professeur" && teacher && (
          <select aria-label="Professeur" value={teacher.id} onChange={(event) => setTeacherId(event.target.value)}>
            {teaching.map((item) => <option key={item.id} value={item.id}>{personName(item)}</option>)}
            {others.length > 0 && <optgroup label="Sans cours cette année">{others.map((item) => <option key={item.id} value={item.id}>{personName(item)}</option>)}</optgroup>}
          </select>
        )}
        {by === "salle" && room && <select aria-label="Salle" value={room.id} onChange={(event) => setRoomId(event.target.value)}>{open.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select>}
      </div>
      {by === "classe" && (classes.error ? <p className="notice warn">{classes.error}</p> : classe ? (
        <Week key={classe.id} path={`/academique/emploi-du-temps?classeId=${classe.id}`} by="classe" id={classe.id} classe={classe} year={classes.year} name={`Classe ${classe.nom}`} user={user} signal={signal} editable={canEdit && classes.year?.statut !== "CLOTUREE"} empty={`Aucun cours n'est encore placé dans la semaine de ${classe.nom}.`} />
      ) : classes.loaded ? <NoClassYet user={user} classes={classes} /> : <LoadingBlock lines={6} />)}
      {by === "professeur" && (teachers.error ? <p className="notice warn">{teachers.error}</p> : !teachers.data || !courses.data ? <LoadingBlock lines={6} /> : teacher ? (
        <Week key={teacher.id} path={`/academique/emploi-du-temps?enseignantId=${teacher.id}`} by="professeur" id={teacher.id} name={personName(teacher)} user={user} signal={signal} editable={canEdit} empty={`Aucun cours dans la semaine de ${personName(teacher)}.`} />
      ) : <div className="list-empty"><p>Aucun professeur n&apos;est encore enregistré.</p></div>)}
      {by === "salle" && (rooms.error ? <p className="notice warn">{rooms.error}</p> : !rooms.data ? <LoadingBlock lines={6} /> : room ? (
        <Week key={room.id} path={`/academique/emploi-du-temps?salleId=${room.id}`} by="salle" id={room.id} name={room.nom} user={user} signal={signal} editable={canEdit} empty={`${room.nom} est libre toute la semaine.`} />
      ) : <div className="list-empty"><p>Aucune salle n&apos;est encore enregistrée.</p></div>)}
    </>
  );
}

/** La semaine, jour par jour. */
function Week({ path, by, id, classe, year, name, user, signal, editable, empty }: {
  path: string;
  by: By;
  id?: string;
  classe?: ClassSummary;
  year?: AcademicYear | null;
  /** Le nom écrit sur la feuille imprimée ; vide pour son propre emploi du temps. */
  name: string | null;
  user: User | null;
  signal: number;
  editable?: boolean;
  empty: string;
}) {
  const slots = useLoad<Slot[]>(path, signal);
  // Sans matière, on ne peut rien placer : on propose de les ajouter ici.
  const courses = useLoad<Course[]>(classe && editable ? `/academique/cours?classeId=${classe.id}` : null, signal);
  const [window, setWindow] = useState<Slot | "nouveau" | "matieres" | null>(null);
  const action = useAction();
  const shown = onlyOnce(slots.data ?? []);
  const weekday = new Date().getDay();
  const print = () => action.run(() => printTask("Préparation de l'emploi du temps…", () => timetablePdf({
    title: "EMPLOI DU TEMPS",
    subtitle: `${name ?? `${user?.nom ?? ""} ${user?.prenom ?? ""}`.trim()}${year ? ` · Année ${year.libelle}` : ""}`,
    details: classe ? programDetails(classe) : undefined,
    fileName: `emploi-du-temps-${(name ?? "professeur").replace(/^Classe /, "").replace(/\s+/g, "-").toLowerCase()}.pdf`,
    slots: shown.map((slot) => ({
      jour: slot.jour, heureDebut: slot.heureDebut, heureFin: slot.heureFin, matiere: slot.cours.matiere.nom,
      enseignant: by === "professeur" ? classesOf(slot).join(" · ") : slot.cours.enseignant ? personName(slot.cours.enseignant) : null,
      salle: by === "salle" ? classesOf(slot).join(" · ") : slot.salle?.nom ?? null,
      note: by === "classe" && slot.communAvec?.length ? `Commun avec ${slot.communAvec.join(", ")}` : null,
    })),
  })));
  const noSubject = Boolean(classe && editable && courses.data && !courses.data.length);
  const add = <button type="button" className="primary-button compact" onClick={() => setWindow("nouveau")}><Plus size={18} aria-hidden="true" /> Ajouter un cours</button>;
  return (
    <>
      <PageActions>
        {shown.length > 0 && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void print()}><Printer size={18} aria-hidden="true" /> Imprimer</button>}
        {editable && !noSubject && add}
      </PageActions>
      {(action.error || (slots.error && !slots.data)) && <p className="notice warn">{action.error || slots.error}</p>}
      {!slots.data ? !slots.error && <LoadingBlock lines={7} /> : !shown.length ? (
        <div className="list-empty">
          <p>{noSubject ? `${classe!.nom} n'a pas encore de matières : ajoutez-les, puis placez-les dans la semaine.` : empty}</p>
          {noSubject ? <button type="button" className="primary-button compact" onClick={() => setWindow("matieres")}>Ajouter les matières</button> : editable && add}
        </div>
      ) : (
        <>
          <div className="week">
            {DAYS.map((day, index) => {
              const ofDay = shown.filter((slot) => slot.jour === index + 1);
              return (
                <section key={day} className="week-day" data-today={weekday === index + 1 || undefined} data-free={!ofDay.length || undefined}>
                  <h3>{day}</h3>
                  {ofDay.map((slot) => {
                    const inside = (
                      <>
                        <em>{slot.heureDebut} à {slot.heureFin}</em>
                        <strong>{slot.cours.matiere.nom}</strong>
                        {by === "classe" ? slot.communAvec?.length ? <small>Avec {slot.communAvec.join(", ")}</small> : null : <small>{classesOf(slot).join(", ")}</small>}
                        {by !== "professeur" && (slot.cours.enseignant ? <small>{personName(slot.cours.enseignant)}</small> : <small className="missing">Pas de professeur</small>)}
                        {by !== "salle" && slot.salle && <small>{slot.salle.nom}</small>}
                      </>
                    );
                    return editable ? <button key={slot.id} type="button" className="week-slot" onClick={() => setWindow(slot)}>{inside}</button> : <article key={slot.id} className="week-slot">{inside}</article>;
                  })}
                  {!ofDay.length && <p>Libre</p>}
                </section>
              );
            })}
          </div>
          {editable && <p className="quiet-note week-hint">Touchez un cours pour le déplacer, changer sa salle ou le retirer.</p>}
        </>
      )}
      {window === "matieres" && classe && <SubjectsWindow classe={classe} year={year ?? null} user={user} onClose={() => { setWindow(null); courses.reload(); }} />}
      {window && window !== "matieres" && <SlotWindow slot={window === "nouveau" ? undefined : window} by={by} id={id} week={shown} user={user} onClose={() => setWindow(null)} onSaved={slots.reload} />}
    </>
  );
}

// Sous le titre de la feuille : la filière, ou les filières réunies d'un tronc commun.
function programDetails(classe: ClassSummary) {
  const program = classe.filiere as ClassSummary["filiere"] & { pole?: { nom: string; filieres?: Array<{ nom: string; troncCommun?: boolean }> } | null };
  if (!program.troncCommun) return [`Filière : ${program.nom}`];
  const together = (program.pole?.filieres ?? []).filter((item) => !item.troncCommun).map((item) => item.nom);
  return [`${program.pole?.nom ?? "Tronc commun"} · ${program.nom}`, ...(together.length ? [`Filières réunies : ${together.join(" · ")}`] : [])];
}

type Hours = { start: string; end: string };

/** Placer un cours dans la semaine, ou changer sa place. */
function SlotWindow({ slot, by, id, week, user, onClose, onSaved }: { slot?: Slot; by: By; id?: string; week: Slot[]; user: User | null; onClose: () => void; onSaved: () => void }) {
  const courses = useLoad<Course[]>(slot ? null : by === "classe" ? `/academique/cours?classeId=${id}` : "/academique/cours");
  const teachers = useLoad<{ data: TeacherName[] }>(TEACHERS);
  const rooms = useLoad<Room[]>("/academique/salles");
  const [usual, setUsual] = useKept<Hours[]>("emploi:heures", []);
  const [courseId, setCourseId] = useState(slot?.cours.id ?? "");
  const [classId, setClassId] = useState("");
  const [teacherId, setTeacherId] = useState(slot?.cours.enseignantId ?? "");
  // Le jour et l'heure choisis ; tant que rien n'est choisi, la première heure libre est proposée.
  const [picked, setPicked] = useState<{ day: string; hours: Hours } | null>(slot ? { day: String(slot.jour), hours: { start: slot.heureDebut, end: slot.heureFin } } : null);
  const [roomId, setRoomId] = useState(slot?.salleId ?? (by === "salle" ? id ?? "" : ""));
  const [linked, setLinked] = useState<Set<string>>(new Set());
  const [hiring, setHiring] = useState(false);
  const shared = useLoad<SharedCourse[]>(!slot && courseId ? `/academique/cours/${courseId}/communs` : null);
  const action = useAction();
  const all = courses.data ?? [];
  const course = all.find((item) => item.id === courseId);
  const known = slot?.cours.enseignant ?? course?.enseignant ?? null;
  // Ce qui est déjà pris se voit avant d'enregistrer, avec les heures encore libres.
  const placedClass = slot?.cours.classeId ?? course?.classeId ?? (by === "classe" ? id : classId);
  const busy = useLoad<Busy[]>(placedClass ? `/academique/creneaux/occupes?classeId=${placedClass}` : null);
  const others = (busy.data ?? []).filter((item) => item.id !== slot?.id && (!slot?.regroupement || item.regroupement !== slot.regroupement));
  const teacher = by === "professeur" && !slot ? id : teacherId || known?.id;
  const together = (on: number, when: Hours) => others.filter((item) => item.jour === on && item.heureDebut < when.end && when.start < item.heureFin);
  const meets = (item: Busy, room = roomId) => (Boolean(slot || course) && item.classeId === placedClass) || Boolean(teacher && item.enseignantId === teacher) || Boolean(room && item.salleId === room);
  const bands = [...new Map([...week.map((item) => ({ start: item.heureDebut, end: item.heureFin })), ...usual].map((item) => [`${item.start}-${item.end}`, item])).values()].sort((a, b) => a.start.localeCompare(b.start)).slice(0, 8);
  const habit = picked?.hours ?? bands[0] ?? { start: "08:00", end: "10:00" };
  // Les heures où la classe, le professeur et la salle sont libres, à partir d'un jour.
  const times = [...new Map([...bands, habit, ...others.map((item) => ({ start: item.heureDebut, end: item.heureFin }))].map((item) => [`${item.start}-${item.end}`, item])).values()].sort((a, b) => a.start.localeCompare(b.start));
  const freeFrom = (from: number) => DAYS.map((_, index) => ((from - 1 + index) % 6) + 1).flatMap((on) => times.map((when) => ({ on, when }))).filter(({ on, when }) => !together(on, when).some((item) => meets(item)));
  const proposed = !picked && course && busy.data ? freeFrom(1)[0] : undefined;
  const day = picked?.day ?? String(proposed?.on ?? 1);
  const hours = proposed?.when ?? habit;
  const setDay = (value: string) => setPicked({ day: value, hours });
  const setHours = (value: Hours) => setPicked({ day, hours: value });
  const now = together(Number(day), hours);
  const roomTaken = (key: string) => now.some((item) => item.salleId === key);
  const clashes = now.filter((item) => meets(item)).map((item) => (
    item.classeId === placedClass ? `${item.classe} a déjà cours à cette heure : ${item.matiere}.`
      : teacher && item.enseignantId === teacher ? `${personName(teachers.data?.data.find((one) => one.id === teacher) ?? known)} a déjà cours à cette heure : ${item.matiere}, ${item.classe}.`
        : `${rooms.data?.find((room) => room.id === roomId)?.nom} est déjà prise à cette heure : ${item.matiere}, ${item.classe}.`
  ));
  // Depuis un professeur : ses matières, puis celles qui n'ont encore personne.
  const mine = by === "professeur" ? all.filter((item) => item.enseignantId === id) : [];
  const free = by === "professeur" ? all.filter((item) => !item.enseignantId) : [];
  const schoolClasses = [...new Map(all.map((item) => [item.classeId, item.classeNom])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true }));
  const offered = by === "salle" ? all.filter((item) => item.classeId === classId) : all;
  const semesters = [...new Set(offered.map((item) => item.matiere.ue.semestre))].sort((a, b) => a - b);
  const length = Math.max(30, minutesOf(hours.end) - minutesOf(hours.start));
  const openings = clashes.length ? freeFrom(Number(day)).slice(0, 3) : [];
  // La fin suit le début : le cours garde sa durée.
  const start = (value: string) => value && setHours({ start: value, end: hourAt(Math.min(23 * 60 + 59, minutesOf(value) + length)) });
  const choose = (value: string) => { setCourseId(value); setTeacherId(""); setLinked(new Set()); };
  const toggle = (key: string) => setLinked((current) => { const next = new Set(current); if (!next.delete(key)) next.add(key); return next; });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const more = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "encore";
    const place = { jour: Number(day), heureDebut: hours.start, heureFin: hours.end, salleId: roomId || null };
    void action.run(async () => {
      const wanted = by === "professeur" && !slot ? id ?? "" : teacherId;
      if (wanted !== (known?.id ?? "") && (wanted || slot)) await send(`/academique/cours/${courseId}`, "PATCH", { enseignantId: wanted || null }, true);
      if (slot) await send(`/academique/creneaux/${slot.id}`, "PATCH", place, true);
      else await send("/academique/creneaux", "POST", { coursId: courseId, ...place, coursLies: [...linked] }, true);
      setUsual((current) => [...current.filter((item) => item.start !== hours.start || item.end !== hours.end), hours].slice(-8));
      toast(slot ? "C'est enregistré." : `${course?.matiere.nom} : ${DAYS[Number(day) - 1].toLowerCase()} de ${hours.start} à ${hours.end}.`);
      onSaved();
      if (!more) return onClose();
      busy.reload();
      choose("");
      // On continue avec l'heure qui suit, ou la prochaine heure libre si elle est prise.
      const next = { start: hours.end, end: hourAt(Math.min(23 * 60 + 59, minutesOf(hours.end) + length)) };
      setPicked(together(Number(day), next).length ? null : { day, hours: next });
    });
  };
  const remove = async () => {
    if (!slot || !(await askConfirm({ title: `Retirer ${slot.cours.matiere.nom} du ${DAYS[slot.jour - 1].toLowerCase()} ?`, message: slot.communAvec?.length ? `Ce cours est commun : il sera retiré aussi pour ${slot.communAvec.join(", ")}.` : "Les cours déjà faits et leurs appels sont gardés.", confirmLabel: "Retirer", danger: true }))) return;
    void action.run(async () => { await send(`/academique/creneaux/${slot.id}`, "DELETE", undefined, true); toast("Cours retiré de la semaine."); onSaved(); onClose(); });
  };
  const option = (item: Course, detail = item.enseignant ? personName(item.enseignant) : "pas de professeur") => <option key={item.id} value={item.id}>{item.matiere.nom} ({detail})</option>;
  const loading = !teachers.data || !rooms.data || (!slot && !courses.data);
  const failed = teachers.error || rooms.error || courses.error;
  return (
    <Modal title={slot ? slot.cours.matiere.nom : "Ajouter un cours"} onClose={onClose}>
      {loading ? failed ? <p className="notice warn">{failed}</p> : <LoadingBlock lines={6} /> : (
        <form className="entity-form" onSubmit={submit}>
          {slot && <p className="quiet-note">{classesOf(slot).join(", ")}</p>}
          {!slot && by === "salle" && (
            <label>Classe<select required value={classId} onChange={(event) => { setClassId(event.target.value); choose(""); }}><option value="">Choisir la classe</option>{schoolClasses.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          )}
          {!slot && (by !== "salle" || classId) && (
            <label>Matière
              <select required value={courseId} onChange={(event) => choose(event.target.value)}>
                <option value="">Choisir la matière</option>
                {by === "professeur" ? (
                  <>
                    {mine.map((item) => option(item, item.classeNom))}
                    {free.length > 0 && <optgroup label="Matières sans professeur">{free.map((item) => option(item, item.classeNom))}</optgroup>}
                  </>
                ) : semesters.length > 1 ? semesters.map((semester) => <optgroup key={semester} label={`Semestre ${semester}`}>{offered.filter((item) => item.matiere.ue.semestre === semester).map((item) => option(item))}</optgroup>) : offered.map((item) => option(item))}
              </select>
            </label>
          )}
          {(slot || (course && !course.enseignantId && by !== "professeur")) && (
            <label>{slot ? "Professeur" : "Professeur (facultatif)"}
              <select value={teacherId} onChange={(event) => (event.target.value === "nouveau" ? setHiring(true) : setTeacherId(event.target.value))}>
                <option value="">Pas encore de professeur</option>
                {known && !teachers.data!.data.some((item) => item.id === known.id) && <option value={known.id}>{personName(known)}</option>}
                {teachers.data!.data.map((item) => <option key={item.id} value={item.id}>{personName(item)}</option>)}
                {hasAccess(user, "hr", "edit") && <option value="nouveau">Ajouter un professeur…</option>}
              </select>
            </label>
          )}
          <PillChoice label="Jour" value={day} onChange={setDay} choices={DAYS.map((label, index) => ({ value: String(index + 1), label }))} />
          {bands.length > 0 && (
            <div className="field">
              <span className="field-label">Heures</span>
              <div className="pill-choices" role="radiogroup" aria-label="Heures habituelles">
                {bands.map((band) => <button key={`${band.start}-${band.end}`} type="button" role="radio" aria-checked={band.start === hours.start && band.end === hours.end} onClick={() => setHours(band)}>{band.start} à {band.end}</button>)}
              </div>
            </div>
          )}
          <div className="form-grid">
            <label>Début<input required type="time" value={hours.start} onChange={(event) => start(event.target.value)} /></label>
            <label>Fin<input required type="time" min={hours.start} value={hours.end} onChange={(event) => setHours({ ...hours, end: event.target.value })} /></label>
          </div>
          {clashes.length > 0 && (
            <div className="notice warn" role="status">
              <span>{clashes[0]}{openings.length ? " Heures libres :" : " Choisissez une autre heure."}</span>
              {openings.length > 0 && <div className="pill-choices small">{openings.map(({ on, when }) => <button key={`${on}-${when.start}-${when.end}`} type="button" onClick={() => setPicked({ day: String(on), hours: when })}>{DAYS[on - 1]}, {when.start} à {when.end}</button>)}</div>}
            </div>
          )}
          <label>Salle (facultatif)
            <select value={roomId} onChange={(event) => setRoomId(event.target.value)}>
              <option value="">Pas encore choisie</option>
              {rooms.data!.filter((room) => room.actif || room.id === roomId).map((room) => <option key={room.id} value={room.id} disabled={Boolean(roomTaken(room.id))}>{room.nom}{roomTaken(room.id) ? " (déjà prise)" : room.capacite ? ` (${room.capacite} places)` : ""}</option>)}
            </select>
          </label>
          {Boolean(shared.data?.length) && (
            <div className="field">
              <span className="field-label">D&apos;autres classes suivent-elles ce cours en même temps ?</span>
              {shared.data!.map((item) => <label key={item.id} className="check-line"><input type="checkbox" checked={linked.has(item.id)} onChange={() => toggle(item.id)} /><span>{item.classeNom}{item.enseignant && <small>{personName(item.enseignant)}</small>}</span></label>)}
            </div>
          )}
          {slot && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Retirer ce cours de la semaine</button></div>}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions">
            {slot ? <button type="button" className="secondary-button" disabled={action.busy} onClick={onClose}>Annuler</button> : <button type="submit" name="encore" className="secondary-button" disabled={action.busy || clashes.length > 0}>Ajouter et continuer</button>}
            <button type="submit" className="primary-button compact" disabled={action.busy || clashes.length > 0}>{action.busy ? "Un instant…" : slot ? "Enregistrer" : "Ajouter"}</button>
          </div>
        </form>
      )}
      {hiring && <HireWindow user={user} category="ENSEIGNANT_VACATAIRE" onClose={() => setHiring(false)} onCreated={(created) => { setHiring(false); teachers.reload(); setTeacherId(created); }} />}
    </Modal>
  );
}
