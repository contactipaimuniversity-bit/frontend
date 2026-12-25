"use client";

import { useState } from "react";
import { NoYear } from "@/components/academic-structure-page";
import { toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Placed, PlacedModal } from "@/components/student-windows";
import { TeacherSelect, useTeachers } from "@/components/teacher-select";
import { LoadingBlock, personName, send, useAction, useLoad } from "@/components/ui-kit";
import { canOpenSheet, hasAccess } from "@/lib/access";
import { navigateTo, pathForGrades, pathForStudent, pathForView } from "@/lib/routes";
import { User, formatDate } from "@/lib/types";

// Ce qui reste à terminer pour les notes et les cours. Chaque ligne se règle
// ici même, ou s'ouvre là où elle se règle.

type Exam = { id: string; coursId: string; libelle: string; type: string; date?: string | null; heureDebut?: string | null; matiere: string; classe: string; saisies: number; effectif: number };
type Todo = {
  annee: { id: string; libelle: string } | null;
  cours: { aPointer: number } | null;
  evaluations: { aValider: Exam[]; enRetard: Exam[]; prochaines: Exam[]; fichesAGenerer: Exam[] } | null;
  assiduite?: { seuil: number; total: number; etudiants: Array<{ personne: { id: string; nom: string; prenom: string }; classe: string; manques: number; cours: number }> };
  aCompleter?: { matieresSansProfesseur: Array<{ id: string; matiere: string; classe: string }>; classesSansEmploiDuTemps: Array<{ id: string; nom: string }>; inscriptionsSansClasse: number };
};

const FEW = 5;
const openWork = (exam: Exam) => navigateTo(pathForGrades(exam.coursId, exam.id));
const when = (exam: Exam) => (exam.date ? `${formatDate(exam.date)}${exam.heureDebut ? ` à ${exam.heureDebut}` : ""}` : "sans date");

