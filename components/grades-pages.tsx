"use client";

import { useState } from "react";
import { Plus, Printer } from "lucide-react";
import { ClassSummary, Course, NoClassYet, useClassPicker } from "@/components/academic-classes-page";
import { ExamDates } from "@/components/exam-dates";
import { GradeSheetPage } from "@/components/grade-sheet";
import { NewWorkModal } from "@/components/new-work";
import { ListItem, ListRows } from "@/components/student-rows";
import { SubjectsWindow } from "@/components/subjects-editor";
import { BackButton, Filters, LoadingBlock, PageActions, number, personName, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { Grid, WORK_NAMES, Work, noteText, whenOf, workState } from "@/lib/grades";
import { tablePdf } from "@/lib/pdf-docs";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForGrades, pathForView } from "@/lib/routes";
import type { AcademicYear } from "@/lib/school";
import { User } from "@/lib/types";
import { fileSlug } from "@/lib/words";

// Mettre les notes : choisir la matière, ouvrir ou créer le devoir, taper les notes.

const HOME = pathForView("Évaluations et notes");

export function AcademicGradesPage({ user, refreshSignal, courseId, evaluationId }: { user: User | null; refreshSignal: number; courseId: string | null; evaluationId: string | null }) {
  const canEdit = hasAccess(user, "grades", "edit");
  if (courseId && evaluationId) return <GradeSheetPage key={evaluationId} courseId={courseId} evaluationId={evaluationId} canEdit={canEdit} refreshSignal={refreshSignal} />;
  if (courseId) return <SubjectPage key={courseId} courseId={courseId} canEdit={canEdit} signal={refreshSignal} />;
  return <GradesHome user={user} signal={refreshSignal} />;
}

function GradesHome({ user, signal }: { user: User | null; signal: number }) {
  const [section, open] = useSection(["notes", "examens"] as const);
  // L'administration choisit une classe ; un professeur voit tout de suite ses propres matières.
  const school = hasAccess(user, "academics") || hasAccess(user, "deliberations");
  return (
    <div className="content-scroll">
      <div className="list-tools"><Filters label="Voir" value={section} onChange={open} choices={[{ value: "notes", label: "Mettre les notes" }, { value: "examens", label: "Dates des examens" }]} /></div>
      {section === "examens" ? <ExamDates canEdit={hasAccess(user, "grades", "edit")} signal={signal} /> : school ? <ByClass user={user} signal={signal} /> : <MySubjects user={user} signal={signal} />}
    </div>
  );
}

const subjectLine = (course: Course, detail?: string): ListItem<Course> => {
  const total = course._count.evaluations;
  return { key: course.id, name: course.matiere.nom, detail: detail ?? (course.enseignant ? personName(course.enseignant) : "Pas encore de professeur"), marks: [course.termine ? { text: "Terminé", tone: "ok" } : { text: total ? `${total} ${total > 1 ? "devoirs ou examens" : "devoir ou examen"}` : "Aucun devoir", tone: "off" }], row: course };
};
// Les matières où il reste des notes à mettre d'abord.
const openFirst = (a: Course, b: Course) => Number(Boolean(a.termine)) - Number(Boolean(b.termine));
const allDone = (list: Course[]) => list.every((course) => course.termine);
const openSubject = (course: Course) => navigateTo(pathForGrades(course.id));

function ByClass({ user, signal }: { user: User | null; signal: number }) {
  const classes = useClassPicker(signal);
  const selected = classes.selected;
  return (
    <>
      <div className="list-tools">{classes.picker}</div>
      {classes.error && <p className="notice warn">{classes.error}</p>}
      {selected ? (
        <ClassSubjects key={selected.id} classe={selected} year={classes.year} user={user} signal={signal} />
      ) : classes.loaded ? <NoClassYet user={user} classes={classes} /> : !classes.error && <LoadingBlock lines={6} />}
    </>
  );
}

