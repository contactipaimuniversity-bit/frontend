"use client";

import { FormEvent, useState } from "react";
import { Plus, Printer } from "lucide-react";
import type { Course } from "@/components/academic-classes-page";
import { toast } from "@/components/feedback";
import { NewWorkModal, PlaceFields } from "@/components/new-work";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, LoadingBlock, Modal, PageActions, send, today, useAction, useForm, useLoad } from "@/components/ui-kit";
import { WORK_NAMES, Work } from "@/lib/grades";
import { tablePdf } from "@/lib/pdf-docs";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForGrades } from "@/lib/routes";
import type { Room } from "@/lib/school";
import type { Remark } from "@/lib/students";

// Quand et où se passent les examens : les prochains d'abord. On touche une
// ligne pour changer sa date, son heure ou sa salle.

type Details = Pick<Work, "id" | "type" | "libelle" | "date" | "heureDebut" | "heureFin" | "surveillant"> & { salle?: { nom: string } | null; bareme?: string; notesSaisies?: number };

/** Changer le titre, la date, l'heure ou la salle. Deux épreuves ne se chevauchent pas : le système le dit. */
export function WorkDetailsModal({ title, ...rest }: { work: Details; title: string; about: string; onClose: () => void; onSaved: () => void; onOpenNotes?: () => void }) {
  const rooms = useLoad<Room[]>("/academique/salles");
  return (
    <Modal title={title} onClose={rest.onClose}>
      {rooms.data ? <DetailsForm {...rest} rooms={rooms.data} /> : rooms.error ? <p className="notice warn">{rooms.error}</p> : <LoadingBlock lines={5} />}
    </Modal>
  );
}

function DetailsForm({ work, about, rooms, onClose, onSaved, onOpenNotes }: { work: Details; about: string; rooms: Room[]; onClose: () => void; onSaved: () => void; onOpenNotes?: () => void }) {
  const form = useForm({ libelle: work.libelle, date: work.date?.slice(0, 10) ?? "", bareme: work.bareme ? String(Number(work.bareme)) : "", heureDebut: work.heureDebut ?? "", heureFin: work.heureFin ?? "", salleId: rooms.find((room) => room.nom === work.salle?.nom)?.id ?? "", surveillant: work.surveillant ?? "" });
  const action = useAction();
  // Le « noté sur » ne change plus dès qu'il y a une note.
  const scale = work.bareme !== undefined && !work.notesSaisies;
  // Un devoir se fait pendant le cours : ni salle, ni surveillant.
  const homework = work.type === "CONTROLE" && !work.heureDebut && !work.salle && !work.surveillant;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { bareme, ...values } = form.values;
    void action.run(async () => {
      await send(`/notes/evaluations/${work.id}`, "PATCH", { ...values, date: values.date || null, salleId: values.salleId || null, ...(scale ? { bareme } : {}) }, true);
      toast("C'est enregistré.");
      onSaved();
      onClose();
    });
  };
  return (
    <form className="entity-form" onSubmit={submit}>
      <p className="quiet-note">{about}{onOpenNotes && <> · <button type="button" className="link-button" onClick={onOpenNotes}>Voir les notes</button></>}</p>
      <label>Date<input type="date" {...form.bind("date")} /></label>
      {!homework && <PlaceFields form={form} rooms={rooms} />}
      <details className="sheet-more">
        <summary>Plus de choix</summary>
        <div className="entity-form">
          <label>Titre<input required minLength={2} maxLength={120} {...form.bind("libelle")} /></label>
          {scale && <label>Noté sur<input required type="number" min="1" max="100" {...form.bind("bareme")} /></label>}
          {!homework && <label>Qui surveille ?<input maxLength={160} {...form.bind("surveillant")} /></label>}
        </div>
      </details>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <FormActions busy={action.busy} onCancel={onClose} />
    </form>
  );
}

