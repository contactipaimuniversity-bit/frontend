"use client";

import { FormEvent, useState } from "react";
import { toast } from "@/components/feedback";
import { useSchoolChoices } from "@/components/student-windows";
import { FormActions, LoadingBlock, Modal, PillChoice, send, today, useAction, useLoad } from "@/components/ui-kit";
import { ProspectRelance, formatDate, fullName } from "@/lib/types";
import { de, phoneText } from "@/lib/words";

// Les personnes intéressées par l'école : les ajouter, puis noter chaque appel.

const SOURCES = ["Bouche-à-oreille", "Étudiant ou ancien étudiant", "Parent ou proche", "Facebook", "WhatsApp", "TikTok", "Instagram", "Site internet", "Affiche ou banderole", "Radio ou télévision", "Visite dans son établissement", "Salon ou événement", "Passage devant l'université"];

/** Le choix d'une filière dans une liste courte ; un ancien texte tapé à la main reste proposé. */
export function ProgramSelect({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const { programs } = useSchoolChoices();
  return (
    <label>{label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Pas encore choisie</option>
        {value && !programs.some((item) => item.nom === value) && <option value={value}>{value}</option>}
        {programs.map((item) => <option key={item.id} value={item.nom}>{item.nom}</option>)}
      </select>
    </label>
  );
}

export type ProspectInfo = { id: string; statutRelance: string; filiereSouhaitee?: string | null; intention?: string | null; sourceConnaissance?: string | null; personne?: { nom: string; prenom: string; telephone?: string | null } };

/** Ajouter une personne intéressée, ou corriger ce qu'on sait d'elle. */
export function ProspectModal({ prospect, onClose, onSaved }: { prospect?: ProspectInfo; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    nom: prospect?.personne?.nom ?? "",
    prenom: prospect?.personne?.prenom ?? "",
    telephone: prospect?.personne?.telephone ?? "",
    filiereSouhaitee: prospect?.filiereSouhaitee ?? "",
    intention: prospect?.intention ?? "",
    sourceConnaissance: prospect?.sourceConnaissance ?? "",
  });
  const action = useAction();
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      if (prospect) await send(`/prospects/${prospect.id}`, "PATCH", Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value.trim() || null])), true);
      else await send("/prospects", "POST", form, true);
      toast(prospect ? "Informations enregistrées." : `${form.prenom} est dans la liste des personnes à appeler.`);
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={prospect ? `Informations ${de(form.prenom)}` : "Ajouter une personne intéressée"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Nom<input required autoFocus={!prospect} autoComplete="off" value={form.nom} onChange={(event) => set({ nom: event.target.value })} /></label>
          <label>Prénom<input required autoComplete="off" value={form.prenom} onChange={(event) => set({ prenom: event.target.value })} /></label>
        </div>
        <div className="form-grid">
          <label>Téléphone<input type="tel" required={!prospect} autoComplete="off" value={form.telephone} onChange={(event) => set({ telephone: event.target.value })} /></label>
          <ProgramSelect label="Filière qui l'intéresse" value={form.filiereSouhaitee} onChange={(filiereSouhaitee) => set({ filiereSouhaitee })} />
        </div>
        <label>Ce que la personne veut (facultatif)<input value={form.intention} placeholder="Par exemple : visiter l'université" onChange={(event) => set({ intention: event.target.value })} /></label>
        <label>Comment a-t-elle connu l&apos;école ? (facultatif)<input list="prospect-sources" maxLength={160} value={form.sourceConnaissance} placeholder="Choisir ou écrire" onChange={(event) => set({ sourceConnaissance: event.target.value })} /></label>
        <datalist id="prospect-sources">{SOURCES.map((source) => <option key={source} value={source} />)}</datalist>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

export const CALL_RESULTS = [
  { value: "A_RELANCER", label: "À rappeler" },
  { value: "RELANCE", label: "On attend sa réponse" },
  { value: "CONVERTI", label: "Veut s'inscrire" },
  { value: "ABANDONNE", label: "Ne veut plus venir" },
];
export const callResult = (status: string) => CALL_RESULTS.find((item) => item.value === status)?.label ?? status;

/** Noter ce qui s'est dit au téléphone, et quand rappeler. */
export function CallModal({ prospect, onClose, onSaved }: { prospect: ProspectInfo; onClose: () => void; onSaved: (result: string) => void }) {
  const [said, setSaid] = useState("");
  const [result, setResult] = useState("");
  const [next, setNext] = useState("");
  const action = useAction();
  const name = fullName(prospect.personne);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!result) return action.setError("Choisissez la suite de l'appel.");
    void action.run(async () => {
      await send(`/prospects/${prospect.id}/relances`, "POST", { commentaire: said.trim() || callResult(result), intention: prospect.intention || null, statutRelance: result, dateProchaineRelance: result === "A_RELANCER" && next ? next : null }, true);
      toast("Appel noté.");
      onSaved(result);
      onClose();
    });
  };
  return (
    <Modal title={`Appel à ${name}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {prospect.personne?.telephone && <p className="call-number"><a href={`tel:${prospect.personne.telephone}`}>{phoneText(prospect.personne.telephone)}</a></p>}
        <PillChoice label="Après l'appel" value={result} onChange={setResult} choices={CALL_RESULTS} />
        {result === "A_RELANCER" && <label>Rappeler le (facultatif)<input type="date" min={today()} value={next} onChange={(event) => setNext(event.target.value)} /></label>}
        <label>Ce qui s&apos;est dit (facultatif)<textarea maxLength={3000} rows={3} value={said} placeholder="Ses questions, ce qui a été promis…" onChange={(event) => setSaid(event.target.value)} /></label>
        <details className="sheet-more"><summary>Les appels d&apos;avant</summary><CallHistory prospectId={prospect.id} /></details>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Noter l'appel" onCancel={onClose} />
      </form>
    </Modal>
  );
}

export function CallHistory({ prospectId, signal = 0 }: { prospectId: string; signal?: number }) {
  const calls = useLoad<ProspectRelance[]>(`/prospects/${prospectId}/relances`, signal);
  if (calls.error && !calls.data) return <p className="form-error">{calls.error}</p>;
  if (!calls.data) return <LoadingBlock lines={2} />;
  if (!calls.data.length) return <p className="quiet-note">Aucun appel noté pour l&apos;instant.</p>;
  return (
    <ul className="note-list">
      {calls.data.map((call) => (
        <li key={call.id}>
          <strong>{formatDate(call.date)} · {callResult(call.statutRelance)}</strong>
          <p>{call.commentaire}</p>
          <small>{call._offline ? "Pas encore envoyé" : `Noté par ${call.utilisateurNom}`}{call.dateProchaineRelance ? ` · à rappeler le ${formatDate(call.dateProchaineRelance)}` : ""}</small>
        </li>
      ))}
    </ul>
  );
}