/** Les matières de la classe : créer un devoir, ou ouvrir une matière pour voir ses notes. */
function ClassSubjects({ classe, year, user, signal }: { classe: ClassSummary; year: AcademicYear | null; user: User | null; signal: number }) {
  const courses = useLoad<Course[]>(`/academique/cours?classeId=${classe.id}`, signal);
  const [preparing, setPreparing] = useState(false);
  const closed = year?.statut === "CLOTUREE";
  const rows = courses.data ?? [];
  const canPrepare = hasAccess(user, "academics", "edit");
  const ofSemester = (semester: number) => rows.filter((course) => course.matiere.ue.semestre === semester);
  const semesters = [...new Set(rows.map((course) => course.matiere.ue.semestre))].sort((a, b) => Number(allDone(ofSemester(a))) - Number(allDone(ofSemester(b))) || a - b);
  if (!courses.data) return courses.error ? <p className="notice warn">{courses.error}</p> : <LoadingBlock lines={6} />;
  if (!rows.length)
    return (
      <div className="list-empty">
        <p>{canPrepare ? "Cette classe n'a pas encore de matières." : "Aucune matière à noter dans cette classe."}</p>
        {canPrepare && <button type="button" className="primary-button compact" onClick={() => setPreparing(true)}>Ajouter les matières</button>}
        {preparing && <SubjectsWindow classe={classe} year={year} user={user} onClose={() => { setPreparing(false); courses.reload(); }} />}
      </div>
    );
  return (
    <>
      <NewWork courses={rows} allowed={hasAccess(user, "grades", "edit") && !closed} />
      {allDone(rows) && <p className="quiet-note">Toutes les notes de {classe.nom} sont terminées. Pour en mettre dans une autre classe, choisissez-la ci-dessus.</p>}
      {semesters.map((semester) => (
        <section key={semester} className="list-group">
          {semesters.length > 1 && <h2>Semestre {semester}</h2>}
          <ListRows faces={false} onOpen={openSubject} items={ofSemester(semester).map((course) => subjectLine(course))} empty={null} />
        </section>
      ))}
    </>
  );
}

