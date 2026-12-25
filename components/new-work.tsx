"use client";

import { FormEvent, useState } from "react";
import { toast } from "@/components/feedback";
import { FormActions, Modal, PillChoice, send, today, useAction, useForm, useLoad } from "@/components/ui-kit";
import { Grid, WORK_NAMES, WorkType } from "@/lib/grades";
import { hourAt, minutesOf } from "@/lib/lessons";
import { navigateTo, pathForGrades } from "@/lib/routes";
import type { Room } from "@/lib/school";

// Créer un devoir ou un examen, depuis les notes ou depuis les dates des examens.

type PlaceForm = { heureDebut: string; heureFin: string; salleId: string };

/** L'heure et la salle d'une épreuve ; rien n'est obligatoire. */
export function PlaceFields({ form, rooms }: { form: { values: PlaceForm; bind: (key: keyof PlaceForm) => { value: string; onChange: (event: { target: { value: string } }) => void } }; rooms: Room[] }) {
  const { heureDebut: from, heureFin: to } = form.values;
  // La fin suit le début : deux heures pour commencer, puis la durée choisie.
  const length = from && to ? Math.max(15, minutesOf(to) - minutesOf(from)) : 120;
  const start = (event: { target: { value: string } }) => {
    const { value } = event.target;
    form.bind("heureDebut").onChange(event);
    form.bind("heureFin").onChange({ target: { value: value && hourAt(Math.min(23 * 60 + 59, minutesOf(value) + length)) } });
  };
  return (
    <>
      <div className="form-grid">
        <label>Début<input type="time" required={Boolean(to)} value={from} onChange={start} /></label>
        <label>Fin<input type="time" required={Boolean(from)} min={from || undefined} {...form.bind("heureFin")} /></label>
      </div>
      <label>Salle
        <select {...form.bind("salleId")}>
          <option value="">Pas encore choisie</option>
          {rooms.filter((room) => room.actif).map((room) => <option key={room.id} value={room.id}>{room.nom}{room.capacite ? ` (${room.capacite} places)` : ""}</option>)}
        </select>
      </label>
      <p className="quiet-note">Laissez vide ce que vous ne savez pas encore : vous le mettrez plus tard.</p>
    </>
  );
}

export type SubjectChoice = { id: string; name: string; classe: string };

/**
 * Un devoir ou un examen : la matière, le titre, la date ; la feuille de notes s'ouvre aussitôt.
 * « exam » : on prépare les dates des examens, et l'on reste sur leur liste.
 */
export function NewWorkModal({ subjects, courseId: given, exam: planning, onClose, onCreated }: { subjects: SubjectChoice[]; courseId?: string; exam?: boolean; onClose: () => void; onCreated?: () => void }) {
  const [courseId, setCourseId] = useState(given ?? (subjects.length === 1 ? subjects[0].id : ""));
  const [asked, setAsked] = useState<WorkType>(planning ? "EXAMEN" : "CONTROLE");
  const [date, setDate] = useState<string | null>(null);
  const form = useForm({ libelle: "", bareme: "20", heureDebut: "", heureFin: "", salleId: "", surveillant: "" });
  const loaded = useLoad<Grid>(courseId ? `/notes/cours/${courseId}` : null);
  const known = loaded.data?.cours.id === courseId ? loaded.data.evaluations : null;
  const rooms = useLoad<Room[]>("/academique/salles");
  const action = useAction();
  const exam = known?.find((work) => work.type === "EXAMEN");
  // Un seul examen par matière, et un rattrapage seulement une fois l'examen noté : on ne propose que ce qui est possible.
  const possible: WorkType[] = [...(planning ? [] : ["CONTROLE" as const]), ...(exam ? [] : ["EXAMEN" as const]), ...(exam?.statut === "VALIDEE" && !known?.some((work) => work.type === "RATTRAPAGE") ? ["RATTRAPAGE" as const] : [])];
  const type = possible.includes(asked) ? asked : possible[0] ?? "EXAMEN";
  const homework = type === "CONTROLE";
  // Le numéro qui suit le plus grand déjà donné : un devoir supprimé ou nommé autrement ne fait ni doublon ni trou.
  const done = known?.filter((work) => work.type === "CONTROLE") ?? [];
  const last = Math.max(0, ...done.map((work) => Number(/n°\s*(\d+)/i.exec(work.libelle)?.[1] ?? 0))) || done.length;
  const title = homework ? `Devoir n°${last + 1}` : WORK_NAMES[type];
  const day = date ?? (homework ? today() : "");
  const classes = [...new Set(subjects.map((subject) => subject.classe))].sort((a, b) => a.localeCompare(b, "fr"));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const { heureDebut, heureFin, salleId, surveillant, ...values } = form.values;
      const created = await send<{ id: string }>("/notes/evaluations", "POST", { ...values, ...(homework ? {} : { heureDebut, heureFin, salleId, surveillant }), coursId: courseId, type, libelle: values.libelle.trim() || title, date: day || null }, true);
      toast(homework ? "C'est créé. Vous pouvez mettre les notes." : "C'est créé.");
      onClose();
      if (onCreated) onCreated();
      else navigateTo(pathForGrades(courseId, created.id));
    });
  };
  // La liste refermée ne montre plus sa classe : elle est dite à côté de la matière.
  const option = (subject: SubjectChoice) => <option key={subject.id} value={subject.id}>{classes.length > 1 ? `${subject.name} · ${subject.classe}` : subject.name}</option>;
  return (
    <Modal title={planning ? "Ajouter un examen" : "Nouveau devoir ou examen"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {!given && (
          <label>Matière
            <select required value={courseId} onChange={(event) => setCourseId(event.target.value)}>
              <option value="">Choisir la matière</option>
              {classes.length > 1 ? classes.map((classe) => <optgroup key={classe} label={classe}>{subjects.filter((subject) => subject.classe === classe).map(option)}</optgroup>) : subjects.map(option)}
            </select>
          </label>
        )}
        {possible.length > 1 && <PillChoice label="C'est" value={type} onChange={setAsked} choices={possible.map((value) => ({ value, label: WORK_NAMES[value] }))} />}
        {exam && !planning && <p className="quiet-note">L&apos;examen de cette matière existe déjà : <button type="button" className="link-button" onClick={() => navigateTo(pathForGrades(courseId, exam.id))}>l&apos;ouvrir</button></p>}
        {planning && type === "RATTRAPAGE" && known && <p className="quiet-note">L&apos;examen de cette matière est déjà noté : vous préparez son rattrapage.</p>}
        <label>Date<input required={homework} type="date" value={day} onChange={(event) => setDate(event.target.value)} /></label>
        {!homework && <PlaceFields form={form} rooms={rooms.data ?? []} />}
        <details className="sheet-more">
          <summary>Plus de choix</summary>
          <div className="entity-form">
            <div className="form-grid">
              <label>Titre<input maxLength={120} placeholder={title} {...form.bind("libelle")} /></label>
              <label>Noté sur<input required type="number" min="1" max="100" {...form.bind("bareme")} /></label>
            </div>
            {!homework && <label>Qui surveille ?<input maxLength={160} {...form.bind("surveillant")} /></label>}
          </div>
        </details>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={homework ? "Créer et mettre les notes" : `Créer ${type === "EXAMEN" ? "l'examen" : "le rattrapage"}`} onCancel={onClose} />
      </form>
    </Modal>
  );
}
