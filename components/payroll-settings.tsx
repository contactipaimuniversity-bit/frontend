"use client";

import { FormEvent, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, LoadingBlock, Modal, PageActions, PillChoice, personName, send, useAction, useAutoOpen, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { RubricRow } from "@/lib/payroll";
import { normalizeSearch } from "@/lib/search-match";
import { CATEGORIES, RUBRIC_TYPES, Rubric, StaffRow, rubricText, rubricValue } from "@/lib/staff";
import { ExpenseCategory, User } from "@/lib/types";

// Les réglages de la paie : ce qui s'ajoute au salaire, ce qui s'en retire, et
// les règles de congé. On n'y revient que rarement : l'écran de la paie n'en parle pas.

type SectionProps = { user: User | null; signal: number };

export function Rubrics({ user, signal }: SectionProps) {
  const canEdit = hasAccess(user, "payroll", "edit");
  const list = useLoad<RubricRow[]>("/paie/rubriques", signal);
  const [open, setOpen] = useState<RubricRow | "nouvelle" | null>(null);
  useAutoOpen("nouveau", () => { if (canEdit) setOpen("nouvelle"); });
  const own = (rubric: RubricRow) => rubric.employes.filter((item) => item.employe.statut !== "SORTI").length;
  const who = (rubric: RubricRow) => {
    const people = own(rubric);
    const extra = people ? `${people} ${people > 1 ? "personnes ont leur propre montant" : "personne a son propre montant"}` : "";
    if (!rubric.categories.length) return extra || "Pour personne pour l'instant";
    const all = Object.keys(CATEGORIES);
    const base = rubric.categories.length === all.length ? "Pour tous" : all.length - rubric.categories.length === 1 && !rubric.categories.includes("ENSEIGNANT_VACATAIRE") ? "Pour tous, sauf les professeurs payés à l'heure" : `Pour : ${rubric.categories.map((item) => CATEGORIES[item]?.toLowerCase()).join(", ")}`;
    return [base, extra].filter(Boolean).join(". ");
  };
  return (
    <>
      <PageActions>{canEdit && <button type="button" className="primary-button compact" onClick={() => setOpen("nouvelle")}><Plus size={18} aria-hidden="true" /> Ajouter une prime ou une retenue</button>}</PageActions>
      {list.error && <p className="notice warn">{list.error}</p>}
      {(["GAIN", "RETENUE", "PATRONALE"] as const).map((type) => {
        const rows = list.data?.filter((rubric) => rubric.type === type);
        return (
          <section key={type} className="list-group">
            <h2>{RUBRIC_TYPES[type].many}</h2>
            <ListRows faces={false} onOpen={canEdit ? setOpen : undefined} empty={<p>Rien pour l&apos;instant.</p>}
              items={rows?.map((rubric): ListItem<RubricRow> => ({ key: rubric.id, name: rubric.libelle, detail: `${rubricText(rubric)}. ${who(rubric)}`, marks: rubric.actif ? [] : [{ text: "Ne compte plus", tone: "off" }], row: rubric })) ?? (list.error ? [] : null)} />
          </section>
        );
      })}
      <p className="quiet-note">Les taux de la CNSS viennent du barème publié pour 2023. Faites-les confirmer par votre comptable ou par la CNSS avant la première vraie paie.</p>
      {open && <RubricWindow key={open === "nouvelle" ? "nouvelle" : open.id} rubric={open === "nouvelle" ? undefined : list.data?.find((item) => item.id === open.id) ?? open} onClose={() => setOpen(null)} onSaved={list.reload} />}
    </>
  );
}

type Draft = { libelle: string; type: Rubric["type"]; mode: Rubric["mode"]; valeur: string; plafond: string; compteNumero: string; actif: boolean };
const MODES: Array<{ value: Rubric["mode"]; label: string }> = [
  { value: "FIXE", label: "Le même montant chaque mois" },
  { value: "VARIABLE", label: "Un montant tapé chaque mois" },
  { value: "POURCENTAGE_BRUT", label: "Un pourcentage du salaire" },
];
/** Le code que garde l'ordinateur, tiré du nom : personne n'a à l'inventer. */
const codeOf = (name: string, known: string[]) => {
  const base = normalizeSearch(name).toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 20) || "PRIME_";
  let code = base;
  for (let index = 2; known.includes(code) || ["BASE", "VACATION", "ABSENCE"].includes(code); index += 1) code = `${base}_${index}`;
  return code;
};

