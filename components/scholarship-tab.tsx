"use client";

import { FormEvent, ReactNode, useState } from "react";
import { Check, FileBadge, PencilLine, Trash2 } from "lucide-react";
import { toast } from "@/components/feedback";
import { ProgramPicker, removeRecord, useSchoolChoices } from "@/components/student-windows";
import { NewScholarship } from "@/components/tuition-page";
import { Facts, FormActions, LoadingBlock, Modal, PillChoice, send, today, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { scholarshipCertificate } from "@/lib/certificates";
import { NEW_STUDENT_PATH, navigateTo } from "@/lib/routes";
import { SheetApplication, requestedLevel } from "@/lib/students";
import { Person, ScholarshipType, User, formatDate, fullName } from "@/lib/types";
import { de, momentText } from "@/lib/words";

// La demande de bourse, étape par étape : reçue, entretien, décision,
// inscription. L'étape où l'on en est porte le bouton pour passer à la suite.

const DECIDED = ["ACCEPTEE", "REFUSEE"];
const two = (value: number) => String(value).padStart(2, "0");
/** Un moment enregistré, tel qu'il se lit sur la montre d'ici. */
const localParts = (value: string) => {
  const date = new Date(value);
  return { day: `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`, time: `${two(date.getHours())}:${two(date.getMinutes())}` };
};

export function InterviewModal({ person, application, onClose, onSaved }: { person: Pick<Person, "nom" | "prenom">; application: Pick<SheetApplication, "id" | "dateEntretien" | "equipeEntretien">; onClose: () => void; onSaved: () => void }) {
  const current = application.dateEntretien ? localParts(application.dateEntretien) : null;
  const [day, setDay] = useState(current?.day ?? "");
  const [time, setTime] = useState(current?.time ?? "09:00");
  const [team, setTeam] = useState(application.equipeEntretien ?? "");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const moment = new Date(`${day}T${time}`);
      await send(`/demandes-bourse/${application.id}`, "PATCH", { dateEntretien: moment.toISOString(), equipeEntretien: team.trim() || null }, true);
      toast(`Entretien fixé : ${momentText(moment)}.`);
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={`Entretien ${de(fullName(person))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Quel jour ?<input required type="date" min={current ? undefined : today()} value={day} onChange={(event) => setDay(event.target.value)} /></label>
          <label>À quelle heure ?<input required type="time" value={time} onChange={(event) => setTime(event.target.value)} /></label>
        </div>
        <label>Avec qui ? (facultatif)<input value={team} placeholder="Par exemple : la commission des bourses" onChange={(event) => setTeam(event.target.value)} /></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={current ? "Changer l'entretien" : "Fixer l'entretien"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

export function DecisionModal({ person, application, user, onClose, onSaved }: { person: Pick<Person, "nom" | "prenom">; application: Pick<SheetApplication, "id" | "statut" | "typeBourse">; user: User | null; onClose: () => void; onSaved: () => void }) {
  const types = useLoad<ScholarshipType[]>("/types-bourse");
  const [decision, setDecision] = useState<"ACCEPTEE" | "REFUSEE" | "EN_DELIBERATION" | "">(DECIDED.includes(application.statut) ? (application.statut as "ACCEPTEE" | "REFUSEE") : "");
  const [type, setType] = useState(application.typeBourse?.id ?? "");
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const list = types.data ?? [];
  // Une seule bourse au catalogue : elle est déjà choisie.
  const chosen = type || (list.length === 1 ? list[0].id : "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!decision) return action.setError("Choisissez une réponse.");
    if (decision === "ACCEPTEE" && !chosen) return action.setError("Choisissez la bourse accordée.");
    void action.run(async () => {
      await send(`/demandes-bourse/${application.id}/decision`, "PATCH", { statut: decision, ...(decision === "ACCEPTEE" ? { typeBourseId: chosen } : {}) }, true);
      toast(decision === "ACCEPTEE" ? "Bourse accordée. Il reste à faire l'inscription." : decision === "REFUSEE" ? "Refus enregistré." : "C'est noté : la décision viendra plus tard.");
      onSaved();
      onClose();
    });
  };
  return (
    <>
      <Modal title={`Décision pour ${fullName(person)}`} onClose={onClose}>
        <form className="entity-form" onSubmit={submit}>
          <PillChoice label="La réponse" value={decision} onChange={setDecision} choices={[{ value: "ACCEPTEE", label: "Bourse accordée" }, { value: "REFUSEE", label: "Refusée" }, ...(DECIDED.includes(application.statut) ? [] : [{ value: "EN_DELIBERATION" as const, label: "Pas encore décidé" }])]} />
          {decision === "ACCEPTEE" && (!types.data ? (types.error ? <p className="form-error">{types.error}</p> : <LoadingBlock lines={3} />) : (
            <div className="field">
              <span className="field-label">Quelle bourse ?</span>
              <div className="choice-lines" role="radiogroup" aria-label="Quelle bourse ?">
                {list.map((item) => <button key={item.id} type="button" role="radio" aria-checked={chosen === item.id} onClick={() => setType(item.id)}><i aria-hidden="true" /><span><strong>{item.nom}</strong>{Number(item.tauxReduction) > 0 && <small>La scolarité baisse de {Number(item.tauxReduction)} %</small>}</span></button>)}
              </div>
              {!list.length && <p className="notice warn">{hasAccess(user, "tuition-settings", "edit") ? <>Aucune bourse n&apos;est encore enregistrée. <button type="button" className="link-button" onClick={() => setAdding(true)}>Ajouter une bourse</button></> : "Aucune bourse n'est encore enregistrée. Demandez à l'administrateur de l'ajouter."}</p>}
            </div>
          ))}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={!decision} label="Enregistrer la décision" onCancel={onClose} />
        </form>
      </Modal>
      {adding && <NewScholarship onClose={() => setAdding(false)} onSaved={types.reload} />}
    </>
  );
}

const REQUESTED = [{ value: "PREMIERE_ANNEE", label: "1re année" }, { value: "DEUXIEME_ANNEE", label: "2e année" }];

/** Corriger ce que la personne a demandé. Seul ce qui change est envoyé. */
export function ApplicationModal({ person, application, onClose, onSaved }: { person: Pick<Person, "nom" | "prenom">; application: SheetApplication; onClose: () => void; onSaved: () => void }) {
  const { ready, programs } = useSchoolChoices();
  const [level, setLevel] = useState(application.niveauDemande);
  const [first, setFirst] = useState(application.filiereSouhaitee);
  const [second, setSecond] = useState(application.filiereSecondaireSouhaitee ?? "");
  const [school, setSchool] = useState(application.ecoleOrigine ?? "");
  const action = useAction();
  const known = programs.some((item) => item.nom === first);
  const body = {
    ...(level !== application.niveauDemande ? { niveauDemande: level } : {}),
    ...(first !== application.filiereSouhaitee ? { filiereSouhaitee: first } : {}),
    ...(second !== (application.filiereSecondaireSouhaitee ?? "") ? { filiereSecondaireSouhaitee: second || null } : {}),
    ...(school.trim() !== (application.ecoleOrigine ?? "") ? { ecoleOrigine: school.trim() || null } : {}),
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/demandes-bourse/${application.id}/informations`, "PATCH", body, true);
      toast("Demande corrigée.");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={`Demande ${de(fullName(person))}`} onClose={onClose}>
      {!ready ? <LoadingBlock lines={4} /> : (
        <form className="entity-form" onSubmit={submit}>
          {application.niveauFige
            ? <p className="quiet-note">Année demandée : {requestedLevel(application.niveauDemande)}. Elle ne change plus, car des frais sont déjà payés.</p>
            : <PillChoice label="Année demandée" value={level} onChange={setLevel} choices={REQUESTED} />}
          <ProgramPicker label="Filière souhaitée" value={programs.find((item) => item.nom === first)?.id ?? ""} onChange={(id) => setFirst(programs.find((item) => item.id === id)?.nom ?? first)} programs={programs} />
          {!known && <p className="quiet-note">Aujourd&apos;hui : « {first} », qui n&apos;est pas dans la liste de l&apos;école.</p>}
          <label>Deuxième choix (facultatif)
            <select value={second} onChange={(event) => setSecond(event.target.value)}>
              <option value="">Aucun</option>
              {second && !programs.some((item) => item.nom === second) && <option value={second}>{second}</option>}
              {programs.filter((item) => item.nom !== first).map((item) => <option key={item.id} value={item.nom}>{item.nom}</option>)}
            </select>
          </label>
          <label>École d&apos;avant (facultatif)<input value={school} onChange={(event) => setSchool(event.target.value)} /></label>
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={!Object.keys(body).length} onCancel={onClose} />
        </form>
      )}
    </Modal>
  );
}

