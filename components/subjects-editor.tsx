"use client";

import { FormEvent, useState } from "react";
import { CalendarClock, Copy, FileUp, Plus } from "lucide-react";
import { CopyCurriculum, ImportCurriculum, copyMessage } from "@/components/curriculum-tools";
import { type AcademicYear, type CopyResult, type Curriculum, type Level, type Program, type Subject, type Unit, codeFor } from "@/lib/school";
import { askConfirm, toast } from "@/components/feedback";
import { HireWindow } from "@/components/staff-windows";
import { ActionMenu, FormActions, LoadingBlock, Modal, number, personName, send, useAction, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { User } from "@/lib/types";
import { de } from "@/lib/words";

// Les matières d'une filière et d'un niveau. Ouvert depuis une classe, on y
// choisit aussi le professeur de chaque matière : tout se fait au même endroit.

type Course = { id: string; enseignantId: string | null; enseignant: { id: string; nom: string; prenom: string } | null; heuresFaites: number; matiere: { id: string } };
type Teacher = { id: string; nom: string; prenom: string };
type Editing = { kind: "matiere"; unit?: Unit; subject?: Subject } | { kind: "unite"; unit: Unit } | null;

const NEW_UNIT = "nouvelle";
export function SubjectsEditor({ year, programId, level, classId, user, signal = 0, onChanged }: { year: AcademicYear | null; programId: string; level: string; classId?: string; user: User | null; signal?: number; onChanged?: () => void }) {
  const canEdit = hasAccess(user, "academics", "edit") && year?.statut !== "CLOTUREE";
  const [semester, setSemester] = useKept<1 | 2>("matieres:semestre", 1);
  const curriculum = useLoad<Curriculum>(`/academique/maquette?filiereId=${programId}&niveau=${encodeURIComponent(level)}${year ? `&anneeId=${year.id}` : ""}`, signal);
  const courses = useLoad<Course[]>(classId ? `/academique/cours?classeId=${classId}` : null, signal);
  const teachers = useLoad<{ data: Teacher[] }>(classId && canEdit ? "/rh/employes?categorie=ENSEIGNANT&statut=ACTIF&limit=200" : null);
  const years = useLoad<AcademicYear[]>(canEdit ? "/academique/annees" : null);
  const programs = useLoad<Program[]>(canEdit ? "/academique/filieres" : null);
  const levels = useLoad<Level[]>(canEdit ? "/academique/niveaux" : null);
  const [editing, setEditing] = useState<Editing>(null);
  const [tool, setTool] = useState<"copier" | "importer" | "reprendre" | null>(null);
  const [hiring, setHiring] = useState<string | null>(null);
  const action = useAction();
  const units = curriculum.data?.unites ?? [];
  const shown = units.filter((unit) => unit.semestre === semester);
  const total = curriculum.data?.credits.find((item) => item.semestre === semester)?.total ?? 0;
  const others = (years.data ?? []).filter((item) => item.id !== year?.id);
  const courseOf = (subject: Subject) => courses.data?.find((course) => course.matiere.id === subject.id);
  const reload = () => { curriculum.reload(); courses.reload(); onChanged?.(); };
  const assign = (course: Course, teacherId: string) => action.run(async () => {
    await send(`/academique/cours/${course.id}`, "PATCH", { enseignantId: teacherId || null }, true);
    toast(teacherId ? "Professeur enregistré." : "Cette matière n'a plus de professeur.");
    courses.reload();
    onChanged?.();
  });
  const label = `${programs.data?.find((item) => item.id === programId)?.nom ?? ""} ${level}${year ? `, ${year.libelle}` : ""}`.trim();
  const target = { yearId: year?.id ?? "", programId, level };
  if (curriculum.error && !curriculum.data) return <p className="notice warn">{curriculum.error}</p>;
  return (
    <>
      <div className="list-tools">
        <div className="pill-choices" role="radiogroup" aria-label="Semestre">
          {([1, 2] as const).map((value) => <button key={value} type="button" role="radio" aria-checked={semester === value} onClick={() => setSemester(value)}>Semestre {value} {curriculum.data && <b>{units.filter((unit) => unit.semestre === value).reduce((sum, unit) => sum + unit.matieres.length, 0)}</b>}</button>)}
        </div>
        {canEdit && <div className="tools-end">
          <button type="button" className={units.length ? "secondary-button" : "primary-button compact"} onClick={() => setEditing({ kind: "matiere" })}><Plus size={18} aria-hidden="true" /> Ajouter une matière</button>
          <ActionMenu label="Autres actions" actions={[
            ...(year && others.length ? [{ label: "Reprendre d'une autre année", hint: "Copie les matières d'une année passée", icon: CalendarClock, onClick: () => setTool("reprendre") }] : []),
            ...(units.length ? [{ label: "Copier vers d'autres filières", hint: "Quand plusieurs filières suivent les mêmes cours", icon: Copy, onClick: () => setTool("copier") }] : []),
            { label: "Ajouter depuis Excel", hint: "Une feuille à remplir, une matière par ligne", icon: FileUp, onClick: () => setTool("importer") },
          ]} />
        </div>}
      </div>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {!curriculum.data ? <LoadingBlock lines={5} /> : !shown.length ? (
        <div className="list-empty">
          <p>{units.length ? `Aucune matière au semestre ${semester}.` : "Aucune matière pour l'instant : sans matière, on ne peut ni faire l'emploi du temps ni mettre de notes."}</p>
          {canEdit && <button type="button" className="primary-button compact" onClick={() => setEditing({ kind: "matiere" })}><Plus size={18} aria-hidden="true" /> Ajouter une matière</button>}
        </div>
      ) : (
        <>
          {shown.map((unit) => (
            <section key={unit.id} className="subject-unit">
              <header><h3>{unit.nom}</h3><span>{unit.credits} crédit{unit.credits > 1 ? "s" : ""}</span>{canEdit && <button type="button" className="link-button" onClick={() => setEditing({ kind: "unite", unit })}>Modifier</button>}</header>
              <ul className="subject-lines">
                {unit.matieres.map((subject) => {
                  const course = courseOf(subject);
                  return (
                    <li key={subject.id} data-off={!subject.actif || undefined}>
                      <button type="button" className="subject-name" disabled={!canEdit} onClick={() => setEditing({ kind: "matiere", unit, subject })}>
                        <strong>{subject.nom}</strong>
                        <small>{!subject.actif ? "Pas enseignée cette année · " : ""}Coefficient {number(subject.coefficient)}{course ? ` · ${number(course.heuresFaites, 1)} h faites${subject.volumeHoraire ? ` sur ${subject.volumeHoraire} h` : ""}` : subject.volumeHoraire ? ` · ${subject.volumeHoraire} h de cours` : ""}</small>
                      </button>
                      {classId && course && (canEdit ? (
                        <select aria-label={`Professeur ${de(subject.nom)}`} disabled={action.busy} data-empty={!course.enseignantId || undefined} value={course.enseignantId ?? ""} onChange={(event) => (event.target.value === "nouveau" ? setHiring(course.id) : void assign(course, event.target.value))}>
                          <option value="">Choisir le professeur</option>
                          {course.enseignant && !teachers.data?.data.some((item) => item.id === course.enseignantId) && <option value={course.enseignant.id}>{personName(course.enseignant)}</option>}
                          {(teachers.data?.data ?? []).map((teacher) => <option key={teacher.id} value={teacher.id}>{personName(teacher)}</option>)}
                          {hasAccess(user, "hr", "edit") && <option value="nouveau">Ajouter un professeur…</option>}
                        </select>
                      ) : <span className="subject-teacher">{course.enseignant ? personName(course.enseignant) : "Pas encore de professeur"}</span>)}
                    </li>
                  );
                })}
                {!unit.matieres.length && <li><span className="quiet-note">Aucune matière dans cette unité.</span></li>}
              </ul>
            </section>
          ))}
          <p className="quiet-note">Total du semestre : {total} crédits{total === 30 ? "." : ` sur 30.${total < 30 ? ` Il en manque ${30 - total}.` : ` Il y en a ${total - 30} de trop.`}`}{canEdit ? " Touchez une matière pour la corriger." : ""}</p>
        </>
      )}
      {editing?.kind === "matiere" && <SubjectModal units={units} semester={semester} editing={editing} yearId={year?.id} programId={programId} level={level} onClose={() => setEditing(null)} onSaved={reload} />}
      {editing?.kind === "unite" && <UnitModal unit={editing.unit} onClose={() => setEditing(null)} onSaved={reload} />}
      {hiring && <HireWindow user={user} category="ENSEIGNANT_VACATAIRE" onClose={() => setHiring(null)} onCreated={(id) => { const course = courses.data?.find((item) => item.id === hiring); setHiring(null); teachers.reload(); if (course) void assign(course, id); }} />}
      {tool === "copier" && <CopyCurriculum source={target} units={units} years={years.data ?? []} programs={programs.data ?? []} levels={(levels.data ?? []).filter((item) => item.actif)} onClose={() => setTool(null)} onDone={reload} />}
      {tool === "importer" && <ImportCurriculum target={target} label={label} units={units} onClose={() => setTool(null)} onDone={reload} />}
      {tool === "reprendre" && year && <CarryOverModal year={year} years={others} onClose={() => setTool(null)} onDone={reload} />}
    </>
  );
}

/** Les matières d'une classe et leurs professeurs, ouvertes par-dessus l'écran où elles manquent. */
export function SubjectsWindow({ classe, year, user, onClose }: { classe: { id: string; nom: string; niveau: string; filiere: { id: string } }; year: AcademicYear | null; user: User | null; onClose: () => void }) {
  return (
    <Modal wide title={`Les matières ${de(classe.nom)}`} onClose={onClose}>
      <div className="entity-form">
        <SubjectsEditor year={year} programId={classe.filiere.id} level={classe.niveau} classId={classe.id} user={user} />
        <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>C&apos;est fini</button></div>
      </div>
    </Modal>
  );
}

function SubjectModal({ units, semester, editing, yearId, programId, level, onClose, onSaved }: { units: Unit[]; semester: 1 | 2; editing: { unit?: Unit; subject?: Subject }; yearId?: string; programId: string; level: string; onClose: () => void; onSaved: () => void }) {
  const { subject } = editing;
  const choices = units.filter((unit) => unit.semestre === semester);
  const [form, setForm] = useState({ nom: subject?.nom ?? "", coefficient: subject ? String(Number(subject.coefficient)) : "1", volumeHoraire: subject?.volumeHoraire ? String(subject.volumeHoraire) : "", unit: editing.unit?.id ?? choices[0]?.id ?? NEW_UNIT, unitName: "", credits: "" });
  const [again, setAgain] = useState(0);
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const more = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("name") === "encore";
    void action.run(async () => {
      const values = { nom: form.nom.trim(), coefficient: form.coefficient, volumeHoraire: form.volumeHoraire || "0" };
      if (subject) await send(`/academique/matieres/${subject.id}`, "PATCH", { code: subject.code, ...values }, true);
      else {
        let unitId = form.unit;
        if (unitId === NEW_UNIT) {
          const unit = await send<{ id: string }>("/academique/unites", "POST", { anneeAcademiqueId: yearId, filiereId: programId, niveau: level, semestre: semester, code: codeFor(form.unitName, units.map((item) => item.code)), nom: form.unitName.trim(), credits: form.credits }, true);
          unitId = unit.id;
        }
        const used = units.find((item) => item.id === unitId)?.matieres.map((item) => item.code) ?? [];
        await send("/academique/matieres", "POST", { ueId: unitId, code: codeFor(values.nom, used), ...values }, true);
        set({ unit: unitId });
      }
      toast(subject ? "Matière corrigée." : `${values.nom} est ajoutée.`);
      onSaved();
      if (more) { set({ nom: "" }); setAgain(again + 1); } else onClose();
    });
  };
  const remove = async () => {
    if (!subject || !(await askConfirm({ title: `Retirer ${subject.nom} ?`, message: "Elle n'a encore ni cours ni note : rien d'autre ne change.", confirmLabel: "Retirer", danger: true }))) return;
    void action.run(async () => { await send(`/academique/matieres/${subject.id}`, "DELETE", undefined, true); toast("Matière retirée."); onSaved(); onClose(); });
  };
  return (
    <Modal title={subject ? "Corriger la matière" : `Ajouter une matière au semestre ${semester}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Nom de la matière<input key={again} required autoFocus minLength={2} maxLength={160} autoComplete="off" value={form.nom} onChange={(event) => set({ nom: event.target.value })} /></label>
        <div className="form-grid">
          <label>Coefficient<input required type="number" min="0.25" max="20" step="0.25" value={form.coefficient} onChange={(event) => set({ coefficient: event.target.value })} /></label>
          <label>Heures de cours prévues (facultatif)<input type="number" min="0" max="1000" value={form.volumeHoraire} onChange={(event) => set({ volumeHoraire: event.target.value })} /></label>
        </div>
        {!subject && (
          <>
            {choices.length > 0 && <label>Dans quelle unité ?<select value={form.unit} onChange={(event) => set({ unit: event.target.value })}>{choices.map((unit) => <option key={unit.id} value={unit.id}>{unit.nom} ({unit.credits} crédits)</option>)}<option value={NEW_UNIT}>Une nouvelle unité…</option></select></label>}
            {form.unit === NEW_UNIT && (
              <div className="form-grid">
                <label>Nom de l&apos;unité<input required minLength={2} maxLength={160} value={form.unitName} placeholder="Un groupe de matières" onChange={(event) => set({ unitName: event.target.value })} /></label>
                <label>Crédits de l&apos;unité<input required type="number" min="1" max="60" value={form.credits} onChange={(event) => set({ credits: event.target.value })} /></label>
              </div>
            )}
          </>
        )}
        {subject && (
          <div className="sheet-links">
            <button type="button" className="link-button" disabled={action.busy} onClick={() => void action.run(async () => { await send(`/academique/matieres/${subject.id}`, "PATCH", { actif: !subject.actif }, true); toast(subject.actif ? "Elle n'est plus enseignée cette année." : "Elle est de nouveau enseignée."); onSaved(); onClose(); })}>{subject.actif ? "Ne plus l'enseigner" : "L'enseigner de nouveau"}</button>
            {!subject.commencee && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Retirer</button>}
          </div>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {subject ? <FormActions busy={action.busy} onCancel={onClose} /> : (
          <div className="form-actions">
            <button type="submit" name="encore" className="secondary-button" disabled={action.busy}>Ajouter et continuer</button>
            <button type="submit" className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : "Ajouter"}</button>
          </div>
        )}
      </form>
    </Modal>
  );
}

function UnitModal({ unit, onClose, onSaved }: { unit: Unit; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(unit.nom);
  const [credits, setCredits] = useState(String(unit.credits));
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => { await send(`/academique/unites/${unit.id}`, "PATCH", { code: unit.code, nom: name.trim(), credits }, true); toast("Unité corrigée."); onSaved(); onClose(); });
  };
  const remove = async () => {
    if (!(await askConfirm({ title: `Retirer l'unité ${unit.nom} ?`, message: "Elle ne contient aucune matière.", confirmLabel: "Retirer", danger: true }))) return;
    void action.run(async () => { await send(`/academique/unites/${unit.id}`, "DELETE", undefined, true); toast("Unité retirée."); onSaved(); onClose(); });
  };
  return (
    <Modal title="Corriger l'unité" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Nom de l&apos;unité<input required minLength={2} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Crédits<input required type="number" min="1" max="60" value={credits} onChange={(event) => setCredits(event.target.value)} /></label>
        {!unit.matieres.length && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Retirer cette unité</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Reprend, dans l'année ouverte, les matières d'une autre année ; rien n'est remplacé. */
function CarryOverModal({ year, years, onClose, onDone }: { year: AcademicYear; years: AcademicYear[]; onClose: () => void; onDone: () => void }) {
  const [from, setFrom] = useState(years[0]?.id ?? "");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const result = await send<CopyResult>("/academique/maquette/reconduire", "POST", { sourceAnneeId: from, cibleAnneeId: year.id }, true);
      toast(copyMessage(result));
      onDone();
      onClose();
    });
  };
  return (
    <Modal title="Reprendre d'une autre année" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Quelle année ?<select value={from} onChange={(event) => setFrom(event.target.value)}>{years.map((item) => <option key={item.id} value={item.id}>{item.libelle}</option>)}</select></label>
        <p className="quiet-note">Les matières de toutes les filières de cette année sont copiées en {year.libelle}. Celles qui existent déjà ne changent pas.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!from} label="Reprendre les matières" onCancel={onClose} />
      </form>
    </Modal>
  );
}
