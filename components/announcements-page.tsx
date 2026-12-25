"use client";

import { FormEvent, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, FormActions, LoadingBlock, Modal, PageActions, PillChoice, SearchBox, messageOf, send, useAction, useAutoOpen, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { dayText, localDay } from "@/lib/periods";
import { searchIn } from "@/lib/search-match";
import { Remark } from "@/lib/students";
import { User } from "@/lib/types";

// Les annonces : un message écrit ici s'affiche dans l'application des étudiants.

type Announcement = {
  id: string;
  titre: string;
  contenu: string;
  importance: "NORMALE" | "IMPORTANTE";
  epinglee: boolean;
  filiereId: string | null;
  niveau: string | null;
  classeId: string | null;
  personneId: string | null;
  etudiant: string | null;
  filiere: string | null;
  classe: string | null;
  publieeLe: string;
  expireLe: string | null;
  creeParNom: string;
};
type Student = { id: string; nom: string; matricule: string | null; detail: string | null; espaceActif: boolean; notifications: boolean };
type Targets = { filieres: Array<{ id: string; nom: string }>; niveaux: Array<{ code: string; libelle: string }>; classes: Array<{ id: string; nom: string }> };
type Who = "tous" | "classe" | "filiere" | "niveau" | "etudiant";

const day = (value: string) => dayText(localDay(value), { day: "numeric", month: "long" });
const forWhom = (item: Announcement) => item.etudiant ?? ([item.classe, item.filiere, item.niveau].filter(Boolean).join(", ") || "Tous les étudiants");
const stateOf = (item: Announcement) => {
  const now = Date.now();
  if (new Date(item.publieeLe).getTime() > now) return "prevue";
  return item.expireLe && new Date(item.expireLe).getTime() <= now ? "finie" : "visible";
};

export function AnnouncementsPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const list = useLoad<Announcement[]>("/annonces", refreshSignal);
  const [open, setOpen] = useState<Announcement | "new" | null>(null);
  const canEdit = hasAccess(user, "announcements", "edit");
  useAutoOpen("nouveau", () => { if (canEdit) setOpen("new"); });
  const rows = (state: ReturnType<typeof stateOf>) => (list.data ?? []).filter((item) => stateOf(item) === state).map((item): ListItem<Announcement> => {
    const marks: Remark[] = [
      ...(item.importance === "IMPORTANTE" ? [{ text: "Importante", tone: "wait" } as Remark] : []),
      ...(item.epinglee ? [{ text: "Toujours en haut", tone: "off" } as Remark] : []),
    ];
    return {
      key: item.id,
      name: item.titre,
      detail: `Pour ${item.etudiant ? item.etudiant : forWhom(item) === "Tous les étudiants" ? "tous les étudiants" : forWhom(item)}`,
      side: state === "prevue" ? `À partir du ${day(item.publieeLe)}` : state === "finie" ? `Retirée le ${day(item.expireLe ?? item.publieeLe)}` : item.expireLe ? `Jusqu'au ${day(item.expireLe)}` : `Depuis le ${day(item.publieeLe)}`,
      marks,
      row: item,
    };
  });
  const [visible, planned, over] = [rows("visible"), rows("prevue"), rows("finie")];
  return (
    <div className="content-scroll">
      {canEdit && <PageActions><button type="button" className="primary-button" onClick={() => setOpen("new")}><Plus size={20} aria-hidden="true" /> Écrire une annonce</button></PageActions>}
      {list.error && <p className="notice warn">{list.error}</p>}
      {!list.data && !list.error && <LoadingBlock lines={6} />}
      {list.data && !list.data.length && <div className="list-empty"><p>Aucune annonce. Ce que vous écrivez ici s&apos;affiche dans l&apos;application des étudiants.</p></div>}
      {planned.length > 0 && <section className="list-group"><h2>Prévues <b>{planned.length}</b></h2><ListRows items={planned} onOpen={setOpen} faces={false} empty={null} /></section>}
      {visible.length > 0 && <section className="list-group"><h2>Les étudiants les voient <b>{visible.length}</b></h2><ListRows items={visible} onOpen={setOpen} faces={false} empty={null} /></section>}
      {over.length > 0 && <details className="sheet-more"><summary>{over.length > 1 ? `${over.length} annonces retirées` : "Une annonce retirée"}</summary><ListRows items={over} onOpen={setOpen} faces={false} empty={null} /></details>}
      {open && (canEdit
        ? <AnnouncementWindow item={open === "new" ? null : open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); list.reload(); }} />
        : open !== "new" && <Reader item={open} onClose={() => setOpen(null)} />)}
    </div>
  );
}

