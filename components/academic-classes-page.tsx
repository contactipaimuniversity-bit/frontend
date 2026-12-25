"use client";

import { FormEvent, useState } from "react";
import { FileText, IdCard, KeyRound, Plus, Split as SplitIcon, UserPlus } from "lucide-react";
import { NoYear, YearModal } from "@/components/academic-structure-page";
import { toast } from "@/components/feedback";
import { ListItem, ListRows, StudentRows } from "@/components/student-rows";
import { GiveCodesModal, MissingCardsModal, Placed, PlacedModal, ProgramPicker, placeAll, printCards } from "@/components/student-windows";
import { SubjectsEditor } from "@/components/subjects-editor";
import { ActionMenu, BackButton, FormActions, LoadingBlock, Modal, PageActions, PillChoice, SearchBox, number, personName, send, useAction, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import type { MissingCard } from "@/lib/cards";
import { rosterPdf } from "@/lib/pdf-docs";
import { ClassSection, navigateTo, pathForClass, pathForDossier, pathForStudent, pathForView, replaceAddress } from "@/lib/routes";
import { AcademicYear, Level, Pole, Program } from "@/lib/school";
import { StudentsList, findStudents, left, studentsPath } from "@/lib/students";
import { User } from "@/lib/types";
import { phoneText } from "@/lib/words";

// Les classes, et dans chacune tout ce qui la concerne : ses étudiants, ses
// matières avec leurs professeurs, et les absences.

export type Student = { id: string; nom: string; prenom: string; matricule?: string | null; sexe?: string | null; telephone?: string | null; dateNaissance?: string | null; lieuNaissance?: string | null };
export type ClassSummary = { id: string; nom: string; niveau: string; groupe: string; capacite?: number | null; effectif: number; filiere: Program; _count: { cours: number }; deliberations: Array<{ semestre: number; statut: string }> };
export type ClassList = { annee: AcademicYear | null; classes: ClassSummary[] };
type ClassDetail = ClassSummary & { anneeAcademique: AcademicYear; inscriptions: Array<{ id: string; statut: string; filiere: string; personne: Student }> };
export type Course = {
  id: string;
  classeId: string;
  classeNom: string;
  enseignantId?: string | null;
  enseignant?: { id: string; nom: string; prenom: string } | null;
  matiere: { id: string; code: string; nom: string; coefficient: string; volumeHoraire: number; ue: { code: string; semestre: number } };
  heuresFaites: number;
  /** Semestre validé ou année terminée : ses notes ne changent plus. */
  termine?: boolean;
  _count: { evaluations: number };
};

const plural = (total: number, one: string, many = `${one}s`) => `${total} ${total > 1 ? many : one}`;
const byName = (a: ClassSummary, b: ClassSummary) => a.nom.localeCompare(b.nom, "fr", { numeric: true });

/** La classe sur laquelle on travaille. Elle reste choisie d'un écran à l'autre. */
const yearValidated = (item: ClassSummary) => [1, 2].every((semester) => item.deliberations.some((jury) => jury.semestre === semester && jury.statut === "CLOTUREE"));

export function useClassPicker(signal: number) {
  const [yearId, setYearId] = useKept("classe:annee", "");
  const [classId, setClassId] = useKept("classe:choisie", "");
  const years = useLoad<AcademicYear[]>("/academique/annees", signal);
  const list = useLoad<ClassList>(`/academique/classes${yearId ? `?anneeId=${yearId}` : ""}`, signal);
  const classes = [...(list.data?.classes ?? [])].sort(byName);
  // Un autre écran peut demander une classe précise (?classe=…).
  useAutoOpen("classe", setClassId);
  // Les classes où il y a des étudiants d'abord : les autres attendent en bas de la liste.
  const filled = classes.filter((item) => item.effectif > 0);
  const empty = classes.filter((item) => !item.effectif);
  // Sans choix, une classe où il reste du travail : pas celle dont les deux semestres sont validés.
  const taught = filled.filter((item) => item._count.cours);
  const selected = classes.find((item) => item.id === classId) ?? taught.find((item) => !yearValidated(item)) ?? taught[0] ?? filled[0] ?? classes[0] ?? null;
  const picker = (
    <>
      {classes.length > 0 && (
        <select aria-label="Classe" value={selected?.id ?? ""} onChange={(event) => setClassId(event.target.value)}>
          {filled.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
          {empty.length > 0 && <optgroup label="Classes vides">{empty.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</optgroup>}
        </select>
      )}
      {(years.data?.length ?? 0) > 1 && (
        <select aria-label="Année" value={list.data?.annee?.id ?? ""} onChange={(event) => { setYearId(event.target.value); setClassId(""); }}>
          {years.data!.map((year) => <option key={year.id} value={year.id}>{year.libelle}</option>)}
        </select>
      )}
    </>
  );
  return { picker, selected, year: list.data?.annee ?? null, classes, choose: setClassId, reload: list.reload, error: list.error || years.error, loaded: Boolean(list.data) };
}

/** Aucune classe : on la crée ici même, puis on continue ce qu'on faisait. */
export function NoClassYet({ user, classes }: { user: User | null; classes: ReturnType<typeof useClassPicker> }) {
  const [creating, setCreating] = useState(false);
  if (!classes.year) return <NoYear user={user} onOpened={classes.reload} />;
  return (
    <div className="list-empty">
      <p>Il n&apos;y a pas encore de classe cette année.</p>
      {hasAccess(user, "academics", "edit") && <button type="button" className="primary-button compact" onClick={() => setCreating(true)}>Créer une classe</button>}
      {creating && <ClassModal year={classes.year} classes={classes.classes} onClose={() => setCreating(false)} onSaved={(id) => { classes.choose(id); classes.reload(); }} />}
    </div>
  );
}

export function AcademicClassesPage({ user, refreshSignal, classId, classSection }: { user: User | null; refreshSignal: number; classId: string | null; classSection: ClassSection | null }) {
  return classId ? <ClassPage key={classId} classId={classId} section={classSection ?? "etudiants"} user={user} signal={refreshSignal} /> : <ClassesPage user={user} signal={refreshSignal} />;
}

// ---------- Toutes les classes ----------

function ClassesPage({ user, signal }: { user: User | null; signal: number }) {
  const canEdit = hasAccess(user, "academics", "edit");
  const [yearId, setYearId] = useKept("classe:annee", "");
  const years = useLoad<AcademicYear[]>("/academique/annees", signal);
  const poles = useLoad<Pole[]>("/academique/poles", signal);
  const list = useLoad<ClassList>(`/academique/classes${yearId ? `?anneeId=${yearId}` : ""}`, signal);
  const students = useLoad<StudentsList>(studentsPath(), signal);
  const [creating, setCreating] = useState(false);
  const [opening, setOpening] = useState(false);
  const [showEmpty, setShowEmpty] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const action = useAction();
  useAutoOpen("nouveau", () => setCreating(true));
  const year = list.data?.annee ?? null;
  const editable = canEdit && Boolean(year) && year?.statut !== "CLOTUREE";
  const all = [...(list.data?.classes ?? [])].sort(byName);
  const filled = all.filter((item) => item.effectif > 0);
  const empty = all.filter((item) => !item.effectif);
  const waiting = year && students.data?.annee === year.libelle ? students.data.etudiants.filter((row) => !row.classe && !left(row) && !row._offline) : [];
  const poleOf = (item: ClassSummary) => item.filiere.pole?.nom ?? "Autres classes";
  const order = [...(poles.data ?? []).map((pole) => pole.nom), "Autres classes"];
  const groups = order.map((name) => ({ name, rows: filled.filter((item) => poleOf(item) === name) })).filter((group) => group.rows.length);
  const reload = () => { list.reload(); students.reload(); };
  const place = () => action.run(async () => { setPlaced(await placeAll(waiting.map((row) => row.inscriptionId))); reload(); });
  const row = (item: ClassSummary): ListItem<ClassSummary> => {
    const full = Boolean(item.capacite) && item.effectif >= item.capacite!;
    return { key: item.id, name: item.nom, detail: item.capacite ? `${plural(item.effectif, "étudiant")} sur ${plural(item.capacite, "place")}` : plural(item.effectif, "étudiant"), marks: [...(!item._count.cours ? [{ text: "Pas de matières", tone: "wait" as const }] : []), ...(full ? [{ text: "Complète", tone: "off" as const }] : [])], row: item };
  };
  const openClass = (item: ClassSummary) => navigateTo(pathForClass(item.id, item._count.cours ? undefined : "cours"));
  return (
    <div className="content-scroll">
      <PageActions>{editable && <button type="button" className="primary-button compact" onClick={() => setCreating(true)}><Plus size={18} aria-hidden="true" /> Créer une classe</button>}</PageActions>
      {(years.data?.length ?? 0) > 1 && <div className="list-tools"><select aria-label="Année" value={year?.id ?? ""} onChange={(event) => setYearId(event.target.value)}>{years.data!.map((item) => <option key={item.id} value={item.id}>Année {item.libelle}</option>)}</select></div>}
      {list.error && !list.data && <p className="notice warn">{list.error}</p>}
      {waiting.length > 0 && (
        <p className="notice warn"><span>{waiting.length > 1 ? `${waiting.length} étudiants n'ont pas encore de classe.` : "Un étudiant n'a pas encore de classe."}</span>
          {(canEdit || hasAccess(user, "enrollments", "edit")) && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void place()}>{action.busy ? "Un instant…" : waiting.length > 1 ? "Les mettre en classe" : "Mettre en classe"}</button>}
          <button type="button" className="link-button" onClick={() => navigateTo("/academique/etudiants?classe=aucune")}>Voir la liste</button>
        </p>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {!list.data ? !list.error && <LoadingBlock lines={6} /> : !year ? (
        <div className="list-empty"><p>Aucune année scolaire n&apos;est ouverte. Ouvrez l&apos;année en cours, puis créez les classes.</p>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpening(true)}>Ouvrir une année</button>}</div>
      ) : !all.length ? (
        <div className="list-empty"><p>Aucune classe pour l&apos;année {year.libelle}.</p>{editable && <button type="button" className="primary-button compact" onClick={() => setCreating(true)}>Créer une classe</button>}</div>
      ) : groups.map((group) => (
        <section key={group.name} className="list-group">
          {groups.length > 1 && <h2>{group.name} <b>{group.rows.length}</b></h2>}
          <ListRows faces={false} onOpen={openClass} items={group.rows.map(row)} empty={null} />
        </section>
      ))}
      {empty.length > 0 && (showEmpty || !filled.length ? (
        <section className="list-group"><h2>Classes sans étudiant <b>{empty.length}</b></h2><ListRows faces={false} onOpen={openClass} items={empty.map(row)} empty={null} /></section>
      ) : <button type="button" className="link-button" onClick={() => setShowEmpty(true)}>Voir aussi {empty.length > 1 ? `les ${empty.length} classes sans étudiant` : "la classe sans étudiant"}</button>)}
      {creating && year && <ClassModal year={year} classes={all} onClose={() => setCreating(false)} onSaved={(id) => { list.reload(); navigateTo(pathForClass(id)); }} />}
      {opening && <YearModal known={years.data ?? []} onClose={() => setOpening(false)} onSaved={() => { years.reload(); reload(); }} />}
      {placed && <PlacedModal result={placed} onOpen={(id) => navigateTo(pathForDossier({ type: "inscription", id }))} onClose={() => setPlaced(null)} />}
    </div>
  );
}

/** Créer une classe : la filière, le niveau, et c'est tout. Le système la nomme. */
export function ClassModal({ year, classes, onClose, onSaved }: { year: AcademicYear; classes: ClassSummary[]; onClose: () => void; onSaved: (id: string) => void }) {
  const programs = useLoad<Program[]>("/academique/filieres");
  const levels = useLoad<Level[]>("/academique/niveaux");
  const [programId, setProgramId] = useState("");
  const [level, setLevel] = useState("");
  const [seats, setSeats] = useState("");
  const action = useAction();
  const open = (programs.data ?? []).filter((item) => item.actif);
  // Les cours communs d'un pôle ont leur propre classe : ils sont proposés comme les autres.
  const program = open.find((item) => item.id === programId);
  const used = classes.filter((item) => item.filiere.id === programId && item.niveau === level).map((item) => item.groupe);
  const group = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((letter) => !used.includes(letter)) ?? "Z";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!programId || !level) return action.setError("Choisissez la filière et le niveau.");
    void action.run(async () => {
      const created = await send<{ id: string }>("/academique/classes", "POST", { anneeAcademiqueId: year.id, filiereId: programId, niveau: level, groupe: group, capacite: seats || null }, true);
      toast("Classe créée.");
      onClose();
      onSaved(created.id);
    });
  };
  return (
    <Modal title="Créer une classe" onClose={onClose}>
      {!programs.data || !levels.data ? <LoadingBlock lines={4} /> : (
        <form className="entity-form" onSubmit={submit}>
          <PillChoice label="Niveau" value={level} onChange={setLevel} choices={levels.data.filter((item) => item.actif).map((item) => ({ value: item.code, label: item.code }))} />
          <ProgramPicker label="Filière" value={programId} onChange={setProgramId} programs={open} />
          <label>Nombre de places (facultatif)<input type="number" min="1" value={seats} onChange={(event) => setSeats(event.target.value)} /></label>
          {program && level && used.length > 0 && <p className="notice">Il y a déjà {used.length > 1 ? "des classes" : "une classe"} {program.nom} {level}. Celle-ci sera le groupe {group}.</p>}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} label="Créer la classe" onCancel={onClose} />
        </form>
      )}
    </Modal>
  );
}