function Step({ state, title, children, action }: { state: "done" | "now" | "later" | "no"; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <li className={state} aria-current={state === "now" ? "step" : undefined}>
      <i aria-hidden="true">{state === "done" && <Check size={16} strokeWidth={3} />}</i>
      <span><strong>{title}</strong>{children && <small>{children}</small>}</span>
      {action}
    </li>
  );
}

export function ScholarshipTab({ person, applications, user, onChanged }: { person: Person; applications: SheetApplication[]; user: User | null; onChanged: () => void }) {
  return <>{applications.map((item, index) => <ApplicationSteps key={item.id} person={person} application={item} title={applications.length > 1 ? `Demande ${index + 1}, du ${formatDate(item.dateDepot)}` : "Où en est sa demande"} user={user} onChanged={onChanged} />)}</>;
}

function ApplicationSteps({ person, application, title, user, onChanged }: { person: Person; application: SheetApplication; title: string; user: User | null; onChanged: () => void }) {
  const [open, setOpen] = useState<"entretien" | "decision" | "demande" | null>(null);
  const action = useAction();
  const canEdit = hasAccess(user, "scholarships", "edit");
  const canEnroll = hasAccess(user, "enrollments", "edit");
  const decided = DECIDED.includes(application.statut);
  const accepted = application.statut === "ACCEPTEE";
  const enrolled = application.inscriptions.length > 0;
  const interview = Boolean(application.dateEntretien);
  const removal = () => void removeRecord({ kind: "demande", id: application.id, name: fullName(person) }).then((ok) => ok && onChanged());
  return (
    <section className="sheet-part">
      <h2>{title}</h2>
      <ol className="stepline">
        <Step state="done" title="Demande reçue">Le {formatDate(application.dateDepot)}</Step>
        <Step state={interview || decided ? "done" : "now"} title={interview ? "Entretien fixé" : decided ? "Sans entretien" : "Entretien à fixer"}
          action={!decided && canEdit && <button type="button" className={interview ? "link-button" : "primary-button compact"} onClick={() => setOpen("entretien")}>{interview ? "Changer" : "Fixer l'entretien"}</button>}>
          {interview ? `${momentText(application.dateEntretien!)}${application.equipeEntretien ? `, avec ${application.equipeEntretien}` : ""}` : null}
        </Step>
        <Step state={accepted ? "done" : decided ? "no" : interview ? "now" : "later"} title={accepted ? "Bourse accordée" : decided ? "Demande refusée" : "Décision à prendre"}
          action={canEdit && <button type="button" className={!decided && interview ? "primary-button compact" : "link-button"} onClick={() => setOpen("decision")}>{decided ? "Changer" : "Décider"}</button>}>
          {accepted ? `${application.typeBourse?.nom ?? "Bourse"}${application.dateDecision ? `, le ${formatDate(application.dateDecision)}` : ""}` : decided && application.dateDecision ? `Le ${formatDate(application.dateDecision)}` : null}
        </Step>
        {(accepted || !decided) && <Step state={enrolled ? "done" : accepted ? "now" : "later"} title={enrolled ? "Inscription faite" : "Inscription"}
          action={accepted && !enrolled && canEnroll && <button type="button" className="primary-button compact" onClick={() => navigateTo(`${NEW_STUDENT_PATH}?demande=${application.id}`)}>Inscrire</button>} />}
      </ol>
      <Facts items={[
        ["Filière souhaitée", application.filiereSouhaitee],
        ["Deuxième choix", application.filiereSecondaireSouhaitee],
        ["Année demandée", requestedLevel(application.niveauDemande)],
        ["École d'avant", application.ecoleOrigine],
      ]} />
      <div className="sheet-links">
        {canEdit && <button type="button" className="link-button" onClick={() => setOpen("demande")}><PencilLine size={17} aria-hidden="true" /> Corriger la demande</button>}
        {accepted && <button type="button" className="link-button" disabled={action.busy} onClick={() => void action.run(() => scholarshipCertificate(application.id, `${fullName(person)} · ${application.typeBourse?.nom ?? "Bourse"}`))}><FileBadge size={17} aria-hidden="true" /> Imprimer le certificat de bourse</button>}
        {canEdit && <button type="button" className="link-button danger" onClick={removal}><Trash2 size={17} aria-hidden="true" /> Supprimer la demande</button>}
      </div>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {open === "entretien" && <InterviewModal person={person} application={application} onClose={() => setOpen(null)} onSaved={onChanged} />}
      {open === "decision" && <DecisionModal person={person} application={application} user={user} onClose={() => setOpen(null)} onSaved={onChanged} />}
      {open === "demande" && <ApplicationModal person={person} application={application} onClose={() => setOpen(null)} onSaved={onChanged} />}
    </section>
  );
}
