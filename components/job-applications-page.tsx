"use client";

import { FormEvent, useState } from "react";
import { UserPlus } from "lucide-react";
import { toast } from "@/components/feedback";
import { HireWindow } from "@/components/staff-windows";
import { ListItem, ListRows } from "@/components/student-rows";
import { Facts, Filters, FormActions, Modal, PageActions, SearchBox, send, today, useAction, useAllPages, useAutoOpen, useKept } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { localDay } from "@/lib/periods";
import { navigateTo, pathForEmployee } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import type { Remark } from "@/lib/students";
import { PersonnelApplication, User, formatDate } from "@/lib/types";
import { de, momentText } from "@/lib/words";

// Ceux qui veulent travailler à l'école : reçue, entretien, décision, embauche.
// Chaque ligne porte le bouton de l'étape suivante.

type Tab = "en-cours" | "RETENU" | "REFUSE" | "toutes";
const inTab = (item: PersonnelApplication, tab: Tab) => tab === "toutes" || (tab === "en-cours" ? !["RETENU", "REFUSE"].includes(item.statut) : item.statut === tab);
const moment = (value: string) => momentText(value, { weekday: "short", day: "numeric", month: "short" });
const markOf = (item: PersonnelApplication): Remark =>
  item.statut === "RETENU" ? { text: "Retenue", tone: "ok" }
  : item.statut === "REFUSE" ? { text: "Refusée", tone: "off" }
  : item.statut === "ENTRETIEN_REALISE" ? { text: "Décision à prendre", tone: "wait" }
  : item.statut === "ENTRETIEN_PROGRAMME" ? { text: item.dateEntretien ? `Entretien ${moment(item.dateEntretien)}` : "Entretien prévu", tone: "off" }
  : { text: "Entretien à fixer", tone: "wait" };

type Step = "entretien" | "compte-rendu" | "decision";
type Open = { kind: "ajouter" } | { kind: "voir" | "corriger" | "embaucher" | Step; item: PersonnelApplication } | null;

export function JobApplicationsPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const list = useAllPages<PersonnelApplication>("/candidatures-personnel", refreshSignal);
  const [tab, setTab] = useKept<Tab>("candidatures:onglet", "en-cours");
  const [query, setQuery] = useKept("candidatures:recherche", "");
  const [open, setOpen] = useState<Open>(null);
  useAutoOpen("nouveau", () => setOpen({ kind: "ajouter" }));
  useAutoOpen("q", (value) => { setQuery(value); setTab("toutes"); });
  const canEdit = hasAccess(user, "recruiting", "edit");
  const canHire = hasAccess(user, "hr", "edit");
  const all = list.rows ?? [];
  const { rows, near } = searchIn(query.trim() ? all : all.filter((item) => inTab(item, tab)), query, (item) => [`${item.prenom} ${item.nom}`, item.fonction, item.diplome]);
  const count = (key: Tab) => (list.rows ? all.filter((item) => inTab(item, key)).length : null);
  const changed = () => { list.reload(); onChanged(); };
  const next = (item: PersonnelApplication) => {
    const step = (label: string, kind: Step) => (canEdit ? <button type="button" className="secondary-button" onClick={() => setOpen({ kind, item })}>{label}</button> : null);
    if (item.statut === "DEPOSE") return step("Fixer l'entretien", "entretien");
    if (item.statut === "ENTRETIEN_PROGRAMME") return step("Noter l'entretien", "compte-rendu");
    if (item.statut === "ENTRETIEN_REALISE") return step("Décider", "decision");
    if (item.statut === "RETENU" && canHire) return <button type="button" className="secondary-button" onClick={() => setOpen({ kind: "embaucher", item })}>Embaucher</button>;
    return null;
  };
  // La fenêtre suit la version la plus récente de la candidature.
  const current = open && "item" in open ? all.find((item) => item.id === open.item.id) ?? open.item : null;
  return (
    <div className="content-scroll">
      <PageActions>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen({ kind: "ajouter" })}><UserPlus size={18} aria-hidden="true" /> Enregistrer une candidature</button>}</PageActions>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, poste ou diplôme" near={near} />
        <Filters label="Lesquelles ?" value={query.trim() ? "" : tab} onChange={(value) => { setTab(value); setQuery(""); }} choices={[{ value: "en-cours", label: "En cours", count: count("en-cours") }, { value: "RETENU", label: "Retenues", count: count("RETENU") }, { value: "REFUSE", label: "Refusées", count: count("REFUSE") }, { value: "toutes", label: "Toutes", count: count("toutes") }]} />
      </div>
      {list.error && !list.rows && <p className="notice warn">{list.error}</p>}
      <ListRows key={`${tab}|${query}`} onOpen={(item) => setOpen({ kind: "voir", item })}
        items={list.rows ? rows.map((item): ListItem<PersonnelApplication> => ({ key: item.id, name: `${item.nom} ${item.prenom}`, detail: `${item.fonction} · ${item.diplome}`, marks: [markOf(item)], row: item })) : list.error ? [] : null}
        tail={next}
        empty={query ? <p>Personne ne correspond à « {query} ».</p> : <><p>{all.length ? "Aucune candidature ici." : "Aucune candidature pour l'instant."}</p>{canEdit && !all.length && <button type="button" className="primary-button compact" onClick={() => setOpen({ kind: "ajouter" })}>Enregistrer une candidature</button>}</>} />
      {open?.kind === "ajouter" && <DetailsModal onClose={() => setOpen(null)} onSaved={changed} />}
      {open?.kind === "corriger" && current && <DetailsModal application={current} onClose={() => setOpen(null)} onSaved={changed} />}
      {open?.kind === "voir" && current && <ApplicationWindow application={current} canEdit={canEdit} onEdit={() => setOpen({ kind: "corriger", item: current })} onChanged={changed} onClose={() => setOpen(null)} next={next(current)} />}
      {(open?.kind === "entretien" || open?.kind === "compte-rendu" || open?.kind === "decision") && current && <StepModal step={open.kind} application={current} onClose={() => setOpen(null)} onSaved={changed} />}
      {open?.kind === "embaucher" && current && <HireWindow user={user} candidate={current} onClose={() => setOpen(null)} onCreated={(id) => { setOpen(null); changed(); navigateTo(pathForEmployee(id)); }} />}
    </div>
  );
}