/** Un professeur : ses matières, toutes classes confondues, sans rien choisir. */
function MySubjects({ user, signal }: { user: User | null; signal: number }) {
  const courses = useLoad<Course[]>("/academique/cours", signal);
  const [classId, setClassId] = useState("");
  const rows = courses.data ?? [];
  const ofClass = (id: string) => rows.filter((course) => course.classeId === id).sort(openFirst);
  const classes = [...new Map(rows.map((course) => [course.classeId, course.classeNom])).entries()].sort((a, b) => Number(allDone(ofClass(a[0]))) - Number(allDone(ofClass(b[0]))) || a[1].localeCompare(b[1], "fr"));
  const many = rows.length > 15;
  const chosen = many ? classId || classes[0]?.[0] : "";
  if (!courses.data) return courses.error ? <p className="notice warn">{courses.error}</p> : <LoadingBlock lines={6} />;
  if (!rows.length) return <div className="list-empty"><p>Aucune matière ne vous est encore confiée. L&apos;administration de l&apos;école peut vous en donner une.</p></div>;
  return (
    <>
      <NewWork courses={rows} allowed={hasAccess(user, "grades", "edit")} />
      {many && <div className="list-tools"><select aria-label="Classe" value={chosen} onChange={(event) => setClassId(event.target.value)}>{classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></div>}
      {classes.filter(([id]) => !chosen || id === chosen).map(([id, name]) => (
        <section key={id} className="list-group">
          {!many && <h2>{name}</h2>}
          <ListRows faces={false} onOpen={openSubject} items={ofClass(id).map((course) => subjectLine(course, `Semestre ${course.matiere.ue.semestre}`))} empty={null} />
        </section>
      ))}
    </>
  );
}

// ---------- Créer un devoir ou un examen ----------

function NewWork({ courses, allowed }: { courses: Course[]; allowed: boolean }) {
  const [open, setOpen] = useState(false);
  const free = courses.filter((course) => !course.termine);
  return (
    <>
      <PageActions>{allowed && free.length > 0 && <button type="button" className="primary-button compact" onClick={() => setOpen(true)}><Plus size={18} aria-hidden="true" /> Nouveau devoir ou examen</button>}</PageActions>
      {open && <NewWorkModal subjects={free.map((course) => ({ id: course.id, name: course.matiere.nom, classe: course.classeNom }))} onClose={() => setOpen(false)} />}
    </>
  );
}

// ---------- Une matière ----------

function SubjectPage({ courseId, canEdit, signal }: { courseId: string; canEdit: boolean; signal: number }) {
  const grid = useLoad<Grid>(`/notes/cours/${courseId}`, signal);
  const [section, open] = useSection(["epreuves", "moyennes"] as const, true);
  const [creating, setCreating] = useState(false);
  const data = grid.data;
  if (!data) return <div className="content-scroll sheet"><BackButton to={HOME} label="Notes et devoirs" />{grid.error ? <p className="notice warn">{grid.error}</p> : <LoadingBlock lines={6} />}</div>;
  const expected = data.etudiants.filter((student) => !student.dispense).length;
  const editable = canEdit && !data.verrouille;
  const line = (work: Work): ListItem<Work> => ({ key: work.id, name: work.libelle, detail: [work.type === "CONTROLE" || work.libelle === WORK_NAMES[work.type] ? "" : WORK_NAMES[work.type], whenOf(work), `sur ${Number(work.bareme)}`].filter(Boolean).join(" · "), marks: [workState(work, expected, Boolean(data.anonymatObligatoire))], row: work });
  const { matiere, classeNom, enseignant } = data.cours;
  const create = <button type="button" className="primary-button compact" onClick={() => setCreating(true)}><Plus size={18} aria-hidden="true" /> Nouveau devoir ou examen</button>;
  return (
    <div className="content-scroll sheet">
      <BackButton to={HOME} label="Notes et devoirs" />
      <header className="sheet-head">
        <div className="sheet-who"><h1>{matiere.nom}</h1><p>{classeNom} · {enseignant ?? "Pas encore de professeur"}</p></div>
        <div className="sheet-actions">{editable && data.evaluations.length > 0 && create}{section === "moyennes" && data.etudiants.length > 0 && <button type="button" className="secondary-button" onClick={() => printAverages(data)}><Printer size={18} aria-hidden="true" /> Imprimer</button>}</div>
      </header>
      {data.verrouille && <p className="notice"><span>Le semestre est terminé : ces notes ne changent plus.</span></p>}
      <nav className="page-tabs" aria-label="Dans cette matière">
        <div className="page-tabs-list">
          <button type="button" className={`page-tab${section === "epreuves" ? " current" : ""}`} aria-current={section === "epreuves" ? "page" : undefined} onClick={() => open("epreuves")}>Devoirs et examens</button>
          <button type="button" className={`page-tab${section === "moyennes" ? " current" : ""}`} aria-current={section === "moyennes" ? "page" : undefined} onClick={() => open("moyennes")}>Moyennes</button>
        </div>
      </nav>
      {section === "epreuves"
        ? <div className="sheet-part"><ListRows faces={false} items={data.evaluations.map(line)} onOpen={(work) => navigateTo(pathForGrades(courseId, work.id))} empty={<><p>Pas encore de devoir ni d&apos;examen dans cette matière.</p>{editable && create}</>} /></div>
        : <Averages grid={data} />}
      {creating && <NewWorkModal subjects={[{ id: courseId, name: matiere.nom, classe: classeNom }]} courseId={courseId} onClose={() => setCreating(false)} />}
    </div>
  );
}

const cellOf = (grid: Grid, student: Grid["etudiants"][number], work: Work) => {
  const note = student.notes.find((item) => item.evaluationId === work.id);
  return note?.absent ? "Absent" : noteText(note?.valeur) || "—";
};
const averageOf = (student: Grid["etudiants"][number]) => (student.dispense ? "Déjà acquise" : student.moyenne === null ? "—" : number(student.moyenne));

/** Toutes les notes de la matière et la moyenne de chacun ; ce qu'on voit est ce qui s'imprime. */
function Averages({ grid }: { grid: Grid }) {
  if (!grid.etudiants.length) return <div className="list-empty"><p>Il n&apos;y a pas encore d&apos;étudiant dans cette classe.</p></div>;
  if (!grid.evaluations.length) return <div className="list-empty"><p>Les moyennes apparaissent quand il y a des notes.</p></div>;
  return (
    <div className="sheet-part">
      <div className="table-wrap">
        <table className="plain-table notes-table">
          <thead><tr><th>Étudiant</th>{grid.evaluations.map((work) => <th key={work.id}>{work.libelle}{Number(work.bareme) !== 20 && <small> sur {Number(work.bareme)}</small>}{work.anonyme && work.statut !== "VALIDEE" && <small> (cachées jusqu&apos;à la validation)</small>}</th>)}<th>Moyenne</th></tr></thead>
          <tbody>
            {grid.etudiants.map((student) => (
              <tr key={student.inscriptionId}>
                <td>{personName(student.personne)}</td>
                {grid.evaluations.map((work) => <td key={work.id}>{student.dispense ? "" : cellOf(grid, student, work)}</td>)}
                <td className={student.moyenne !== null && student.moyenne < 10 ? "tone-bad" : undefined}><strong>{averageOf(student)}</strong></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="quiet-note">Les devoirs comptent pour {grid.poidsControleContinu} %, l&apos;examen pour {100 - grid.poidsControleContinu} %. La moyenne apparaît quand toutes les notes de l&apos;étudiant sont mises.</p>
    </div>
  );
}

function printAverages(grid: Grid) {
  // La feuille est large de 267 mm : les épreuves se partagent ce que laissent le nom et la moyenne.
  const width = Math.min(34, Math.floor((267 - 78 - 27) / Math.max(1, grid.evaluations.length)));
  void printTask("Préparation des moyennes…", () => tablePdf({
    title: "NOTES ET MOYENNES",
    subtitle: `${grid.cours.matiere.nom} · ${grid.cours.classeNom} · ${grid.cours.annee}`,
    columns: [{ label: "Étudiant", width: 78 }, ...grid.evaluations.map((work) => ({ label: work.libelle.slice(0, Math.max(6, Math.floor(width / 2))), width, align: "center" as const })), { label: "Moyenne", width: 27, align: "center" as const }],
    rows: grid.etudiants.map((student) => [personName(student.personne), ...grid.evaluations.map((work) => (student.dispense ? "" : cellOf(grid, student, work))), averageOf(student)]),
    fileName: `${fileSlug(`moyennes-${grid.cours.matiere.nom}-${grid.cours.classeNom}`)}.pdf`,
  }));
}
