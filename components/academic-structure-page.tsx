"use client";

import { FormEvent, ReactNode, useState } from "react";
import { Plus } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { SubjectsEditor } from "@/components/subjects-editor";
import { FormActions, LoadingBlock, Modal, PageActions, number, send, useAction, useAutoOpen, useKept, useLoad, useSection } from "@/components/ui-kit";
import { canAccessView, hasAccess } from "@/lib/access";
import { localDay } from "@/lib/periods";
import { navigateTo, pathForView, queryParam } from "@/lib/routes";
import { AcademicYear, Level, Pole, Program, Room, currentYear } from "@/lib/school";
import { currentUser } from "@/lib/session";
import type { Remark } from "@/lib/students";
import { User, formatDate } from "@/lib/types";

// Les réglages des études. Un sujet par page, une seule façon de faire : on
// touche une ligne pour la corriger, un bouton en haut pour ajouter.

type Section = "annees" | "filieres" | "niveaux" | "maquettes" | "salles" | "regles";
type SectionProps = { canEdit: boolean; signal: number };

export function AcademicStructurePage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const canEdit = hasAccess(user, "academics", "edit");
  const [section] = useSection<Section>(["annees", "filieres", "niveaux", "maquettes", "salles", "regles"]);
  const props = { canEdit, signal: refreshSignal };
  return (
    <div className="content-scroll">
      {section === "annees" && <Years {...props} />}
      {section === "filieres" && <Programs {...props} />}
      {section === "niveaux" && <Levels {...props} />}
      {section === "maquettes" && <Subjects user={user} signal={refreshSignal} />}
      {section === "salles" && <Rooms {...props} />}
      {section === "regles" && <Rules {...props} />}
    </div>
  );
}

const AddButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" className="primary-button compact" onClick={onClick}><Plus size={18} aria-hidden="true" /> {children}</button>;
const count = (total: number, one: string, many = `${one}s`) => `${total} ${total > 1 ? many : one}`;

// ---------- Années ----------

const YEAR_MARKS: Record<string, Remark> = { PREPARATION: { text: "Pas commencée", tone: "wait" }, EN_COURS: { text: "En cours", tone: "ok" }, CLOTUREE: { text: "Terminée", tone: "off" } };
const begun = (year: AcademicYear) => year.dateDebut.slice(0, 10) <= localDay();
const yearMark = (year: AcademicYear) => YEAR_MARKS[year.statut === "EN_COURS" && !begun(year) ? "PREPARATION" : year.statut];

function Years({ canEdit, signal }: SectionProps) {
  const years = useLoad<AcademicYear[]>("/academique/annees", signal);
  const [open, setOpen] = useState<AcademicYear | "nouvelle" | null>(null);
  useAutoOpen("nouveau", () => setOpen("nouvelle"));
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouvelle")}>Ouvrir une année</AddButton>}</PageActions>
      {years.error && !years.data && <p className="notice warn">{years.error}</p>}
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined}
        items={years.data?.map((year): ListItem<AcademicYear> => ({ key: year.id, name: year.libelle, detail: `Du ${formatDate(year.dateDebut)} au ${formatDate(year.dateFin)}`, side: count(year._count?.classes ?? 0, "classe"), marks: [yearMark(year) ?? { text: year.statut, tone: "off" }], row: year })) ?? (years.error ? [] : null)}
        empty={<><p>Aucune année pour l&apos;instant. Ouvrez l&apos;année en cours pour créer les classes et inscrire les étudiants.</p>{canEdit && <AddButton onClick={() => setOpen("nouvelle")}>Ouvrir une année</AddButton>}</>} />
      {open && <YearModal year={open === "nouvelle" ? undefined : open} known={years.data ?? []} onClose={() => setOpen(null)} onSaved={() => years.reload()} />}
    </>
  );
}

const shiftYear = (value: string | undefined) => (value ? `${Number(value.slice(0, 4)) + 1}${value.slice(4, 10)}` : "");
/** L'année qui suit la dernière, avec les mêmes dates : il ne reste qu'à vérifier. */
function nextYear(known: AcademicYear[]) {
  const last = [...known].sort((a, b) => b.libelle.localeCompare(a.libelle))[0];
  if (last) return { dateDebut: shiftYear(last.dateDebut), dateFin: shiftYear(last.dateFin), finSemestre1: shiftYear(last.finSemestre1 ?? undefined) };
  const now = new Date();
  const start = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  return { dateDebut: `${start}-10-01`, dateFin: `${start + 1}-07-31`, finSemestre1: "" };
}