export function TodoPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const todo = useLoad<Todo>("/academique/tableau-de-bord", refreshSignal);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const action = useAction();
  const data = todo.data;
  const canAssign = hasAccess(user, "academics", "edit");
  const teachers = useTeachers(canAssign && Boolean(data?.aCompleter?.matieresSansProfesseur.length));
  if (!data) return <div className="content-scroll">{todo.error ? <p className="notice warn">{todo.error}</p> : <LoadingBlock lines={8} />}</div>;
  const canValidate = hasAccess(user, "deliberations", "edit");
  const canPlace = canAssign || hasAccess(user, "enrollments", "edit");
  const works = data.evaluations;
  const unnumbered = new Set((works?.fichesAGenerer ?? []).map((exam) => exam.id));
  const ready = works?.aValider ?? [];
  const late = works?.enRetard ?? [];
  // Un examen n'apparaît qu'une fois, là où il presse le plus.
  const listed = new Set([...ready, ...late].map((exam) => exam.id));
  const soon = (works?.prochaines ?? []).filter((exam) => !listed.has(exam.id));
  const away = data.assiduite?.etudiants ?? [];
  const { matieresSansProfesseur: untaught = [], classesSansEmploiDuTemps: unplanned = [], inscriptionsSansClasse: unplaced = 0 } = data.aCompleter ?? {};
  const changed = () => { todo.reload(); onChanged(); };
  const validate = (exams: Exam[]) => action.run(async () => {
    try {
      for (const exam of exams) await send(`/notes/evaluations/${exam.id}/valider`, "POST", undefined, true);
      toast(exams.length > 1 ? "Les notes sont validées." : `Notes validées : ${exams[0].matiere}, ${exams[0].classe}.`);
    } finally { changed(); }
  });
  const place = () => action.run(async () => { setPlaced(await send<Placed>("/inscriptions/mise-en-classe", "POST", {}, true)); changed(); });
  const row = (exam: Exam): ListItem<Exam> => ({ key: exam.id, name: `${exam.matiere}, ${exam.classe}`, detail: `${exam.libelle}, ${when(exam)}`, row: exam });
  const nothing = !ready.length && !late.length && !soon.length && !away.length && !untaught.length && !unplanned.length && !unplaced && !data.cours?.aPointer;
  return (
    <div className="content-scroll">
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {!data.annee ? <NoYear user={user} onOpened={changed} /> : nothing ? <div className="list-empty"><p>Tout est à jour : il n&apos;y a rien à terminer.</p></div> : null}
      {Boolean(data.cours?.aPointer) && hasAccess(user, "teaching", "edit") && (
        <p className="notice"><span>{data.cours!.aPointer > 1 ? `L'appel reste à faire pour ${data.cours!.aPointer} cours d'aujourd'hui.` : "L'appel reste à faire pour un cours d'aujourd'hui."}</span><button type="button" className="secondary-button" onClick={() => navigateTo(`${pathForView("Enseignement")}?vue=cahier`)}>Faire l&apos;appel</button></p>
      )}
      {unplaced > 0 && (
        <p className="notice warn"><span>{unplaced > 1 ? `${unplaced} étudiants n'ont pas encore de classe.` : "Un étudiant n'a pas encore de classe."}</span>{canPlace && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void place()}>{action.busy ? "Un instant…" : unplaced > 1 ? "Les mettre en classe" : "Mettre en classe"}</button>}</p>
      )}
      {late.length > 0 && (
        <section className="list-group">
          <h2>Notes qui manquent <b>{late.length}</b></h2>
          <ListRows faces={false} step={FEW} onOpen={openWork} items={late.map((exam) => ({ ...row(exam), marks: [exam.saisies ? { text: `${exam.effectif - exam.saisies > 1 ? `${exam.effectif - exam.saisies} notes manquent` : "1 note manque"}`, tone: "wait" } : { text: "Aucune note", tone: "bad" }] }))} empty={null} />
        </section>
      )}
      {ready.length > 0 && (
        <section className="list-group">
          <h2>Notes complètes, à valider <b>{ready.length}</b>{canValidate && ready.length > 1 && <button type="button" className="link-button" disabled={action.busy} onClick={() => void validate(ready)}>Les valider toutes</button>}</h2>
          <ListRows faces={false} step={FEW} onOpen={openWork} items={ready.map(row)} empty={null} tail={canValidate ? (exam) => <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void validate([exam])}>Valider</button> : undefined} />
        </section>
      )}
      {soon.length > 0 && (
        <section className="list-group">
          <h2>Dans les 7 jours <b>{soon.length}</b></h2>
          <ListRows faces={false} step={FEW} onOpen={openWork} items={soon.map((exam) => ({ ...row(exam), marks: unnumbered.has(exam.id) ? [{ text: "Numéros d'anonymat à préparer", tone: "wait" }] : [] }))} empty={null} />
        </section>
      )}
      {away.length > 0 && (
        <section className="list-group">
          <h2>Trop souvent absents <b>{data.assiduite!.total}</b></h2>
          <ListRows step={FEW} onOpen={canOpenSheet(user) ? (line) => navigateTo(pathForStudent(line.personne.id)) : undefined} items={away.map((line) => ({ key: line.personne.id, name: personName(line.personne), detail: line.classe, marks: [{ text: `${line.manques} cours manqué${line.manques > 1 ? "s" : ""} sur ${line.cours}`, tone: "bad" }], row: line }))} empty={null} />
          {data.assiduite!.total > away.length && <p className="quiet-note">Les {away.length} plus absents, sur {data.assiduite!.total}.</p>}
        </section>
      )}
      {untaught.length > 0 && (
        <section className="list-group">
          <h2>Matières sans professeur <b>{untaught.length}</b></h2>
          <ListRows faces={false} step={FEW} items={untaught.map((course) => ({ key: course.id, name: course.matiere, detail: course.classe, row: course }))} empty={null} tail={canAssign ? (course) => <TeacherSelect courseId={course.id} teachers={teachers.list} label={`Professeur de ${course.matiere}, ${course.classe}`} onChosen={(teacher) => { toast(`${course.matiere}, ${course.classe} : ${personName(teacher)}.`); changed(); }} /> : undefined} />
        </section>
      )}
      {unplanned.length > 0 && (
        <section className="list-group">
          <h2>Classes sans emploi du temps <b>{unplanned.length}</b></h2>
          <ListRows faces={false} step={FEW} onOpen={hasAccess(user, "teaching") || hasAccess(user, "academics") ? (item) => navigateTo(`${pathForView("Enseignement")}?vue=emploi&classe=${item.id}`) : undefined} items={unplanned.map((item) => ({ key: item.id, name: item.nom, row: item }))} empty={null} />
        </section>
      )}
      {placed && <PlacedModal result={placed} onOpen={(id) => navigateTo(`/inscriptions/${id}`)} onClose={() => setPlaced(null)} />}
    </div>
  );
}