/** Créer ou corriger une prime, une retenue ou une cotisation. */
export function RubricWindow({ rubric, onClose, onSaved, onCreated }: { rubric?: RubricRow; onClose: () => void; onSaved: () => void; onCreated?: (rubric: Rubric) => void }) {
  const known = useLoad<Rubric[]>(rubric ? null : "/paie/rubriques");
  const [draft, setDraft] = useState<Draft>(() => rubric
    ? { libelle: rubric.libelle, type: rubric.type, mode: rubric.mode, valeur: String(Number(rubric.valeur)), plafond: rubric.plafond ? String(Number(rubric.plafond)) : "", compteNumero: rubric.compteNumero ?? "", actif: rubric.actif }
    : { libelle: "", type: "GAIN", mode: "FIXE", valeur: "", plafond: "", compteNumero: "", actif: true });
  const [categories, setCategories] = useState<string[]>(rubric?.categories ?? []);
  const [person, setPerson] = useState<{ id: string; name: string; value: string } | null>(null);
  const action = useAction();
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const percent = draft.mode.startsWith("POURCENTAGE");
  const modes = draft.mode === "POURCENTAGE_BASE" ? MODES.map((item) => (item.value === "POURCENTAGE_BRUT" ? { ...item, value: "POURCENTAGE_BASE" as const } : item)) : MODES;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const body = { ...draft, valeur: draft.mode === "VARIABLE" ? 0 : draft.valeur || 0, plafond: percent ? draft.plafond || null : null, categories };
      const saved = rubric
        ? await send<Rubric>(`/paie/rubriques/${rubric.id}`, "PATCH", body, true)
        : await send<Rubric>("/paie/rubriques", "POST", { ...body, code: codeOf(draft.libelle, (known.data ?? []).map((item) => item.code)), ordre: draft.type === "GAIN" ? 45 : draft.type === "RETENUE" ? 75 : 85 }, true);
      toast(`${draft.libelle} : c'est enregistré.`);
      onSaved();
      if (!rubric && onCreated) onCreated(saved);
      else onClose();
    });
  };
  const giveOwn = (employeId: string, valeur: string | null) => action.run(async () => {
    if (!rubric) return;
    await send(`/paie/employes/${employeId}/rubriques`, "PUT", { rubriqueId: rubric.id, valeur }, true);
    toast(valeur === null ? "C'est retiré." : "Montant enregistré.");
    setPerson(null);
    onSaved();
  });
  return (
    <>
      <Modal title={rubric ? rubric.libelle : "Ajouter une prime ou une retenue"} onClose={onClose}>
        <form className="entity-form" onSubmit={submit}>
          {!rubric && <PillChoice label="C'est" value={draft.type} onChange={(type) => set({ type })} choices={(Object.keys(RUBRIC_TYPES) as Rubric["type"][]).map((value) => ({ value, label: RUBRIC_TYPES[value].label }))} />}
          <label>Nom<input required minLength={2} autoComplete="off" placeholder={draft.type === "GAIN" ? "Prime de logement" : draft.type === "RETENUE" ? "Prêt de l'école" : ""} value={draft.libelle} onChange={(event) => set({ libelle: event.target.value })} /></label>
          <PillChoice label="Combien ?" value={draft.mode} onChange={(mode) => set({ mode })} choices={modes} />
          {draft.mode !== "VARIABLE" && (
            <div className="form-grid">
              {percent ? <label>Pourcentage<input required type="number" min="0" max="100" step="0.01" value={draft.valeur} onChange={(event) => set({ valeur: event.target.value })} /></label>
                : <label>Montant par mois{categories.length ? "" : " (facultatif)"}<MoneyInput required={categories.length > 0} min={0} value={draft.valeur} onChange={(valeur) => set({ valeur })} /></label>}
              {percent && <label>Compter le salaire jusqu&apos;à (facultatif)<MoneyInput min={1} value={draft.plafond} onChange={(plafond) => set({ plafond })} /></label>}
            </div>
          )}
          <div className="field">
            <span className="field-label">Pour qui, d&apos;office ?</span>
            {Object.entries(CATEGORIES).map(([value, label]) => <label key={value} className="check-line"><input type="checkbox" checked={categories.includes(value)} onChange={() => setCategories((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]))} /><span>{label}</span></label>)}
            {!categories.length && <small>Personne de coché : elle se donne une personne à la fois, sur sa fiche.</small>}
          </div>
          {rubric && draft.mode !== "VARIABLE" && (
            <div className="field">
              <span className="field-label">Montants propres à certaines personnes</span>
              {rubric.employes.length > 0 && (
                <ul className="unit-lines money">
                  {rubric.employes.map((item) => <li key={item.employeId}><span><strong>{personName(item.employe)}</strong></span><b>{rubricValue(rubric, item.valeur)}</b><button type="button" className="link-button" onClick={() => setPerson({ id: item.employeId, name: personName(item.employe), value: String(Number(item.valeur)) })}>Changer</button></li>)}
                </ul>
              )}
              <button type="button" className="link-button" onClick={() => setPerson({ id: "", name: "", value: "" })}>Donner un montant à une personne</button>
            </div>
          )}
          <details className="sheet-more">
            <summary>Voir plus</summary>
            <div className="entity-form">
              {draft.type !== "GAIN" && <label>Compte en comptabilité (facultatif)<input maxLength={12} autoComplete="off" placeholder="431 pour la CNSS" value={draft.compteNumero} onChange={(event) => set({ compteNumero: event.target.value })} /></label>}
              {rubric && <label className="check-line"><input type="checkbox" checked={draft.actif} onChange={(event) => set({ actif: event.target.checked })} /><span>Compter dans les prochaines paies<small>Décochez pour ne plus l&apos;utiliser. Les anciens bulletins ne changent pas.</small></span></label>}
              {!rubric && draft.type === "GAIN" && <p className="quiet-note">Rien d&apos;autre à remplir.</p>}
            </div>
          </details>
          {action.error && !person && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={!rubric && !known.data} onCancel={onClose} />
        </form>
      </Modal>
      {rubric && person && <OwnAmount rubric={rubric} person={person} busy={action.busy} error={action.error} onChange={setPerson} onClose={() => { action.setError(""); setPerson(null); }} onSave={(valeur) => void giveOwn(person.id, valeur)} />}
    </>
  );
}