// ---------- Une classe ----------

const TABS: Array<[ClassSection, string]> = [["etudiants", "Étudiants"], ["cours", "Matières et professeurs"], ["assiduite", "Absences"]];

function ClassPage({ classId, section, user, signal }: { classId: string; section: ClassSection; user: User | null; signal: number }) {
  const detail = useLoad<ClassDetail>(`/academique/classes/${classId}`, signal);
  const classe = detail.data;
  const students = useLoad<StudentsList>(classe ? studentsPath(classe.anneeAcademique.libelle) : null, signal);
  const [window, setWindow] = useState<"ajouter" | "codes" | "separer" | null>(null);
  const [missing, setMissing] = useState<MissingCard[] | null>(null);
  const [query, setQuery] = useState("");
  const action = useAction();
  const listPath = pathForView("Classes et étudiants");
  const editable = hasAccess(user, "academics", "edit") && classe?.anneeAcademique.statut !== "CLOTUREE";
  const canCards = hasAccess(user, "enrollments", "edit") || hasAccess(user, "academics", "edit");
  const canCodes = hasAccess(user, "enrollments", "edit") || hasAccess(user, "people", "edit");
  const mine = (students.data?.etudiants ?? []).filter((row) => row.classe?.id === classId);
  const present = mine.filter((row) => !left(row));
  const found = findStudents(present, query);
  const gone = mine.length - present.length;
  const reload = () => { detail.reload(); students.reload(); };
  if (!classe) return <div className="content-scroll sheet"><BackButton to={listPath} />{detail.error ? <p className="notice warn">{detail.error}</p> : <LoadingBlock lines={7} />}</div>;
  const roster = () => action.run(() => rosterPdf({
    title: "LISTE DE LA CLASSE", subtitle: `${classe.nom} · ${classe.anneeAcademique.libelle}`,
    infos: [`Filière : ${classe.filiere.nom} · Niveau : ${classe.niveau}`, plural(present.length, "étudiant")],
    columns: [{ label: "N°", width: 12, align: "center" }, { label: "Matricule", width: 30 }, { label: "Nom", width: 55 }, { label: "Prénom", width: 53 }, { label: "Téléphone", width: 30 }],
    rows: present.map((row, index) => [String(index + 1), row.matricule ?? "", row.nom, row.prenom, phoneText(row.telephone)]),
    fileName: `liste-${classe.nom.replace(/\s+/g, "-")}.pdf`,
  }));
  const cards = () => action.run(async () => { const rest = await printCards(present, classe.nom); if (rest.length) setMissing(rest); reload(); });
  return (
    <div className="content-scroll sheet">
      <BackButton to={listPath} label="Classes" />
      <header className="sheet-head">
        <div className="sheet-who">
          <h1>{classe.nom}</h1>
          <p>{classe.filiere.nom}, {classe.niveau}, année {classe.anneeAcademique.libelle}{classe.anneeAcademique.statut === "CLOTUREE" ? " (terminée)" : ""}</p>
        </div>
        <div className="sheet-actions">
          {editable && <button type="button" className="primary-button compact" onClick={() => setWindow("ajouter")}><UserPlus size={18} aria-hidden="true" /> Ajouter des étudiants</button>}
          {present.length > 0 && <ActionMenu label="Imprimer" actions={[
            { label: "La liste de la classe", hint: "Noms, matricules et téléphones", icon: FileText, onClick: () => void roster() },
            ...(canCards ? [{ label: "Les cartes d'étudiant", hint: "De toute la classe, en une fois", icon: IdCard, onClick: () => void cards() }] : []),
            ...(canCodes ? [{ label: "Les codes d'accès", hint: "Une fiche à découper par étudiant, pour son application", icon: KeyRound, onClick: () => setWindow("codes") }] : []),
          ]} />}
          {editable && classe.filiere.troncCommun && present.length > 0 && <ActionMenu label="Autres actions" actions={[{ label: "Envoyer chacun dans sa filière", hint: "Quand les cours communs sont finis", icon: SplitIcon, onClick: () => setWindow("separer") }]} />}
        </div>
      </header>
      <nav className="page-tabs" aria-label={classe.nom}><div className="page-tabs-list">
        {TABS.map(([key, label]) => <button key={key} type="button" className={`page-tab${key === section ? " current" : ""}`} aria-current={key === section ? "page" : undefined} onClick={() => replaceAddress(pathForClass(classId, key))}>{label}</button>)}
      </div></nav>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {section === "etudiants" && (
        <>
          {present.length > 12 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher dans la classe" near={found.near} /></div>}
          {students.error && !students.data && <p className="notice warn">{students.error}</p>}
          <StudentRows key={query} showClass={false} rows={students.data ? found.rows : students.error ? [] : null}
            onOpen={(row) => navigateTo(pathForStudent(row.personneId))}
            empty={query ? <p>Personne ne correspond à « {query} ».</p> : <><p>Aucun étudiant dans cette classe pour l&apos;instant.</p>{editable && <button type="button" className="primary-button compact" onClick={() => setWindow("ajouter")}>Ajouter des étudiants</button>}</>} />
          <p className="quiet-note">{[present.length ? `${plural(present.length, "étudiant")}${classe.capacite ? ` sur ${plural(classe.capacite, "place")}` : ""}.` : "", gone ? `${gone > 1 ? `${gone} ont` : "Un étudiant a"} quitté l'école.` : ""].filter(Boolean).join(" ")}</p>
        </>
      )}
      {section === "cours" && <SubjectsEditor year={classe.anneeAcademique} programId={classe.filiere.id} level={classe.niveau} classId={classId} user={user} signal={signal} />}
      {section === "assiduite" && <AbsencesTab classId={classId} signal={signal} />}
      {window === "ajouter" && <AddStudentsModal classId={classId} name={classe.nom} onClose={() => setWindow(null)} onSaved={reload} />}
      {window === "codes" && <GiveCodesModal rows={present} name={classe.nom} onClose={() => setWindow(null)} onDone={reload} />}
      {window === "separer" && <SplitModal classId={classId} name={classe.nom} onClose={() => setWindow(null)} onSaved={reload} />}
      {missing && <MissingCardsModal missing={missing} onOpen={(id) => navigateTo(pathForDossier({ type: "inscription", id }))} onClose={() => setMissing(null)} />}
    </div>
  );
}

type Attendance = { heuresTenues: number; seuil: number; etudiants: Array<{ inscriptionId: string; personne: Student; heuresAbsence: number; heuresInjustifiees: number; taux: number; alerte: boolean }> };

function AbsencesTab({ classId, signal }: { classId: string; signal: number }) {
  const attendance = useLoad<Attendance>(`/scolarite/assiduite/${classId}`, signal);
  const data = attendance.data;
  const missing = [...(data?.etudiants ?? [])].filter((item) => item.heuresAbsence > 0).sort((a, b) => b.taux - a.taux || b.heuresAbsence - a.heuresAbsence);
  return (
    <>
      {data && <p className="quiet-note">{data.heuresTenues > 0 ? `${number(data.heuresTenues, 1)} heures de cours faites. L'alerte s'affiche à partir de ${data.seuil} % d'heures manquées sans excuse.` : "Aucun cours n'a encore été enregistré pour cette classe."}</p>}
      {attendance.error && !data && <p className="notice warn">{attendance.error}</p>}
      <ListRows onOpen={(item) => navigateTo(pathForStudent(item.personne.id))}
        items={data ? missing.map((item): ListItem<Attendance["etudiants"][number]> => ({ key: item.inscriptionId, name: personName(item.personne), detail: `${number(item.heuresAbsence, 1)} h d'absence${item.heuresInjustifiees > 0 ? `, dont ${number(item.heuresInjustifiees, 1)} h sans excuse` : ", toutes excusées"}`, marks: item.alerte ? [{ text: "Trop d'absences", tone: "bad" }] : [], row: item })) : attendance.error ? [] : null}
        empty={<p>Aucune absence dans cette classe.</p>} />
    </>
  );
}

type Candidate = { id: string; filiere: string; statut: string; correspond: boolean; personne: Student };

/** Mettre dans cette classe des étudiants qui n'en ont pas encore ; ceux de la filière sont déjà cochés. */
function AddStudentsModal({ classId, name, onClose, onSaved }: { classId: string; name: string; onClose: () => void; onSaved: () => void }) {
  const candidates = useLoad<Candidate[]>(`/academique/classes/${classId}/candidats`);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const action = useAction();
  const all = candidates.data ?? [];
  const chosen = picked ?? new Set(all.filter((item) => item.correspond).map((item) => item.id));
  const other = all.filter((item) => chosen.has(item.id) && !item.correspond).length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/academique/classes/${classId}/affectations`, "POST", { inscriptionIds: [...chosen] }, true);
      toast(`${plural(chosen.size, "étudiant ajouté", "étudiants ajoutés")} à la classe ${name}.`);
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={`Ajouter des étudiants en ${name}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {candidates.error && <p className="form-error">{candidates.error}</p>}
        <ListRows faces={false} choice={{ chosen, onChange: setPicked }}
          items={candidates.data?.map((item): ListItem<Candidate> => ({ key: item.id, name: personName(item.personne), detail: item.filiere, marks: item.correspond ? [] : [{ text: "Autre filière", tone: "wait" }], row: item })) ?? (candidates.error ? [] : null)}
          empty={<p>Tous les étudiants de ce niveau ont déjà une classe. Pour en déplacer un, ouvrez sa fiche, puis « Changer de classe ».</p>} />
        {other > 0 && <p className="notice warn">{other > 1 ? `${other} étudiants viennent` : "Un étudiant vient"} d&apos;une autre filière : en entrant dans cette classe, {other > 1 ? "ils passent" : "il passe"} dans la filière de la classe.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!chosen.size} label={chosen.size ? `Ajouter ${plural(chosen.size, "étudiant")}` : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

type SplitPlan = { classe: { id: string; nom: string }; etudiants: Array<{ inscriptionId: string; personne: Student; filiere: string; destination: { id: string | null; nom: string; creee: boolean } | null; bloque: string | null }> };

/** Fin des cours communs : chacun rejoint la classe de sa filière ; celles qui manquent sont créées. */
function SplitModal({ classId, name, onClose, onSaved }: { classId: string; name: string; onClose: () => void; onSaved: () => void }) {
  const plan = useLoad<SplitPlan>(`/academique/classes/${classId}/repartition`);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const action = useAction();
  const rows = plan.data?.etudiants ?? [];
  const movable = rows.filter((item) => !item.bloque && item.destination);
  const blocked = rows.filter((item) => item.bloque || !item.destination);
  const chosen = picked ?? new Set(movable.map((item) => item.inscriptionId));
  const created = [...new Set(movable.filter((item) => chosen.has(item.inscriptionId) && item.destination!.creee).map((item) => item.destination!.nom))];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const result = await send<{ deplaces: number; ignores: Array<{ nom: string; raison: string }> }>(`/academique/classes/${classId}/repartition`, "POST", { inscriptionIds: [...chosen] }, true);
      toast(`${plural(result.deplaces, "étudiant a rejoint sa filière", "étudiants ont rejoint leur filière")}.${result.ignores.length ? ` Pas déplacés : ${result.ignores.map((item) => `${item.nom} (${item.raison})`).join(", ")}.` : ""}`, result.ignores.length ? "info" : "success");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={`${name} : chacun dans sa filière`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">Chaque étudiant coché rejoint la classe de sa filière. Ses notes, ses absences et son prix ne changent pas.</p>
        {plan.error && <p className="form-error">{plan.error}</p>}
        <ListRows faces={false} choice={{ chosen, onChange: setPicked }} items={plan.data ? movable.map((item): ListItem<SplitPlan["etudiants"][number]> => ({ key: item.inscriptionId, name: personName(item.personne), detail: `Va en ${item.destination!.nom}`, row: item })) : plan.error ? [] : null} empty={<p>Aucun étudiant à déplacer.</p>} />
        {blocked.length > 0 && <ul className="reason-list">{blocked.map((item) => <li key={item.inscriptionId}><span><strong>{personName(item.personne)}</strong><small>{item.bloque ?? "Sa filière n'est pas connue"}</small></span></li>)}</ul>}
        {created.length > 0 && <p className="notice">{created.length > 1 ? "Ces classes seront créées" : "Cette classe sera créée"} : {created.join(", ")}.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!chosen.size} label={`Déplacer ${plural(chosen.size, "étudiant")}`} onCancel={onClose} />
      </form>
    </Modal>
  );
}
