"use client";

import { FormEvent, useState } from "react";
import { askConfirm, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { RubricWindow } from "@/components/payroll-settings";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, Modal, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { RubricRow, Slip, appliesTo, printSlips } from "@/lib/payroll";
import { monthLabel } from "@/lib/pdf-docs";
import { Staff, rubricText, rubricValue } from "@/lib/staff";
import { User, formatMoney, fullName } from "@/lib/types";
import { de } from "@/lib/words";

// Sur la fiche d'un employé : ce qui s'ajoute à son salaire ou s'en retire
// chaque mois, et ses bulletins déjà faits.

type SlipRow = Staff["bulletins"][number];

export function StaffPay({ staff, user, onSaved }: { staff: Staff; user: User | null; onSaved: (staff: Staff) => void }) {
  const reads = hasAccess(user, "payroll") || hasAccess(user, "payroll-approval");
  const canEdit = hasAccess(user, "payroll", "edit") && staff.statut !== "SORTI";
  const rubrics = useLoad<RubricRow[]>(reads ? "/paie/rubriques" : null);
  const [open, setOpen] = useState<RubricRow | "ajouter" | "nouvelle" | null>(null);
  const action = useAction();
  if (!reads) return null;

  const own = (rubric: RubricRow) => staff.rubriques.find((item) => item.rubriqueId === rubric.id);
  const known = (rubrics.data ?? []).filter((rubric) => rubric.actif && rubric.mode !== "VARIABLE" && rubric.type !== "PATRONALE");
  const mine = known.filter((rubric) => own(rubric) || appliesTo({ ...rubric, employes: [] }, staff));
  const changed = (next: Staff) => { onSaved(next); rubrics.reload(); };
  const remove = async (rubric: RubricRow) => {
    const general = rubric.categories.includes(staff.categorie);
    if (!(await askConfirm({ title: `Retirer « ${rubric.libelle} » ?`, message: general ? `Le montant commun reviendra : ${rubricText(rubric).toLowerCase()}.` : "Elle ne comptera plus dans ses prochains bulletins.", confirmLabel: "Retirer", danger: true }))) return;
    void action.run(async () => { changed(await send<Staff>(`/paie/employes/${staff.id}/rubriques`, "PUT", { rubriqueId: rubric.id, valeur: null }, true)); toast("C'est retiré."); });
  };
  const print = (row: SlipRow) => action.run(async () => { await printSlips([await apiFetch<Slip>(`/paie/bulletins/${row.id}`, { silent: true })], row.periode); });
  const sign = (rubric: RubricRow, text: string) => (rubric.type === "GAIN" ? `+ ${text}` : `- ${text}`);

  return (
    <>
      <section className="sheet-part">
        <h2>Primes et retenues de chaque mois</h2>
        {(action.error || rubrics.error) && <p className="form-error" role="alert">{action.error || rubrics.error}</p>}
        <ListRows faces={false} onOpen={canEdit ? setOpen : undefined}
          items={rubrics.data ? mine.map((rubric): ListItem<RubricRow> => { const value = own(rubric); return { key: rubric.id, name: rubric.libelle, detail: value ? "Montant propre à cette personne" : "Pareil pour tous", amount: sign(rubric, rubricValue(rubric, value?.valeur ?? rubric.valeur)), row: rubric }; }) : rubrics.error ? [] : null}
          tail={(rubric) => canEdit && own(rubric) ? <button type="button" className="link-button danger row-link" disabled={action.busy} onClick={() => void remove(rubric)}>Retirer</button> : null}
          empty={<p>Rien ne s&apos;ajoute ni ne s&apos;enlève chaque mois.</p>} />
        {canEdit && <div className="sheet-links"><button type="button" className="secondary-button" onClick={() => setOpen("ajouter")}>Ajouter une prime ou une retenue</button></div>}
      </section>
      <section className="sheet-part">
        <h2>Bulletins de paie</h2>
        <ListRows faces={false} step={12}
          items={staff.bulletins.map((row): ListItem<SlipRow> => ({ key: row.id, name: monthLabel(row.periode.annee, row.periode.mois), amount: formatMoney(row.net), marks: [row.periode.statut === "PAYEE" ? { text: "Versé", tone: "ok" } : row.periode.statut === "VALIDEE" ? { text: "À verser", tone: "wait" } : { text: "En préparation", tone: "off" }], row }))}
          tail={(row) => <button type="button" className="link-button row-link" disabled={action.busy} onClick={() => void print(row)}>Imprimer</button>}
          empty={<p>Aucun bulletin pour l&apos;instant.</p>} />
      </section>
      {open && open !== "nouvelle" && <OwnRubricWindow staff={staff} rubric={open === "ajouter" ? undefined : open} choices={known.filter((rubric) => !own(rubric))} onNew={() => setOpen("nouvelle")} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "nouvelle" && <RubricWindow onClose={() => setOpen(null)} onSaved={() => rubrics.reload()} onCreated={(rubric) => setOpen({ ...rubric, employes: [] })} />}
    </>
  );
}

/** Le montant propre à une personne, pour une prime ou une retenue. */
function OwnRubricWindow({ staff, rubric, choices, onNew, onClose, onSaved }: { staff: Staff; rubric?: RubricRow; choices: RubricRow[]; onNew: () => void; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const [chosenId, setChosenId] = useState(rubric?.id ?? "");
  const chosen = rubric ?? choices.find((item) => item.id === chosenId);
  const current = rubric && staff.rubriques.find((item) => item.rubriqueId === rubric.id);
  const [value, setValue] = useState(current ? String(Number(current.valeur)) : rubric && Number(rubric.valeur) > 0 ? String(Number(rubric.valeur)) : "");
  const action = useAction();
  const percent = chosen?.mode.startsWith("POURCENTAGE");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!chosen) return;
    void action.run(async () => {
      onSaved(await send<Staff>(`/paie/employes/${staff.id}/rubriques`, "PUT", { rubriqueId: chosen.id, valeur: value }, true));
      toast(`${chosen.libelle} : ${rubricValue(chosen, value)}.`);
      onClose();
    });
  };
  return (
    <Modal title={rubric ? `${rubric.libelle} ${de(fullName(staff))}` : `Prime ou retenue ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {!rubric && (
          <label>Laquelle ?
            <select required value={chosenId} onChange={(event) => { if (event.target.value === "nouvelle") return onNew(); setChosenId(event.target.value); const next = choices.find((item) => item.id === event.target.value); setValue(next && Number(next.valeur) > 0 ? String(Number(next.valeur)) : ""); }}>
              <option value="">Choisir</option>
              {(["GAIN", "RETENUE"] as const).map((type) => { const list = choices.filter((item) => item.type === type); return list.length ? <optgroup key={type} label={type === "GAIN" ? "S'ajoute au salaire" : "Enlevé du salaire"}>{list.map((item) => <option key={item.id} value={item.id}>{item.libelle}</option>)}</optgroup> : null; })}
              <option value="nouvelle">Une autre, à créer…</option>
            </select>
          </label>
        )}
        {chosen && (percent
          ? <label>Combien (en % du salaire) ?<input required type="number" min="0" max="100" step="0.01" value={value} onChange={(event) => setValue(event.target.value)} /></label>
          : <label>Combien par mois ?<MoneyInput required autoFocus min={0} value={value} onChange={setValue} /></label>)}
        {chosen && <p className="quiet-note">Ce montant ne vaut que pour cette personne. Il comptera dans chaque paie, dès celle qui est en préparation.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!chosen} onCancel={onClose} />
      </form>
    </Modal>
  );
}