function Reader({ item, onClose }: { item: Announcement; onClose: () => void }) {
  return (
    <Modal title={item.titre} onClose={onClose}>
      <p className="long-text">{item.contenu}</p>
      <Facts items={[["Pour", forWhom(item)], ["Publiée", `${day(item.publieeLe)}, par ${item.creeParNom}`]]} />
      <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>Fermer</button></div>
    </Modal>
  );
}

function AnnouncementWindow({ item, onClose, onSaved }: { item: Announcement | null; onClose: () => void; onSaved: () => void }) {
  const targets = useLoad<Targets>("/annonces/cibles");
  const [form, setForm] = useState({
    titre: item?.titre ?? "",
    contenu: item?.contenu ?? "",
    importante: item?.importance === "IMPORTANTE",
    epinglee: item?.epinglee ?? false,
    classeId: item?.classeId ?? "",
    filiereId: item?.filiereId ?? "",
    niveau: item?.niveau ?? "",
    publieeLe: item ? localDay(item.publieeLe) : "",
    expireLe: item?.expireLe ? localDay(item.expireLe) : "",
  });
  const [who, setWho] = useState<Who>(item?.personneId ? "etudiant" : item?.classeId ? "classe" : item?.filiereId ? "filiere" : item?.niveau ? "niveau" : "tous");
  const [student, setStudent] = useState<{ id: string; nom: string; muet?: boolean } | null>(item?.personneId ? { id: item.personneId, nom: item.etudiant ?? "Étudiant" } : null);
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      if (who === "etudiant" && !student) throw new Error("Choisissez l'étudiant.");
      const body = {
        titre: form.titre,
        contenu: form.contenu,
        importance: form.importante ? "IMPORTANTE" : "NORMALE",
        epinglee: form.epinglee,
        personneId: who === "etudiant" ? student?.id ?? null : null,
        classeId: who === "classe" ? form.classeId : "",
        filiereId: who === "filiere" ? form.filiereId : "",
        niveau: who === "niveau" || who === "filiere" ? form.niveau : "",
        // La date déjà enregistrée garde son heure.
        ...(item && form.publieeLe === localDay(item.publieeLe) ? {} : { publieeLe: form.publieeLe || null }),
        expireLe: form.expireLe ? `${form.expireLe}T23:59:59` : null,
      };
      await send(item ? `/annonces/${item.id}` : "/annonces", item ? "PATCH" : "POST", body, true);
      toast(item ? "Annonce corrigée." : form.publieeLe && form.publieeLe > localDay() ? `L'annonce s'affichera le ${dayText(form.publieeLe, { day: "numeric", month: "long" })}.` : "C'est publié. Les étudiants le voient dans leur application.");
      onSaved();
    });
  };
  const remove = async () => {
    if (!item || !(await askConfirm({ title: `Supprimer « ${item.titre} » ?`, message: "Les étudiants ne la verront plus.", confirmLabel: "Supprimer", danger: true }))) return;
    void action.run(async () => {
      await send(`/annonces/${item.id}`, "DELETE", undefined, true);
      toast("Annonce supprimée.");
      onSaved();
    });
  };

  return (
    <Modal title={item ? "Corriger l'annonce" : "Écrire une annonce"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PillChoice label="Pour qui ?" value={who} onChange={setWho} choices={[{ value: "tous", label: "Tous les étudiants" }, { value: "classe", label: "Une classe" }, { value: "filiere", label: "Une filière" }, { value: "niveau", label: "Un niveau" }, { value: "etudiant", label: "Un seul étudiant" }]} />
        {who === "classe" && <label>Quelle classe ?<select required value={form.classeId} onChange={(event) => set({ classeId: event.target.value })}><option value="">Choisir</option>{targets.data?.classes.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></label>}
        {who === "filiere" && (
          <div className="form-grid">
            <label>Quelle filière ?<select required value={form.filiereId} onChange={(event) => set({ filiereId: event.target.value })}><option value="">Choisir</option>{targets.data?.filieres.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</select></label>
            <label>Niveau<select value={form.niveau} onChange={(event) => set({ niveau: event.target.value })}><option value="">Tous</option>{targets.data?.niveaux.map((item) => <option key={item.code} value={item.code}>{item.libelle}</option>)}</select></label>
          </div>
        )}
        {who === "niveau" && <label>Quel niveau ?<select required value={form.niveau} onChange={(event) => set({ niveau: event.target.value })}><option value="">Choisir</option>{targets.data?.niveaux.map((item) => <option key={item.code} value={item.code}>{item.libelle}</option>)}</select></label>}
        {who === "etudiant" && <StudentPicker value={student} onChange={setStudent} />}
        <label>Titre<input required maxLength={140} value={form.titre} onChange={(event) => set({ titre: event.target.value })} placeholder="Exemple : Pas de cours vendredi" /></label>
        <label>Message<textarea required rows={6} maxLength={4000} value={form.contenu} onChange={(event) => set({ contenu: event.target.value })} /></label>
        <label className="check-line"><input type="checkbox" checked={form.importante} onChange={(event) => set({ importante: event.target.checked })} /><span>C&apos;est important<small>Elle s&apos;affiche en couleur chez les étudiants.</small></span></label>
        <details className="sheet-more" open={Boolean(item && (item.epinglee || item.expireLe || stateOf(item) === "prevue"))}>
          <summary>Choisir les dates</summary>
          <div className="form-grid">
            <label>Publier le<input type="date" value={form.publieeLe} onChange={(event) => set({ publieeLe: event.target.value })} /><small>Vide : tout de suite.</small></label>
            <label>Retirer après le<input type="date" min={form.publieeLe || localDay()} value={form.expireLe} onChange={(event) => set({ expireLe: event.target.value })} /><small>Vide : elle reste.</small></label>
          </div>
          <label className="check-line"><input type="checkbox" checked={form.epinglee} onChange={(event) => set({ epinglee: event.target.checked })} /><span>La garder toujours en haut</span></label>
        </details>
        {item && <p className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Supprimer cette annonce</button></p>}
        {(targets.error || action.error) && <p className="form-error" role="alert">{action.error || targets.error}</p>}
        <FormActions busy={action.busy} label={item ? "Enregistrer" : "Publier"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Un seul étudiant : on écrit son nom, on le touche. */
function StudentPicker({ value, onChange }: { value: { id: string; nom: string; muet?: boolean } | null; onChange: (value: { id: string; nom: string; muet?: boolean } | null) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; students: Student[] } | null>(null);
  const [error, setError] = useState("");
  const text = query.trim();
  useEffect(() => {
    if (text.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      apiFetch<Student[]>(`/annonces/etudiants?q=${encodeURIComponent(text)}`, { skipCache: true })
        .then((students) => { if (active) { setFound({ query: text, students }); setError(""); } })
        .catch((failure) => { if (active) setError(messageOf(failure, "La recherche n'a pas marché.")); });
    }, 300);
    return () => { active = false; window.clearTimeout(timer); };
  }, [text]);
  if (value)
    return (
      <div className="field">
        <span className="field-label">Étudiant</span>
        <p className="notice"><span><strong>{value.nom}</strong>{value.muet && <small> N&apos;a pas encore ouvert l&apos;application : l&apos;annonce l&apos;attendra.</small>}</span><button type="button" className="secondary-button" onClick={() => onChange(null)}>Changer</button></p>
      </div>
    );
  return (
    <div className="field">
      <span className="field-label">Quel étudiant ?</span>
      <SearchBox value={query} onChange={setQuery} placeholder="Nom ou matricule" near={found?.query === text && searchIn(found.students, text, (student) => [student.nom, student.matricule]).near} />
      {error && <p className="form-error">{error}</p>}
      {text.length >= 2 && !error && (
        <ListRows faces={false} step={6} empty={<p>Aucun étudiant à ce nom.</p>}
          onOpen={(student) => onChange({ id: student.id, nom: student.nom, muet: !student.espaceActif })}
          items={found?.query === text ? found.students.map((student): ListItem<Student> => ({ key: student.id, name: student.nom, detail: [student.matricule, student.detail].filter(Boolean).join(", "), row: student })) : null} />
      )}
    </div>
  );
}