const USUAL_PIECES = ["CV", "Lettre de motivation", "Copie du diplôme", "Pièce d'identité", "Certificat de travail"];

/** Enregistrer une candidature, ou corriger ce qui a été écrit. */
function DetailsModal({ application, onClose, onSaved }: { application?: PersonnelApplication; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({ nom: application?.nom ?? "", prenom: application?.prenom ?? "", dateNaissance: application?.dateNaissance?.slice(0, 10) ?? "", quartier: application?.quartier ?? "", diplome: application?.diplome ?? "", fonction: application?.fonction ?? "" });
  const [pieces, setPieces] = useState<string[]>(USUAL_PIECES.slice(0, 4));
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      if (application) await send(`/candidatures-personnel/${application.id}`, "PATCH", { ...form, dateNaissance: form.dateNaissance || null, quartier: form.quartier || null }, true);
      else await send("/candidatures-personnel", "POST", { ...form, dateNaissance: form.dateNaissance || undefined, elements: pieces }, true);
      toast(application ? "Informations enregistrées." : "Candidature enregistrée.");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={application ? `Informations ${de(application.prenom)}` : "Enregistrer une candidature"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Nom<input required autoFocus={!application} autoComplete="off" value={form.nom} onChange={(event) => set({ nom: event.target.value })} /></label>
          <label>Prénom<input required autoComplete="off" value={form.prenom} onChange={(event) => set({ prenom: event.target.value })} /></label>
        </div>
        <div className="form-grid">
          <label>Poste voulu<input required value={form.fonction} placeholder="Par exemple : professeur d'anglais" onChange={(event) => set({ fonction: event.target.value })} /></label>
          <label>Diplôme<input required value={form.diplome} onChange={(event) => set({ diplome: event.target.value })} /></label>
        </div>
        <div className="form-grid">
          <label>Date de naissance (facultatif)<input type="date" max={today()} value={form.dateNaissance} onChange={(event) => set({ dateNaissance: event.target.value })} /></label>
          <label>Quartier (facultatif)<input value={form.quartier} onChange={(event) => set({ quartier: event.target.value })} /></label>
        </div>
        {!application && (
          <div className="field">
            <span className="field-label">Pièces demandées</span>
            <div className="check-list">{USUAL_PIECES.map((name) => <label key={name} className="check-line"><input type="checkbox" checked={pieces.includes(name)} onChange={() => setPieces((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]))} /><span>{name}</span></label>)}</div>
          </div>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function ApplicationWindow({ application, canEdit, next, onEdit, onChanged, onClose }: { application: PersonnelApplication; canEdit: boolean; next: React.ReactNode; onEdit: () => void; onChanged: () => void; onClose: () => void }) {
  const action = useAction();
  const tick = (id: string, given: boolean) => void action.run(async () => { await send(`/candidatures-personnel/${application.id}/elements/${id}`, "PATCH", { statut: given ? "FOURNI" : "ATTENDU" }, true); onChanged(); });
  return (
    <Modal title={`${application.prenom} ${application.nom}`} onClose={onClose}>
      <Facts items={[
        ["Où on en est", markOf(application).text],
        ["Poste voulu", application.fonction],
        ["Diplôme", application.diplome],
        ["Naissance", application.dateNaissance ? formatDate(application.dateNaissance) : null],
        ["Quartier", application.quartier],
        ["Reçue le", formatDate(application.dateDepot)],
        ["Entretien avec", application.equipeEntretien],
        ["Compte rendu", application.remarques],
      ]} />
      {application.elementsDossier.length > 0 && (
        <div className="field">
          <span className="field-label">Pièces apportées</span>
          <div className="check-list">{application.elementsDossier.map((piece) => <label key={piece.id} className="check-line"><input type="checkbox" disabled={!canEdit || action.busy} checked={piece.statut === "FOURNI"} onChange={(event) => tick(piece.id, event.target.checked)} /><span>{piece.nom}</span></label>)}</div>
        </div>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">{canEdit && <button type="button" className="link-button" onClick={onEdit}>Corriger</button>}{next}</div>
    </Modal>
  );
}

const localTime = (value?: string | null) => (value ? new Date(value).toTimeString().slice(0, 5) : "09:00");

/** Une étape à la fois : fixer l'entretien, noter ce qui s'y est dit, décider. */
function StepModal({ step, application, onClose, onSaved }: { step: Step; application: PersonnelApplication; onClose: () => void; onSaved: () => void }) {
  const [day, setDay] = useState(application.dateEntretien ? localDay(application.dateEntretien) : "");
  const [time, setTime] = useState(localTime(application.dateEntretien));
  const [team, setTeam] = useState(application.equipeEntretien ?? "");
  const [notes, setNotes] = useState(application.remarques ?? "");
  const action = useAction();
  const save = (body: Record<string, unknown>, done: string) => void action.run(async () => { await send(`/candidatures-personnel/${application.id}`, "PATCH", body, true); toast(done); onSaved(); onClose(); });
  if (step === "decision")
    return (
      <Modal title={`Décision pour ${application.prenom}`} onClose={onClose}>
        <Facts items={[["Poste voulu", application.fonction], ["Diplôme", application.diplome], ["Compte rendu", application.remarques]]} />
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="form-actions">
          <button type="button" className="link-button danger" disabled={action.busy} onClick={() => save({ statut: "REFUSE" }, "Candidature refusée.")}>Refuser</button>
          <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => save({ statut: "RETENU" }, "Candidature retenue. Le bouton « Embaucher » crée sa fiche d'employé.")}>Retenir</button>
        </div>
      </Modal>
    );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (step === "entretien") save({ statut: "ENTRETIEN_PROGRAMME", dateEntretien: new Date(`${day}T${time}`).toISOString(), equipeEntretien: team.trim() || null }, "Entretien fixé.");
    else save({ statut: "ENTRETIEN_REALISE", remarques: notes.trim() || null }, "Entretien noté. Il reste à décider.");
  };
  return (
    <Modal title={step === "entretien" ? `Entretien avec ${application.prenom}` : `Compte rendu de l'entretien avec ${application.prenom}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {step === "entretien" ? (
          <>
            <div className="form-grid">
              <label>Jour<input required autoFocus type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
              <label>Heure<input required type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
            </div>
            <label>Avec qui ? (facultatif)<input value={team} placeholder="Ceux qui reçoivent la personne" onChange={(event) => setTeam(event.target.value)} /></label>
          </>
        ) : <label>Ce qu&apos;il faut retenir<textarea required autoFocus rows={5} value={notes} placeholder="Points forts, points faibles, salaire demandé, date possible…" onChange={(event) => setNotes(event.target.value)} /></label>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={step === "entretien" ? "Fixer l'entretien" : "Noter l'entretien"} onCancel={onClose} />
      </form>
    </Modal>
  );
}