/** Aucune année : on l'ouvre ici même, puis on continue ce qu'on faisait. */
export function NoYear({ user, onOpened }: { user: User | null; onOpened: () => void }) {
  const canEdit = hasAccess(user, "academics", "edit");
  const years = useLoad<AcademicYear[]>(canEdit ? "/academique/annees" : null);
  const [opening, setOpening] = useState(false);
  return (
    <div className="list-empty">
      <p>Aucune année scolaire n&apos;est ouverte.{canEdit ? "" : " Le responsable des études doit l'ouvrir."}</p>
      {canEdit && <button type="button" className="primary-button compact" onClick={() => setOpening(true)}>Ouvrir une année</button>}
      {opening && <YearModal known={years.data ?? []} onClose={() => setOpening(false)} onSaved={() => { setOpening(false); onOpened(); }} />}
    </div>
  );
}

/** Ouvrir une année, corriger ses dates ou la terminer. */
export function YearModal({ year, known, onClose, onSaved }: { year?: AcademicYear; known: AcademicYear[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState(year ? { dateDebut: year.dateDebut.slice(0, 10), dateFin: year.dateFin.slice(0, 10), finSemestre1: year.finSemestre1?.slice(0, 10) ?? "" } : nextYear(known));
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const name = year?.libelle ?? (form.dateDebut ? `${form.dateDebut.slice(0, 4)}-${Number(form.dateDebut.slice(0, 4)) + 1}` : "");
  const closed = year?.statut === "CLOTUREE";
  // Des résultats manquent encore : on le dit dès qu'on veut terminer l'année, avec le bouton pour les voir.
  const waiting = year?.resultatsAttendus ?? 0;
  const [tooSoon, setTooSoon] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      if (year) await send(`/academique/annees/${year.id}`, "PATCH", form, true);
      else await send("/academique/annees", "POST", { libelle: name, ...form }, true);
      toast(year ? "Dates enregistrées." : `L'année ${name} est ouverte. Les matières de l'année d'avant y sont déjà.`);
      onSaved();
      onClose();
    });
  };
  const setStatus = async (statut: string) => {
    if (statut === "CLOTUREE" && !(await askConfirm({ title: `Terminer l'année ${name} ?`, message: "On ne pourra plus y changer les notes, les cours ni les résultats.", confirmLabel: "Terminer l'année" }))) return;
    void action.run(async () => { await send(`/academique/annees/${year!.id}`, "PATCH", { statut }, true); toast(statut === "CLOTUREE" ? "Année terminée." : "L'année est de nouveau ouverte."); onSaved(); onClose(); });
  };
  return (
    <Modal title={year ? `Année ${name}` : "Ouvrir une année"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {!year && <p className="big-money"><strong>Année {name || "…"}</strong></p>}
        <div className="form-grid">
          <label>Rentrée<input required type="date" disabled={closed} value={form.dateDebut} onChange={(event) => set({ dateDebut: event.target.value })} /></label>
          <label>Fin de l&apos;année<input required type="date" disabled={closed} min={form.dateDebut} value={form.dateFin} onChange={(event) => set({ dateFin: event.target.value })} /></label>
        </div>
        <label>Fin du premier semestre (facultatif)<input type="date" disabled={closed} min={form.dateDebut} max={form.dateFin} value={form.finSemestre1} onChange={(event) => set({ finSemestre1: event.target.value })} /></label>
        {year && (closed || begun(year)) && <div className="sheet-links">{closed ? <button type="button" className="link-button" disabled={action.busy} onClick={() => void setStatus("EN_COURS")}>Rouvrir cette année</button> : <button type="button" className="link-button" disabled={action.busy} onClick={() => (waiting ? setTooSoon(true) : void setStatus("CLOTUREE"))}>Terminer cette année</button>}</div>}
        {tooSoon && (
          <div className="notice warn" role="alert">
            <span>Avant de terminer l&apos;année, il reste à valider les résultats {waiting > 1 ? `de ${waiting} classes` : "d'une classe"}.</span>
            {canAccessView(currentUser(), "Délibérations") && <button type="button" className="secondary-button" onClick={() => { onClose(); navigateTo(`${pathForView("Délibérations")}?voir=0&annee=${year!.id}`); }}>Voir les résultats</button>}
          </div>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {!closed && <FormActions busy={action.busy} label={year ? "Enregistrer" : `Ouvrir l'année ${name}`} onCancel={onClose} />}
      </form>
    </Modal>
  );
}

// ---------- Filières et pôles ----------

type Unlinked = { texte: string; inscriptions: number; suggestion: { id: string; nom: string } | null };

/** Un code court tiré du nom : les initiales, ou les premières lettres d'un seul mot. */
function shortCode(name: string, used: string[]) {
  const words = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter((word) => word.length > 2);
  const base = (words.length > 1 ? words.map((word) => word[0]).join("") : (words[0] ?? "FIL").slice(0, 5)).slice(0, 9).padEnd(2, "X");
  let code = base;
  for (let rank = 2; used.includes(code); rank += 1) code = `${base}${rank}`;
  return code;
}

function Programs({ canEdit, signal }: SectionProps) {
  const programs = useLoad<Program[]>("/academique/filieres", signal);
  const poles = useLoad<Pole[]>("/academique/poles", signal);
  const levels = useLoad<Level[]>("/academique/niveaux", signal);
  const unlinked = useLoad<Unlinked[]>(canEdit ? "/academique/filieres/rapprochement" : null, signal);
  const [program, setProgram] = useState<Program | "nouvelle" | null>(null);
  const [pole, setPole] = useState<Pole | "nouveau" | null>(null);
  const [linking, setLinking] = useState(false);
  useAutoOpen("nouveau", () => setProgram("nouvelle"));
  const reload = () => { programs.reload(); poles.reload(); unlinked.reload(); };
  const all = programs.data ?? [];
  const waiting = (unlinked.data ?? []).reduce((sum, item) => sum + item.inscriptions, 0);
  const groups = [...(poles.data ?? []).map((item) => ({ pole: item as Pole | null, rows: all.filter((row) => row.poleId === item.id) })), { pole: null, rows: all.filter((row) => !row.poleId) }].filter((group) => group.pole || group.rows.length);
  const marks = (row: Program): Remark[] => [...(row.troncCommun ? [{ text: "Cours communs du pôle", tone: "off" as const }] : []), ...(row.actif ? [] : [{ text: "Plus proposée", tone: "off" as const }])];
  return (
    <>
      <PageActions>{canEdit && <><button type="button" className="secondary-button" onClick={() => setPole("nouveau")}>Ajouter un pôle</button><AddButton onClick={() => setProgram("nouvelle")}>Ajouter une filière</AddButton></>}</PageActions>
      {programs.error && !programs.data && <p className="notice warn">{programs.error}</p>}
      {waiting > 0 && <p className="notice warn"><span>{count(waiting, "étudiant a", "étudiants ont")} une filière qui n&apos;est pas dans cette liste.</span><button type="button" className="secondary-button" onClick={() => setLinking(true)}>Corriger</button></p>}
      {!programs.data || !poles.data ? !programs.error && <LoadingBlock lines={7} /> : !groups.length ? (
        <div className="list-empty"><p>Aucune filière pour l&apos;instant.</p>{canEdit && <AddButton onClick={() => setProgram("nouvelle")}>Ajouter une filière</AddButton>}</div>
      ) : groups.map((group) => (
        <section key={group.pole?.id ?? "aucun"} className="list-group">
          <h2>{group.pole?.nom ?? "Sans pôle"} <b>{group.rows.length}</b>{canEdit && group.pole && <button type="button" className="link-button" onClick={() => setPole(group.pole)}>Modifier</button>}</h2>
          <ListRows faces={false} onOpen={canEdit ? setProgram : undefined} items={group.rows.map((row): ListItem<Program> => ({ key: row.id, name: row.nom, detail: row.code, marks: marks(row), row }))} empty={<p>Aucune filière dans ce pôle.</p>} />
        </section>
      ))}
      {program && <ProgramModal program={program === "nouvelle" ? undefined : program} programs={all} poles={poles.data ?? []} levels={levels.data ?? []} onClose={() => setProgram(null)} onSaved={reload} />}
      {pole && <PoleModal pole={pole === "nouveau" ? undefined : pole} onClose={() => setPole(null)} onSaved={reload} />}
      {linking && <LinkModal items={unlinked.data ?? []} programs={all.filter((row) => row.actif)} onClose={() => setLinking(false)} onSaved={reload} />}
    </>
  );
}

function ProgramModal({ program, programs, poles, levels, onClose, onSaved }: { program?: Program; programs: Program[]; poles: Pole[]; levels: Level[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ nom: program?.nom ?? "", poleId: program?.poleId ?? "", niveauFinal: program?.niveauFinal ?? "", troncCommun: program?.troncCommun ?? false });
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const save = (extra: Record<string, unknown> = {}) => action.run(async () => {
    const body = { nom: form.nom.trim(), poleId: form.poleId || null, niveauFinal: form.niveauFinal || null, troncCommun: Boolean(form.poleId) && form.troncCommun, ...extra };
    if (program) await send(`/academique/filieres/${program.id}`, "PATCH", body, true);
    else await send("/academique/filieres", "POST", { code: shortCode(body.nom, programs.map((item) => item.code)), ...body }, true);
    toast(program ? "Filière enregistrée." : `La filière ${body.nom} est ajoutée.`);
    onSaved();
    onClose();
  });
  return (
    <Modal title={program ? program.nom : "Ajouter une filière"} onClose={onClose}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label>Nom de la filière<input required autoFocus={!program} minLength={2} maxLength={120} value={form.nom} onChange={(event) => set({ nom: event.target.value })} /></label>
        <div className="form-grid">
          <label>Pôle<select value={form.poleId} onChange={(event) => set({ poleId: event.target.value })}><option value="">Sans pôle</option>{poles.filter((item) => item.actif || item.id === form.poleId).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></label>
          <label>Les études s&apos;arrêtent en<select value={form.niveauFinal} onChange={(event) => set({ niveauFinal: event.target.value })}><option value="">Dernière année du diplôme</option>{levels.filter((item) => item.actif).map((item) => <option key={item.id} value={item.code}>{item.code}</option>)}</select></label>
        </div>
        {form.poleId && <label className="check-line"><input type="checkbox" checked={form.troncCommun} onChange={(event) => set({ troncCommun: event.target.checked })} /><span>Ce sont les cours communs du pôle<small>Les étudiants de toutes les filières du pôle suivent ces cours ensemble. Chacun garde sa filière et son prix.</small></span></label>}
        {program && <div className="sheet-links"><button type="button" className="link-button" disabled={action.busy} onClick={() => void save({ actif: !program.actif })}>{program.actif ? "Ne plus proposer cette filière" : "Proposer de nouveau cette filière"}</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={program ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function PoleModal({ pole, onClose, onSaved }: { pole?: Pole; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(pole?.nom ?? "");
  const [about, setAbout] = useState(pole?.description ?? "");
  const action = useAction();
  const save = (extra: Record<string, unknown> = {}) => action.run(async () => {
    const body = { nom: name.trim(), description: about.trim(), ...extra };
    if (pole) await send(`/academique/poles/${pole.id}`, "PATCH", body, true);
    else await send("/academique/poles", "POST", body, true);
    toast(pole ? "Pôle enregistré." : `${body.nom} est ajouté.`);
    onSaved();
    onClose();
  });
  return (
    <Modal title={pole ? pole.nom : "Ajouter un pôle"} onClose={onClose}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label>Nom du pôle<input required autoFocus={!pole} minLength={2} maxLength={80} placeholder="Par exemple : Pôle Santé" value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Description (facultatif)<textarea rows={4} maxLength={600} value={about} onChange={(event) => setAbout(event.target.value)} /></label>
        {pole && <div className="sheet-links"><button type="button" className="link-button" disabled={action.busy} onClick={() => void save({ actif: !pole.actif })}>{pole.actif ? "Ne plus proposer ce pôle" : "Proposer de nouveau ce pôle"}</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={pole ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Des inscriptions où la filière a été écrite à la main : on dit laquelle c'est. */
function LinkModal({ items, programs, onClose, onSaved }: { items: Unlinked[]; programs: Program[]; onClose: () => void; onSaved: () => void }) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const action = useAction();
  const choice = (item: Unlinked) => picked[item.texte] ?? item.suggestion?.id ?? "";
  const link = (item: Unlinked) => action.run(async () => {
    await send("/academique/filieres/rapprochement", "POST", { texte: item.texte, filiereId: choice(item) }, true);
    toast("C'est corrigé.");
    onSaved();
    if (items.length === 1) onClose();
  });
  return (
    <Modal title="Filières à corriger" onClose={onClose}>
      <p className="quiet-note">Pour chaque nom écrit à la main, choisissez la vraie filière.</p>
      <ul className="reason-list">
        {items.map((item) => (
          <li key={item.texte}>
            <span><strong>« {item.texte} »</strong><small>{count(item.inscriptions, "étudiant")}</small><select aria-label={`Filière pour « ${item.texte} »`} value={choice(item)} onChange={(event) => setPicked({ ...picked, [item.texte]: event.target.value })}><option value="">Choisir la filière</option>{programs.map((program) => <option key={program.id} value={program.id}>{program.nom}</option>)}</select></span>
            <button type="button" className="secondary-button" disabled={action.busy || !choice(item)} onClick={() => void link(item)}>Corriger</button>
          </li>
        ))}
      </ul>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
    </Modal>
  );
}

// ---------- Niveaux ----------

function Levels({ canEdit, signal }: SectionProps) {
  const levels = useLoad<Level[]>("/academique/niveaux", signal);
  const [open, setOpen] = useState<Level | "nouveau" | null>(null);
  const all = levels.data ?? [];
  const after = (level: Level) => all.filter((other) => other.actif && other.cycle === level.cycle && other.rang > level.rang).sort((a, b) => a.rang - b.rang)[0];
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouveau")}>Ajouter un niveau</AddButton>}</PageActions>
      {levels.error && !levels.data && <p className="notice warn">{levels.error}</p>}
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined}
        items={levels.data ? all.map((level): ListItem<Level> => ({ key: level.id, name: `${level.code} · ${level.libelle}`, detail: after(level) ? `Ensuite : ${after(level).code}` : `Fin des études${level.diplome ? ` : ${level.diplome}` : ""}`, side: level.cycle, marks: level.actif ? [] : [{ text: "Fermé", tone: "off" }], row: level })) : levels.error ? [] : null}
        empty={<p>Aucun niveau pour l&apos;instant.</p>} />
      {open && <LevelModal level={open === "nouveau" ? undefined : open} levels={all} onClose={() => setOpen(null)} onSaved={() => levels.reload()} />}
    </>
  );
}

function LevelModal({ level, levels, onClose, onSaved }: { level?: Level; levels: Level[]; onClose: () => void; onSaved: () => void }) {
  const cycles = [...new Set([...levels.map((item) => item.cycle), "Licence", "Master"])];
  const lastOf = (cycle: string) => Math.max(0, ...levels.filter((item) => item.cycle === cycle).map((item) => item.rang));
  const [form, setForm] = useState({ code: level?.code ?? "", libelle: level?.libelle ?? "", cycle: level?.cycle ?? cycles[0], rang: String(level?.rang ?? lastOf(cycles[0]) + 1), diplome: level?.diplome ?? "" });
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  // Deux niveaux ne portent pas le même nom, et ne sont pas la même année du même diplôme.
  const others = levels.filter((item) => item.id !== level?.id);
  const named = others.find((item) => item.code === form.code.replace(/\s+/g, "").toUpperCase());
  const twin = others.find((item) => item.cycle === form.cycle.trim() && item.rang === Number(form.rang));
  const problem = named ? `Le niveau ${named.code} existe déjà.` : twin ? `${twin.code} est déjà la ${twin.rang === 1 ? "1re" : `${twin.rang}e`} année de ce diplôme.` : "";
  const classes = level?.actif ? level.classes ?? 0 : 0;
  const save = (extra: Record<string, unknown> = {}) => action.run(async () => {
    const { code, ...rest } = form;
    if (level) await send(`/academique/niveaux/${level.id}`, "PATCH", { ...rest, ...extra }, true);
    else await send("/academique/niveaux", "POST", { code: code.trim().toUpperCase(), ...rest }, true);
    toast(level ? "Niveau enregistré." : "Niveau ajouté.");
    onSaved();
    onClose();
  });
  return (
    <Modal title={level ? `Niveau ${level.code}` : "Ajouter un niveau"} onClose={onClose}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="form-grid">
          {!level && <label>Nom court<input required autoFocus maxLength={12} placeholder="L3" value={form.code} onChange={(event) => set({ code: event.target.value })} /></label>}
          <label>Nom complet<input required minLength={2} maxLength={80} placeholder="Troisième année" value={form.libelle} onChange={(event) => set({ libelle: event.target.value })} /></label>
        </div>
        <div className="form-grid">
          <label>Diplôme préparé<input required maxLength={40} list="cycles" value={form.cycle} onChange={(event) => set({ cycle: event.target.value, ...(level ? {} : { rang: String(lastOf(event.target.value) + 1) }) })} /><datalist id="cycles">{cycles.map((cycle) => <option key={cycle} value={cycle} />)}</datalist></label>
          <label>Quelle année de ce diplôme ?<input required type="number" min="1" max="12" value={form.rang} onChange={(event) => set({ rang: event.target.value })} /></label>
        </div>
        <label>Titre écrit sur le diplôme (si les études finissent ici)<input maxLength={160} placeholder="Par exemple : Licence professionnelle" value={form.diplome} onChange={(event) => set({ diplome: event.target.value })} /></label>
        {level && (classes > 0
          ? <p className="quiet-note">{classes > 1 ? `${classes} classes sont` : "Une classe est"} à ce niveau cette année : il reste ouvert.</p>
          : <div className="sheet-links"><button type="button" className="link-button" disabled={action.busy || Boolean(problem)} onClick={() => void save({ actif: !level.actif })}>{level.actif ? "Fermer ce niveau" : "Rouvrir ce niveau"}</button></div>)}
        {(problem || action.error) && <p className="form-error" role="alert">{problem || action.error}</p>}
        <FormActions busy={action.busy} disabled={Boolean(problem)} label={level ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Matières ----------

function Subjects({ user, signal }: { user: User | null; signal: number }) {
  const years = useLoad<AcademicYear[]>("/academique/annees", signal);
  const programs = useLoad<Program[]>("/academique/filieres", signal);
  const levels = useLoad<Level[]>("/academique/niveaux", signal);
  const [yearId, setYearId] = useKept("matieres:annee", "");
  const [programId, setProgramId] = useKept("matieres:filiere", queryParam("filiere") ?? "");
  const [levelCode, setLevelCode] = useKept("matieres:niveau", queryParam("niveau") ?? "");
  if (!years.data || !programs.data || !levels.data) return years.error || programs.error || levels.error ? <p className="notice warn">{years.error || programs.error || levels.error}</p> : <LoadingBlock lines={6} />;
  const active = programs.data.filter((item) => item.actif);
  const open = levels.data.filter((item) => item.actif);
  const program = active.find((item) => item.id === programId) ?? active[0];
  const level = open.find((item) => item.code === levelCode) ?? open[0];
  const year = years.data.find((item) => item.id === yearId) ?? currentYear(years.data);
  if (!program || !level) return <p className="notice warn">Ajoutez d&apos;abord une filière : les matières se rangent par filière.</p>;
  return (
    <>
      <div className="list-tools">
        <select aria-label="Filière" value={program.id} onChange={(event) => setProgramId(event.target.value)}>{active.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select>
        <div className="pill-choices" role="radiogroup" aria-label="Niveau">{open.map((item) => <button key={item.id} type="button" role="radio" aria-checked={item.code === level.code} onClick={() => setLevelCode(item.code)}>{item.code}</button>)}</div>
        {years.data.length > 1 && <select aria-label="Année" value={year?.id ?? ""} onChange={(event) => setYearId(event.target.value)}>{years.data.map((item) => <option key={item.id} value={item.id}>{item.libelle}</option>)}</select>}
      </div>
      <SubjectsEditor key={`${program.id}|${level.code}|${year?.id}`} year={year} programId={program.id} level={level.code} user={user} signal={signal} />
    </>
  );
}

// ---------- Salles ----------

function Rooms({ canEdit, signal }: SectionProps) {
  const rooms = useLoad<Room[]>("/academique/salles", signal);
  const [open, setOpen] = useState<Room | "nouvelle" | null>(null);
  return (
    <>
      <PageActions>{canEdit && <AddButton onClick={() => setOpen("nouvelle")}>Ajouter une salle</AddButton>}</PageActions>
      {rooms.error && !rooms.data && <p className="notice warn">{rooms.error}</p>}
      <ListRows faces={false} onOpen={canEdit ? setOpen : undefined}
        items={rooms.data?.map((room): ListItem<Room> => ({ key: room.id, name: room.nom, detail: room.capacite ? count(room.capacite, "place") : "Nombre de places non précisé", marks: room.actif ? [] : [{ text: "Fermée", tone: "off" }], row: room })) ?? (rooms.error ? [] : null)}
        empty={<><p>Aucune salle pour l&apos;instant.</p>{canEdit && <AddButton onClick={() => setOpen("nouvelle")}>Ajouter une salle</AddButton>}</>} />
      {open && <RoomModal room={open === "nouvelle" ? undefined : open} onClose={() => setOpen(null)} onSaved={() => rooms.reload()} />}
    </>
  );
}

export function RoomModal({ room, onClose, onSaved }: { room?: Room; onClose: () => void; onSaved: (room: Room) => void }) {
  const [name, setName] = useState(room?.nom ?? "");
  const [seats, setSeats] = useState(room?.capacite ? String(room.capacite) : "");
  const action = useAction();
  const save = (extra: Record<string, unknown> = {}) => action.run(async () => {
    const saved = await send<Room>(room ? `/academique/salles/${room.id}` : "/academique/salles", room ? "PATCH" : "POST", { nom: name.trim(), capacite: seats || null, ...extra }, true);
    toast(room ? "Salle enregistrée." : `${name.trim()} est ajoutée.`);
    onSaved(saved);
    onClose();
  });
  return (
    <Modal title={room ? room.nom : "Ajouter une salle"} onClose={onClose}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label>Nom de la salle<input required autoFocus={!room} maxLength={60} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Nombre de places (facultatif)<input type="number" min="1" value={seats} onChange={(event) => setSeats(event.target.value)} /></label>
        {room && <div className="sheet-links"><button type="button" className="link-button" disabled={action.busy} onClick={() => void save({ actif: !room.actif })}>{room.actif ? "Fermer cette salle" : "Rouvrir cette salle"}</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={room ? "Enregistrer" : "Ajouter"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Règles de passage ----------

type RulesData = { poidsControleContinu: string; moyenneValidation: string; noteEliminatoire: string | null; compensationSemestre: boolean; compensationAnnuelle: boolean; creditsPassage: number; seuilAbsences: string; blocageImpayes: boolean; anonymatObligatoire: boolean };

const ALWAYS = [
  "Une absence à un devoir ou à un examen vaut zéro.",
  "Le rattrapage remplace la note d'examen seulement s'il est meilleur.",
  "Le professeur met les notes ; seule l'administration de l'école les valide. Une note validée ne change plus sans raison écrite.",
  "On ne publie pas les résultats tant qu'une note manque.",
  "En dernière année, il faut tous les crédits pour avoir le diplôme.",
  "Une unité réussie le reste : celui qui redouble ne refait que ce qui lui manque.",
  "Une classe, un professeur ou une salle ne peut pas être à deux endroits à la même heure.",
];

function Rules({ canEdit, signal }: SectionProps) {
  const rules = useLoad<RulesData>("/academique/parametres", signal);
  const [draft, setDraft] = useState<RulesData | null>(null);
  const action = useAction();
  const current = draft ?? rules.data;
  if (!current) return rules.error ? <p className="notice warn">{rules.error}</p> : <LoadingBlock lines={7} />;
  const set = (patch: Partial<RulesData>) => setDraft({ ...current, ...patch });
  const share = Number(current.poidsControleContinu);
  const pass = Number(current.moyenneValidation);
  const save = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/academique/parametres", "PATCH", { ...current, noteEliminatoire: current.noteEliminatoire === "" ? null : current.noteEliminatoire }, true);
      toast("Règles enregistrées. Elles valent pour les prochains résultats.");
      setDraft(null);
      rules.reload();
    });
  };
  const example = number((14 * share + 9 * (100 - share)) / 100);
  return (
    <form className="entity-form rules-form" onSubmit={save}>
      <fieldset disabled={!canEdit}>
        <section className="sheet-part">
          <h2>Calcul des moyennes</h2>
          <label>Part des devoirs dans la moyenne (%)<input required type="number" min="0" max="100" value={share} onChange={(event) => set({ poidsControleContinu: event.target.value })} /><small>Le reste vient de l&apos;examen. Avec {share} %, 14 aux devoirs et 9 à l&apos;examen donnent {example} sur 20.</small></label>
          <label>Moyenne pour réussir (sur 20)<input required type="number" min="1" max="20" step="0.5" value={pass} onChange={(event) => set({ moyenneValidation: event.target.value })} /></label>
          <label>Note qui empêche de réussir (facultatif)<input type="number" min="0" max="20" step="0.5" value={current.noteEliminatoire === null || current.noteEliminatoire === "" ? "" : Number(current.noteEliminatoire)} onChange={(event) => set({ noteEliminatoire: event.target.value })} /><small>En dessous de cette note dans une matière, les autres notes ne la rattrapent pas. Vide : aucune note n&apos;empêche de réussir.</small></label>
          <label className="check-line"><input type="checkbox" checked={current.compensationSemestre} onChange={(event) => set({ compensationSemestre: event.target.checked })} /><span>Les bonnes matières rattrapent les mauvaises dans un semestre<small>Avec {number(pass)} de moyenne au semestre, tout le semestre est réussi.</small></span></label>
          <label className="check-line"><input type="checkbox" checked={current.compensationAnnuelle} onChange={(event) => set({ compensationAnnuelle: event.target.checked })} /><span>Un bon semestre rattrape l&apos;autre<small>Avec {number(pass)} de moyenne sur l&apos;année, toute l&apos;année est réussie.</small></span></label>
        </section>
        <section className="sheet-part">
          <h2>Passage et suivi</h2>
          <label>Crédits pour passer sans avoir tout réussi (sur 60)<input required type="number" min="0" max="60" value={current.creditsPassage} onChange={(event) => set({ creditsPassage: Number(event.target.value) })} /><small>Avec {current.creditsPassage} crédits, l&apos;étudiant passe et rattrape le reste. En dessous, il redouble.</small></label>
          <label>Alerte d&apos;absences (%)<input required type="number" min="0" max="100" value={Number(current.seuilAbsences)} onChange={(event) => set({ seuilAbsences: event.target.value })} /><small>À partir de {Number(current.seuilAbsences)} % d&apos;heures manquées sans excuse, l&apos;étudiant est signalé.</small></label>
          <label className="check-line"><input type="checkbox" checked={current.blocageImpayes} onChange={(event) => set({ blocageImpayes: event.target.checked })} /><span>Garder le bulletin tant que la scolarité n&apos;est pas payée<small>Il peut de nouveau être imprimé dès que tout est payé.</small></span></label>
          <label className="check-line"><input type="checkbox" checked={current.anonymatObligatoire} onChange={(event) => set({ anonymatObligatoire: event.target.checked })} /><span>Corriger toutes les copies sans voir les noms<small>Le correcteur ne voit que des numéros. Les noms reviennent quand les notes sont validées.</small></span></label>
        </section>
      </fieldset>
      <details className="sheet-more"><summary>Ce que le système fait toujours</summary><ul className="plain-list">{ALWAYS.map((line) => <li key={line}>{line}</li>)}</ul></details>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {canEdit && <div className="form-actions"><button type="button" className="secondary-button" disabled={!draft || action.busy} onClick={() => setDraft(null)}>Annuler</button><button type="submit" className="primary-button compact" disabled={!draft || action.busy}>{action.busy ? "Enregistrement…" : "Enregistrer"}</button></div>}
    </form>
  );
}
