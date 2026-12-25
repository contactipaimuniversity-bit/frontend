"use client";

import { FormEvent, useState } from "react";
import { CityInput } from "@/components/city-input";
import { toast } from "@/components/feedback";
import { FormActions, Modal, PillChoice, send, today, useAction } from "@/components/ui-kit";
import { Person } from "@/lib/types";
import { de } from "@/lib/words";

// Les renseignements d'une personne : les mêmes champs pour l'ajouter et pour la corriger.

export type PersonDraft = { nom: string; prenom: string; sexe: string; telephone: string; dateNaissance: string; lieuNaissance: string; quartier: string; ville: string; tuteurNom: string; tuteurPrenom: string; tuteurTelephone: string };

export const draftOf = (person?: Partial<Person> | null): PersonDraft => ({
  nom: person?.nom ?? "",
  prenom: person?.prenom ?? "",
  sexe: person?.sexe ?? "",
  telephone: person?.telephone ?? "",
  dateNaissance: person?.dateNaissance?.slice(0, 10) ?? "",
  lieuNaissance: person?.lieuNaissance ?? "",
  quartier: person?.quartier ?? "",
  ville: person?.ville ?? "",
  tuteurNom: person?.tuteurNom ?? "",
  tuteurPrenom: person?.tuteurPrenom ?? "",
  tuteurTelephone: person?.tuteurTelephone ?? "",
});

type Fields = { draft: PersonDraft; onChange: (patch: Partial<PersonDraft>) => void; autoFocus?: boolean };

export function IdentityFields({ draft, onChange, autoFocus }: Fields) {
  return (
    <>
      <div className="form-grid">
        <label>Nom<input required autoFocus={autoFocus} autoComplete="off" value={draft.nom} onChange={(event) => onChange({ nom: event.target.value })} /></label>
        <label>Prénom<input required autoComplete="off" value={draft.prenom} onChange={(event) => onChange({ prenom: event.target.value })} /></label>
      </div>
      <PillChoice label="Sexe" value={draft.sexe} onChange={(sexe) => onChange({ sexe })} choices={[{ value: "F", label: "Féminin" }, { value: "M", label: "Masculin" }]} />
      <div className="form-grid">
        <label>Date de naissance<input type="date" max={today()} value={draft.dateNaissance} onChange={(event) => onChange({ dateNaissance: event.target.value })} /></label>
        <label>Lieu de naissance<input autoComplete="off" value={draft.lieuNaissance} onChange={(event) => onChange({ lieuNaissance: event.target.value })} /></label>
      </div>
      <label>Téléphone<input type="tel" autoComplete="off" value={draft.telephone} onChange={(event) => onChange({ telephone: event.target.value })} /></label>
    </>
  );
}

export function FamilyFields({ draft, onChange }: Fields) {
  return (
    <>
      <div className="form-grid">
        <label>Quartier<input autoComplete="off" value={draft.quartier} onChange={(event) => onChange({ quartier: event.target.value })} /></label>
        <label>Ville<CityInput value={draft.ville} onChange={(ville) => onChange({ ville })} /></label>
      </div>
      <p className="form-part">Parent ou tuteur à prévenir</p>
      <div className="form-grid">
        <label>Son nom<input autoComplete="off" value={draft.tuteurNom} onChange={(event) => onChange({ tuteurNom: event.target.value })} /></label>
        <label>Son prénom<input autoComplete="off" value={draft.tuteurPrenom} onChange={(event) => onChange({ tuteurPrenom: event.target.value })} /></label>
      </div>
      <label>Son téléphone<input type="tel" autoComplete="off" value={draft.tuteurTelephone} onChange={(event) => onChange({ tuteurTelephone: event.target.value })} /></label>
    </>
  );
}

export type Birth = Pick<PersonDraft, "dateNaissance" | "lieuNaissance">;

/** Ce qui manque à la naissance d'une personne pour un papier officiel. */
export const birthGap = ({ dateNaissance, lieuNaissance }: { dateNaissance?: string | null; lieuNaissance?: string | null }) =>
  !dateNaissance ? (lieuNaissance ? "sa date de naissance" : "sa date et son lieu de naissance") : lieuNaissance ? "" : "son lieu de naissance";

/** Écrire la naissance d'une personne au moment où un papier en a besoin. */
export function BirthModal({ person, label = "Enregistrer", onClose, onSaved }: { person: { id: string; prenom: string } & Partial<Birth>; label?: string; onClose: () => void; onSaved: (birth: Birth) => void | Promise<void> }) {
  const [birth, setBirth] = useState<Birth>({ dateNaissance: person.dateNaissance?.slice(0, 10) ?? "", lieuNaissance: person.lieuNaissance ?? "" });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/personnes/${person.id}`, "PATCH", { dateNaissance: birth.dateNaissance, lieuNaissance: birth.lieuNaissance.trim() || null }, true);
      await onSaved(birth);
      onClose();
    });
  };
  return (
    <Modal title={`Naissance ${de(person.prenom)}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Date de naissance<input type="date" required autoFocus max={today()} value={birth.dateNaissance} onChange={(event) => setBirth({ ...birth, dateNaissance: event.target.value })} /></label>
          <label>Lieu de naissance<input autoComplete="off" value={birth.lieuNaissance} onChange={(event) => setBirth({ ...birth, lieuNaissance: event.target.value })} /></label>
        </div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!birth.dateNaissance} label={label} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Corriger ou compléter une fiche déjà faite. */
export function IdentityModal({ person, onClose, onSaved }: { person: Person; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState(() => draftOf(person));
  const action = useAction();
  const onChange = (patch: Partial<PersonDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/personnes/${person.id}`, "PATCH", Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim() || null])), true);
      toast("Informations enregistrées.");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={`Informations ${de(person.prenom)}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <IdentityFields draft={draft} onChange={onChange} />
        <FamilyFields draft={draft} onChange={onChange} />
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
