"use client";

import { FormEvent, ReactNode, useState } from "react";
import { askConfirm, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { FormActions, Modal, PillChoice, messageOf, send, useAction } from "@/components/ui-kit";
import { TuitionException, TuitionLine, TuitionPlan, formatDate, formatMoney, tuitionExceptionLabel } from "@/lib/types";
import { de } from "@/lib/words";

// Les arrangements d'un étudiant : baisser un prix, offrir un mois, changer une date.
// On dit d'abord ce qu'on veut faire ; la fenêtre ne montre ensuite que cela.

type Step = "baisser" | "offrir" | "moins" | "changer" | "ajouter";

type Method = "POST" | "PUT" | "DELETE";

const plural = (count: number) => `${count} mois`;

export function ArrangementWindow({ name, plan, onClose, onChanged }: { name: string; plan: TuitionPlan; onClose: () => void; onChanged: () => void }) {
  const [step, setStep] = useState<Step | null>(null);
  const action = useAction();
  const base = `/frais-scolarite/inscriptions/${plan.inscriptionId}`;
  const months = plan.mensualites;
  const unpaid = [...plan.fraisInscription, ...months].filter((line) => line.reste > 0 && !line.exception);
  const paidMonths = months.filter((line) => line.paye > 0).length;
  const saved = (message: string) => { toast(message); onChanged(); onClose(); };
  const save = (path: string, method: Method, body: object | undefined, message: string) => action.run(async () => { await send(`${base}${path}`, method, body, true); saved(message); });

  const steps: Array<{ key: Step; title: string; detail: string; possible: boolean }> = [
    { key: "baisser", title: "Baisser tous ses mois", detail: "Par exemple 25 % de moins chaque mois", possible: months.length > 0 },
    { key: "offrir", title: "Offrir ou baisser un seul mois", detail: "Ou ses frais d'inscription", possible: unpaid.length > 0 },
    { key: "moins", title: "Faire payer moins de mois", detail: "Par exemple pour une arrivée en cours d'année", possible: months.length > Math.max(1, paidMonths) },
    { key: "changer", title: "Changer la date ou le prix d'un mois", detail: "Pour laisser plus de temps, par exemple", possible: [...months, ...plan.annexes].some((line) => line.reste > 0) },
    { key: "ajouter", title: "Ajouter une somme à payer", detail: "Un mois ou un montant en plus", possible: true },
  ];

  // Ce qui a déjà été accordé, avec le moyen de revenir en arrière.
  const undo = async (question: string, message: string, label: string, path: string, method: Method, body: object | undefined, done: string) => {
    if (!(await askConfirm({ title: question, message, confirmLabel: label }))) return;
    try {
      await send(`${base}${path}`, method, body, true);
      toast(done);
      onChanged();
    } catch (failure) {
      toast(messageOf(failure), "error");
    }
  };
  const granted: Array<{ key: string; text: string; detail?: string; label?: string; run?: () => void }> = [
    ...(plan.reductionIndividuelle !== null ? [{ key: "reduction", text: `${plan.reductionIndividuelle} % de moins sur tous ses mois`, label: "Enlever", run: () => void undo("Enlever cette réduction ?", "Les mois pas encore payés reviennent au prix normal.", "Enlever", "/reduction", "POST", { taux: "" }, "Réduction enlevée.") }] : []),
    ...(plan.personnalise ? [{ key: "main", text: "Ses mois ont été changés à la main", detail: "Si l'école change ses prix, ils ne changeront pas ici.", label: "Revenir au prix normal", run: () => void undo("Revenir au prix normal ?", "Les mois pas encore payés reprennent le prix et les dates de l'école. Ce qui est payé ne change pas.", "Revenir au prix normal", "/reinitialiser", "POST", undefined, "Ses mois ont repris le prix normal.") }] : []),
    ...[...plan.fraisInscription, ...months].filter((line) => line.exception).map((line) => ({
      key: line.id,
      text: `${line.libelle} : ${tuitionExceptionLabel(line.exception!)}`,
      detail: `${line.exception!.motif}. Accordé par ${line.exception!.parNom} le ${formatDate(line.exception!.le)}.`,
      ...(line.paye <= 0 ? { label: "Enlever", run: () => void undo(`Enlever l'arrangement sur « ${line.libelle} » ?`, "Le prix prévu par l'école revient.", "Enlever", `/exceptions/${line.exception!.id}`, "DELETE", undefined, "Arrangement enlevé.") } : {}),
    })),
    ...(plan.bourseRetiree ? [{ key: "bourse", text: "Sa bourse a été retirée", label: "Redonner la bourse", run: () => void undo("Redonner la bourse ?", "Ses mois pas encore payés baissent de nouveau.", "Redonner la bourse", "/retablir-bourse", "POST", undefined, "Bourse redonnée.") }] : []),
  ];

  const form = { busy: action.busy, error: action.error, onCancel: () => { setStep(null); action.setError(""); }, onSave: save };
  return (
    <Modal title={step ? steps.find((item) => item.key === step)!.title : `Arrangement pour ${name}`} onClose={onClose} onBack={step ? form.onCancel : undefined}>
      {!step && (
        <>
          <ul className="menu-lines">
            {steps.filter((item) => item.possible).map((item) => <li key={item.key}><button type="button" onClick={() => setStep(item.key)}><strong>{item.title}</strong><small>{item.detail}</small></button></li>)}
          </ul>
          {granted.length > 0 && (
            <>
              <h4>Déjà accordé</h4>
              <ul className="reason-list">{granted.map((item) => <li key={item.key}><span><strong>{item.text}</strong>{item.detail && <small>{item.detail}</small>}</span>{item.run && <button type="button" className="secondary-button" onClick={item.run}>{item.label}</button>}</li>)}</ul>
            </>
          )}
        </>
      )}
      {step === "baisser" && <LowerAll current={plan.reductionIndividuelle} scholarship={plan.regime} {...form} />}
      {step === "offrir" && <LowerOne lines={unpaid} isMonth={(line) => months.includes(line)} {...form} />}
      {step === "moins" && <FewerMonths months={months} least={Math.max(1, paidMonths)} {...form} />}
      {step === "changer" && <ChangeLine lines={[...months, ...plan.annexes].filter((line) => line.reste > 0)} {...form} />}
      {step === "ajouter" && <AddLine {...form} />}
    </Modal>
  );
}

type Form = { busy: boolean; error: string; onCancel: () => void; onSave: (path: string, method: Method, body: object | undefined, message: string) => unknown };
const amount = (value: string) => Number(value.replace(/\s/g, "").replace(",", "."));

function StepForm({ busy, error, label = "Enregistrer", disabled, onCancel, onSubmit, children }: Pick<Form, "busy" | "error" | "onCancel"> & { label?: string; disabled?: boolean; onSubmit: () => void; children: ReactNode }) {
  return (
    <form className="entity-form" onSubmit={(event: FormEvent) => { event.preventDefault(); onSubmit(); }}>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
      <FormActions busy={busy} disabled={disabled} label={label} onCancel={onCancel} />
    </form>
  );
}

function LowerAll({ current, scholarship, busy, error, onCancel, onSave }: Form & { current: number | null; scholarship: string }) {
  const [choice, setChoice] = useState(current === null ? "" : ["10", "25", "50"].includes(String(current)) ? String(current) : "autre");
  const [other, setOther] = useState(current === null ? "" : String(current));
  const rate = choice === "autre" ? other : choice;
  return (
    <StepForm busy={busy} error={error} label="Baisser ses mois" disabled={!rate} onCancel={onCancel} onSubmit={() => onSave("/reduction", "POST", { taux: rate }, `C'est fait : ${rate} % de moins chaque mois.`)}>
      <PillChoice label="De combien ?" value={choice} onChange={setChoice} choices={[{ value: "10", label: "10 %" }, { value: "25", label: "25 %" }, { value: "50", label: "50 %" }, { value: "autre", label: "Autre" }]} />
      {choice === "autre" && <label>Réduction en %<input required autoFocus type="number" min={1} max={100} step="0.01" value={other} onChange={(event) => setOther(event.target.value)} /></label>}
      <p className="quiet-note">Pour les mois pas encore payés seulement.{/bours/i.test(scholarship) ? " Cette réduction remplace celle de sa bourse." : ""}</p>
    </StepForm>
  );
}

function LineSelect({ label, lines, value, onChange }: { label: string; lines: TuitionLine[]; value: string; onChange: (id: string) => void }) {
  return <label>{label}<select required value={value} onChange={(event) => onChange(event.target.value)}>{lines.map((line) => <option key={line.id} value={line.id}>{line.libelle} : {formatMoney(line.montant)}</option>)}</select></label>;
}

function LowerOne({ lines, isMonth, busy, error, onCancel, onSave }: Form & { lines: TuitionLine[]; isMonth: (line: TuitionLine) => boolean }) {
  // Un mois déjà commencé à payer ne peut plus être offert : on propose le suivant.
  const [id, setId] = useState((lines.find((line) => line.paye <= 0) ?? lines[0]).id);
  const [mode, setMode] = useState<TuitionException["mode"]>("EXONERATION");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const line = lines.find((item) => item.id === id) ?? lines[0];
  const number = amount(value);
  const after = mode === "EXONERATION" ? 0 : !value || !Number.isFinite(number) ? null : mode === "POURCENTAGE" ? Math.round(line.montant * (1 - number / 100)) : number;
  const tooLow = after !== null && after < line.paye;
  const submit = () => {
    onSave("/exceptions", "POST", { ...(isMonth(line) ? { mois: line.libelle } : { elementDossierId: line.id }), mode, valeur: mode === "EXONERATION" ? null : value, motif: reason.trim() }, `C'est accordé : ${after ? `${formatMoney(after)} à payer` : "rien à payer"} pour ${line.libelle}.`);
  };
  return (
    <StepForm busy={busy} error={error} label="Accorder" disabled={tooLow} onCancel={onCancel} onSubmit={submit}>
      <LineSelect label="Lequel ?" lines={lines} value={line.id} onChange={setId} />
      <PillChoice label="Quel arrangement ?" value={mode} onChange={(next) => { setMode(next); setValue(""); }} choices={[{ value: "EXONERATION", label: "Gratuit" }, { value: "POURCENTAGE", label: "Une réduction en %" }, { value: "MONTANT", label: "Un autre prix" }]} />
      {mode === "POURCENTAGE" && <label>Réduction en %<input required autoFocus type="number" min={1} max={100} step="0.01" value={value} onChange={(event) => setValue(event.target.value)} /></label>}
      {mode === "MONTANT" && <label>Prix à payer (F)<MoneyInput required autoFocus max={line.montant} value={value} onChange={setValue} /></label>}
      <label>Pourquoi ?<input required maxLength={300} value={reason} placeholder="Reste écrit à côté du prix" onChange={(event) => setReason(event.target.value)} /></label>
      {tooLow ? <p className="notice warn">{formatMoney(line.paye)} sont déjà payés pour {line.libelle} : le prix ne peut pas être plus bas.</p>
        : after !== null && <p className="quiet-note"><strong>{after > 0 ? formatMoney(after) : "Rien"}</strong> à payer pour {line.libelle}, au lieu de {formatMoney(line.montant)}.</p>}
    </StepForm>
  );
}

function FewerMonths({ months, least, busy, error, onCancel, onSave }: Form & { months: TuitionLine[]; least: number }) {
  const choices = Array.from({ length: months.length - least }, (_, index) => months.length - 1 - index);
  const [count, setCount] = useState(String(choices[0]));
  return (
    <StepForm busy={busy} error={error} onCancel={onCancel} onSubmit={() => onSave("/nombre-mois", "POST", { nombre: Number(count) }, `C'est fait : ${plural(Number(count))} à payer.`)}>
      <label>Combien de mois à payer ?<select value={count} onChange={(event) => setCount(event.target.value)}>{choices.map((value) => <option key={value} value={value}>{plural(value)} ({value > 1 ? `${de(months[0].libelle)} à ${months[value - 1].libelle}` : months[0].libelle})</option>)}</select></label>
      <p className="quiet-note">Aujourd&apos;hui : {plural(months.length)}. Les derniers mois sont enlevés.</p>
    </StepForm>
  );
}

function ChangeLine({ lines, busy, error, onCancel, onSave }: Form & { lines: TuitionLine[] }) {
  const [line, setLine] = useState(lines[0]);
  const [price, setPrice] = useState(String(lines[0].montant));
  const [day, setDay] = useState(lines[0].dateLimite?.slice(0, 10) ?? "");
  const choose = (id: string) => { const next = lines.find((item) => item.id === id) ?? lines[0]; setLine(next); setPrice(String(next.montant)); setDay(next.dateLimite?.slice(0, 10) ?? ""); };
  const remove = async () => {
    if (await askConfirm({ title: `Enlever « ${line.libelle} » ?`, message: "Cette somme ne sera plus à payer.", confirmLabel: "Enlever", danger: true })) onSave(`/lignes/${line.id}`, "DELETE", undefined, `${line.libelle} n'est plus à payer.`);
  };
  return (
    <StepForm busy={busy} error={error} onCancel={onCancel} onSubmit={() => onSave(`/lignes/${line.id}`, "PUT", { libelle: line.libelle, montant: price, dateLimite: day }, `${line.libelle} est changé.`)}>
      <LineSelect label="Lequel ?" lines={lines} value={line.id} onChange={choose} />
      <div className="form-grid">
        <label>Prix (F)<MoneyInput required min={line.paye} value={price} onChange={setPrice} /></label>
        <label>À payer avant le<input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
      </div>
      {line.paye <= 0 && <button type="button" className="link-button danger" disabled={busy} onClick={() => void remove()}>Enlever cette somme</button>}
    </StepForm>
  );
}

function AddLine({ busy, error, onCancel, onSave }: Form) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [day, setDay] = useState("");
  return (
    <StepForm busy={busy} error={error} label="Ajouter" onCancel={onCancel} onSubmit={() => onSave("/lignes", "POST", { libelle: name.trim(), montant: price, dateLimite: day }, "C'est ajouté à ce qu'il faut payer.")}>
      <label>Pour quoi ?<input required autoFocus maxLength={120} value={name} placeholder="Par exemple : Juillet" onChange={(event) => setName(event.target.value)} /></label>
      <div className="form-grid">
        <label>Combien (F) ?<MoneyInput required min={1} value={price} onChange={setPrice} /></label>
        <label>À payer avant le (facultatif)<input type="date" value={day} onChange={(event) => setDay(event.target.value)} /></label>
      </div>
    </StepForm>
  );
}