type Exam = { id: string; type: string; libelle: string; date: string | null; heureDebut: string | null; heureFin: string | null; statut: string; salle: string | null; surveillant: string | null; coursId: string; matiere: string; classeId: string; classe: string; conflits: string[]; horaireManquant: boolean };
type Calendar = { annee: { libelle: string } | null; /** Sans date : à choisir. */ aDater?: Exam[]; epreuves: Exam[] };

const longDay = (day: string) => {
  const text = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
  return text[0].toUpperCase() + text.slice(1);
};
const dayOf = (exam: Exam) => exam.date?.slice(0, 10) ?? "";

export function ExamDates({ yearId, canEdit, signal }: { yearId?: string; canEdit: boolean; signal: number }) {
  const calendar = useLoad<Calendar>(`/notes/calendrier${yearId ? `?anneeId=${yearId}` : ""}`, signal);
  const [homework, setHomework] = useState(false);
  const [classId, setClassId] = useState("");
  const [past, setPast] = useState(false);
  const [open, setOpen] = useState<Exam | null>(null);
  const [adding, setAdding] = useState(false);
  const [day] = useState(today);
  const undated = calendar.data?.aDater ?? [];
  const all = [...(calendar.data?.epreuves ?? []), ...undated];
  const classes = [...new Map(all.map((exam) => [exam.classeId, exam.classe])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  // Peu d'examens : la liste se lit d'un coup d'œil, sans choisir une classe.
  const choosing = classes.length > 1 && all.length > 8;
  const exams = all.filter((exam) => (homework || exam.type !== "CONTROLE") && (!choosing || !classId || exam.classeId === classId));
  const waiting = exams.filter((exam) => !exam.date);
  const coming = exams.filter((exam) => dayOf(exam) >= day);
  const before = exams.filter((exam) => exam.date && dayOf(exam) < day).reverse();
  const shown = past ? before : coming;
  const days = [...new Set(shown.map(dayOf))];
  const line = (exam: Exam): ListItem<Exam> => {
    const marks: Remark[] = [
      ...(exam.conflits.length ? [{ text: "Se chevauche", tone: "bad" as const }] : []),
      ...(!past && exam.horaireManquant && exam.type !== "CONTROLE" ? [{ text: "Heure à mettre", tone: "wait" as const }] : []),
    ];
    return { key: exam.id, name: `${exam.matiere} · ${exam.classe}`, detail: [exam.heureDebut && `${exam.heureDebut} à ${exam.heureFin}`, exam.libelle, exam.salle].filter(Boolean).join(" · "), marks, row: exam };
  };
  const print = () => {
    const about = choosing && classId ? classes.find(([id]) => id === classId)?.[1] : "";
    void printTask("Préparation du calendrier…", () => tablePdf({
      title: homework ? "CALENDRIER DES DEVOIRS ET EXAMENS" : "CALENDRIER DES EXAMENS",
      subtitle: [calendar.data?.annee && `Année ${calendar.data.annee.libelle}`, about && `Classe ${about}`].filter(Boolean).join(" · "),
      columns: [{ label: "Date", width: 44 }, { label: "Heure", width: 28 }, { label: "Classe", width: 30 }, { label: "Matière", width: 62 }, { label: "Épreuve", width: 43 }, { label: "Salle", width: 26 }, { label: "Surveillance", width: 34 }],
      rows: shown.map((exam) => [longDay(dayOf(exam)), exam.heureDebut ? `${exam.heureDebut} - ${exam.heureFin}` : "", exam.classe, exam.matiere, exam.libelle, exam.salle, exam.surveillant]),
      fileName: "calendrier-des-examens.pdf",
    }));
  };
  const openExam = (exam: Exam) => (canEdit && exam.statut === "OUVERTE" ? setOpen(exam) : navigateTo(pathForGrades(exam.coursId, exam.id)));
  if (!calendar.data) return calendar.error ? <p className="notice warn">{calendar.error}</p> : <LoadingBlock lines={7} />;
  return (
    <>
      <PageActions>
        {shown.length > 0 && <button type="button" className="secondary-button" onClick={print}><Printer size={18} aria-hidden="true" /> Imprimer</button>}
        {canEdit && <button type="button" className="primary-button compact" onClick={() => setAdding(true)}><Plus size={18} aria-hidden="true" /> Ajouter un examen</button>}
      </PageActions>
      <div className="list-tools">
        {choosing && <select aria-label="Classe" value={classId} onChange={(event) => setClassId(event.target.value)}><option value="">Toutes les classes</option>{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
        <label className="check-line"><input type="checkbox" checked={homework} onChange={(event) => setHomework(event.target.checked)} />Montrer aussi les devoirs</label>
        {(before.length > 0 || past) && <button type="button" className="link-button tools-end" onClick={() => setPast(!past)}>{past ? "Voir ceux à venir" : before.length > 1 ? `Voir les ${before.length} déjà passés` : "Voir celui déjà passé"}</button>}
      </div>
      {!shown.length && (past || !waiting.length) && <div className="list-empty"><p>{past ? "Aucun examen passé." : homework ? "Rien de prévu pour le moment." : "Aucun examen à venir."}</p></div>}
      {!past && waiting.length > 0 && (
        <section className="list-group">
          <h2>Date à choisir <b>{waiting.length}</b></h2>
          <ListRows faces={false} items={waiting.map(line)} empty={null} onOpen={openExam} />
        </section>
      )}
      {days.map((date) => (
        <section key={date} className="list-group">
          <h2>{date === day ? "Aujourd'hui" : longDay(date)}</h2>
          <ListRows faces={false} items={shown.filter((exam) => dayOf(exam) === date).map(line)} empty={null} onOpen={openExam} />
        </section>
      ))}
      {open && (
        <WorkDetailsModal
          work={{ ...open, salle: open.salle ? { nom: open.salle } : null }}
          title={`${open.matiere} · ${open.classe}`}
          about={[...new Set([WORK_NAMES[open.type], open.libelle])].join(" · ") + (open.conflits.length ? `. Attention : ${open.conflits.join(" ; ")}.` : "")}
          onClose={() => setOpen(null)}
          onSaved={calendar.reload}
          onOpenNotes={() => navigateTo(pathForGrades(open.coursId, open.id))}
        />
      )}
      {adding && <AddExam known={all} onClose={() => setAdding(false)} onCreated={calendar.reload} />}
    </>
  );
}

/** Un examen de plus : on ne propose que les matières qui n'ont pas encore le leur. */
function AddExam({ known, onClose, onCreated }: { known: Exam[]; onClose: () => void; onCreated: () => void }) {
  const courses = useLoad<Course[]>("/academique/cours");
  if (!courses.data) return <Modal title="Ajouter un examen" onClose={onClose}>{courses.error ? <p className="notice warn">{courses.error}</p> : <LoadingBlock lines={5} />}</Modal>;
  // Un seul examen par matière, puis un rattrapage une fois ses notes validées.
  const free = courses.data.filter(({ id, termine }) => {
    if (termine) return false;
    const [exam, retake] = ["EXAMEN", "RATTRAPAGE"].map((type) => known.find((item) => item.coursId === id && item.type === type));
    return !exam || (exam.statut === "VALIDEE" && !retake);
  });
  if (!free.length)
    return (
      <Modal title="Ajouter un examen" onClose={onClose}>
        <div className="entity-form">
          <p>{courses.data.length ? "Toutes les matières ont déjà leur examen, ou leur semestre est terminé. Pour changer une date, touchez l'examen dans la liste." : "Aucune classe n'a encore de matières."}</p>
          <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div>
        </div>
      </Modal>
    );
  return <NewWorkModal exam subjects={free.map((course) => ({ id: course.id, name: course.matiere.nom, classe: course.classeNom }))} onClose={onClose} onCreated={onCreated} />;
}