function OwnAmount({ rubric, person, busy, error, onChange, onClose, onSave }: { rubric: RubricRow; person: { id: string; name: string; value: string }; busy: boolean; error: string; onChange: (person: { id: string; name: string; value: string }) => void; onClose: () => void; onSave: (value: string | null) => void }) {
  const known = rubric.employes.some((item) => item.employeId === person.id);
  const staff = useLoad<{ data: StaffRow[] }>(person.name ? null : "/rh/employes?limit=200&statut=ACTIF");
  const free = (staff.data?.data ?? []).filter((item) => !rubric.employes.some((own) => own.employeId === item.id));
  const percent = rubric.mode.startsWith("POURCENTAGE");
  return (
    <Modal title={`${rubric.libelle} : montant d'une personne`} onClose={onClose}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); onSave(person.value); }}>
        {person.name ? <p className="quiet-note">{person.name}</p> : (
          <label>Qui ?
            <select required value={person.id} onChange={(event) => onChange({ ...person, id: event.target.value })}>
              <option value="">Choisir</option>
              {free.map((item) => <option key={item.id} value={item.id}>{personName(item)}</option>)}
            </select>
          </label>
        )}
        {percent ? <label>Pourcentage<input required type="number" min="0" max="100" step="0.01" value={person.value} onChange={(event) => onChange({ ...person, value: event.target.value })} /></label>
          : <label>Montant par mois<MoneyInput required min={0} value={person.value} onChange={(value) => onChange({ ...person, value })} /></label>}
        {known && <div className="sheet-links"><button type="button" className="link-button danger" disabled={busy} onClick={() => onSave(null)}>Retirer ce montant</button></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <FormActions busy={busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Congés, jours travaillés, budget ----------

type HrSettings = { joursCongeAnnuel: number; joursOuvresMois: number; categoriePaieId?: string | null };

export function PayRules({ user, signal }: SectionProps) {
  const canEdit = hasAccess(user, "hr", "edit");
  const settings = useLoad<HrSettings>("/rh/parametres", signal);
  const categories = useLoad<ExpenseCategory[]>("/finances/categories", signal);
  const [draft, setDraft] = useState<Partial<HrSettings> | null>(null);
  const action = useAction();
  if (!settings.data) return settings.error ? <p className="notice warn">{settings.error}</p> : <LoadingBlock lines={5} />;
  const current = { ...settings.data, ...draft };
  const set = (change: Partial<HrSettings>) => setDraft({ ...draft, ...change });
  const save = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/rh/parametres", "PATCH", { joursCongeAnnuel: current.joursCongeAnnuel, joursOuvresMois: current.joursOuvresMois, categoriePaieId: current.categoriePaieId || null }, true);
      toast("Réglages enregistrés.");
      setDraft(null);
      settings.reload();
    });
  };
  return (
    <form className="entity-form rules-form" onSubmit={save}>
      <fieldset disabled={!canEdit}>
        <section className="sheet-part">
          <h2>Congés et absences</h2>
          <label>Jours de congé par an<input required type="number" min="0" max="60" value={current.joursCongeAnnuel} onChange={(event) => set({ joursCongeAnnuel: Number(event.target.value) })} /><small>Chaque mois travaillé en donne une part.</small></label>
          <label>Jours travaillés dans un mois<input required type="number" min="20" max="31" value={current.joursOuvresMois} onChange={(event) => set({ joursOuvresMois: Number(event.target.value) })} /><small>Une journée d&apos;absence non excusée retire le salaire du mois divisé par ce nombre.</small></label>
        </section>
        <section className="sheet-part">
          <h2>Budget</h2>
          <label>Les salaires comptent dans
            <select value={current.categoriePaieId ?? ""} onChange={(event) => set({ categoriePaieId: event.target.value })}>
              <option value="">Ne pas compter les salaires dans le budget</option>
              {(categories.data ?? []).filter((category) => category.actif || category.id === current.categoriePaieId).map((category) => <option key={category.id} value={category.id}>{category.nom}</option>)}
            </select>
            <small>Chaque paie validée est alors comptée dans cette catégorie du budget.</small>
          </label>
        </section>
      </fieldset>
      {(action.error || categories.error) && <p className="form-error" role="alert">{action.error || categories.error}</p>}
      {canEdit && draft && <div className="form-actions"><button type="button" className="secondary-button" disabled={action.busy} onClick={() => setDraft(null)}>Annuler</button><button type="submit" className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : "Enregistrer"}</button></div>}
    </form>
  );
}
