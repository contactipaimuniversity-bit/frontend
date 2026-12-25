"use client";

import { FormEvent, ReactNode, useState } from "react";
import { PencilLine, Plus, Power, Trash2 } from "lucide-react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { ActionMenu, Facts, FormActions, LoadingBlock, Modal, messageOf, send, useAction, useLoad } from "@/components/ui-kit";
import { ACCOUNT_GROUPS, Account, Entry, Ledger, ORIGINS, PLACES, entryName, owes, placeOf, plainBalance, rangeQuery } from "@/lib/accounting";
import { tablePdf } from "@/lib/pdf-docs";
import { Period, dayText, localDay } from "@/lib/periods";
import { recordPlace } from "@/lib/records";
import { navigateTo } from "@/lib/routes";
import { User, formatDate, formatMoney } from "@/lib/types";

// Les fenêtres de la comptabilité : lire une écriture, en ajouter une, voir ce
// qui s'est passé sur un compte.

// ---------- Lire une écriture ----------

export function EntryWindow({ user, entry, canEdit, onClose, onChanged }: { user: User | null; entry: Entry; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const action = useAction();
  const draft = entry.statut === "BROUILLON";
  const origin = ORIGINS[entry.sourceType];
  const place = recordPlace(user, entry.origine);
  const byHand = entry.sourceType === "MANUELLE";
  const act = (path: string, method: "POST" | "DELETE", done: string, body?: unknown) => void action.run(async () => {
    await send(`/comptabilite/ecritures/${entry.id}${path}`, method, body, true);
    toast(done);
    onChanged();
  });
  const cancel = async () => {
    const motif = await askReason({ title: "Annuler cette écriture ?", message: "Le système écrira l'inverse : les deux restent visibles et s'annulent.", confirmLabel: "Annuler l'écriture", danger: true, reason: { label: "Pourquoi ?", minLength: 5 } });
    if (motif) act("/extourner", "POST", "L'écriture est annulée.", { motif });
  };
  const remove = async () => {
    if (await askConfirm({ title: "Supprimer cette écriture ?", message: "Elle n'est pas encore validée : elle disparaîtra.", confirmLabel: "Supprimer", danger: true })) act("", "DELETE", "L'écriture est supprimée.");
  };
  return (
    <Modal wide title={entryName(entry.libelle)} onClose={onClose}>
      {draft && <p className="notice"><span>Cette écriture ne compte pas encore. Une fois validée, elle ne pourra plus être modifiée, seulement annulée.</span></p>}
      {entry.extourneParId && <p className="notice"><span>Cette écriture est annulée : une autre dit l&apos;inverse.</span></p>}
      <Facts items={[["Date", dayText(localDay(entry.date))], ["Où", PLACES[entry.journal] ?? entry.journal], ["Numéro", entry.numero], ["Pièce", entry.reference], ["Écrite par", byHand ? entry.creeParNom : "Le système"]]} />
      <div className="table-wrap">
        <table className="plain-table money-table">
          <thead><tr><th>Compte</th><th>Débit</th><th>Crédit</th></tr></thead>
          <tbody>{entry.lignes.map((line) => <tr key={line.id}><td><strong>{line.compte.libelle}</strong><small>{line.compte.numero}</small></td><td>{Number(line.debit) > 0 ? formatMoney(line.debit) : ""}</td><td>{Number(line.credit) > 0 ? formatMoney(line.credit) : ""}</td></tr>)}</tbody>
        </table>
      </div>
      {origin && <p className="quiet-note">Elle s&apos;est écrite toute seule avec {origin.from}.{origin.fix && !entry.extourneParId ? ` Si elle est fausse, ${origin.fix} : elle s'annulera toute seule.` : ""}</p>}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        {canEdit && draft && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void remove()}>Supprimer</button>}
        {canEdit && !draft && byHand && !entry.extourneParId && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void cancel()}>Annuler cette écriture</button>}
        <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
        {place && <button type="button" className="primary-button compact" onClick={() => navigateTo(place.path)}>{place.label}</button>}
        {canEdit && draft && <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => act("/valider", "POST", "L'écriture est validée.")}>Valider</button>}
      </div>
    </Modal>
  );
}

// ---------- Ajouter une écriture ----------

function AccountSelect({ accounts, value, onChange, label }: { accounts: Account[]; value: string; onChange: (value: string) => void; label?: string }) {
  return (
    <select required aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">Choisir un compte</option>
      {ACCOUNT_GROUPS.map(({ classe, nom }) => {
        const items = accounts.filter((account) => account.classe === classe);
        return items.length > 0 && <optgroup key={classe} label={nom}>{items.map((account) => <option key={account.id} value={account.numero}>{account.libelle} ({account.numero})</option>)}</optgroup>;
      })}
    </select>
  );
}

type Row = { compte: string; debit: string; credit: string };
const EMPTY: Row = { compte: "", debit: "", credit: "" };

/** Deux questions suffisent presque toujours : d'où vient l'argent, et où il va. */
export function EntryForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const list = useLoad<Account[]>("/comptabilite/comptes");
  const accounts = (list.data ?? []).filter((account) => account.actif);
  const [libelle, setLibelle] = useState("");
  const [date, setDate] = useState(localDay());
  const [reference, setReference] = useState("");
  const [montant, setMontant] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const action = useAction();
  const sum = (key: "debit" | "credit") => (rows ?? []).reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const gap = Math.round((sum("debit") - sum("credit")) * 100) / 100;
  const same = !rows && Boolean(from) && from === to;
  const ready = rows ? sum("debit") > 0 && gap === 0 : Boolean(from && to && Number(montant) > 0) && !same;
  const change = (index: number, patch: Partial<Row>) => setRows((current) => current?.map((row, position) => (position === index ? { ...row, ...patch } : row)) ?? null);
  const save = (validate: boolean) => void action.run(async () => {
    const lignes = rows ? rows.filter((row) => row.compte) : [{ compte: to, debit: montant, credit: "" }, { compte: from, debit: "", credit: montant }];
    const entry = await send<Entry>("/comptabilite/ecritures", "POST", { journal: placeOf(lignes.map((row) => row.compte)), date, libelle, reference, lignes }, true);
    if (validate) await send(`/comptabilite/ecritures/${entry.id}/valider`, "POST", undefined, true);
    toast(validate ? "L'écriture est enregistrée." : "L'écriture attend d'être validée.");
    onSaved();
  });
  const submit = (event: FormEvent) => { event.preventDefault(); save(true); };
  return (
    <Modal wide title="Ajouter une écriture" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">Les paiements, les dépenses et les salaires s&apos;écrivent déjà tout seuls. Ajoutez seulement le reste : un don, un dépôt à la banque, un emprunt…</p>
        <label>Que s&apos;est-il passé ?<input required minLength={3} maxLength={200} placeholder="Dépôt de la caisse à la banque" value={libelle} onChange={(event) => setLibelle(event.target.value)} /></label>
        <div className="form-grid">
          <label>Quand ?<input required type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
          <label>Numéro de la pièce (si elle existe)<input value={reference} onChange={(event) => setReference(event.target.value)} /></label>
        </div>
        {!rows ? (
          <>
            <div className="form-grid">
              <label>D&apos;où vient l&apos;argent ?<AccountSelect accounts={accounts} value={from} onChange={setFrom} /></label>
              <label>Où va l&apos;argent ?<AccountSelect accounts={accounts} value={to} onChange={setTo} /></label>
            </div>
            {same && <p className="form-error" role="alert">Choisissez deux comptes différents.</p>}
            <label>Combien ?<MoneyInput required min={1} value={montant} onChange={setMontant} /></label>
            <p className="quiet-note"><button type="button" className="link-button" onClick={() => setRows([{ compte: to, debit: montant, credit: "" }, { compte: from, debit: "", credit: montant }])}>Écrire plusieurs comptes, avec débit et crédit</button></p>
          </>
        ) : (
          <div className="entry-rows">
            <div className="entry-head" aria-hidden="true"><span>Compte</span><span>Débit</span><span>Crédit</span></div>
            {rows.map((row, index) => (
              <div className="entry-row" key={index}>
                <AccountSelect accounts={accounts} label={`Compte, ligne ${index + 1}`} value={row.compte} onChange={(compte) => change(index, { compte })} />
                <MoneyInput aria-label={`Débit, ligne ${index + 1}`} placeholder="Débit" value={row.debit} disabled={Boolean(row.credit)} onChange={(debit) => change(index, { debit })} />
                <MoneyInput aria-label={`Crédit, ligne ${index + 1}`} placeholder="Crédit" value={row.credit} disabled={Boolean(row.debit)} onChange={(credit) => change(index, { credit })} />
                <button type="button" className="icon-button" disabled={rows.length <= 2} aria-label={`Retirer la ligne ${index + 1}`} onClick={() => setRows(rows.filter((_, position) => position !== index))}><Trash2 size={18} aria-hidden="true" /></button>
              </div>
            ))}
            <p className="entry-foot">
              <button type="button" className="link-button" onClick={() => setRows([...rows, EMPTY])}><Plus size={16} aria-hidden="true" /> Ajouter une ligne</button>
              <span className={gap ? "tone-bad" : undefined}>{gap ? `Il manque ${formatMoney(Math.abs(gap))} au ${gap > 0 ? "crédit" : "débit"}` : sum("debit") > 0 ? `Débit et crédit sont égaux : ${formatMoney(sum("debit"))}` : "Le débit et le crédit doivent être égaux"}</span>
            </p>
          </div>
        )}
        {(action.error || list.error) && <p className="form-error" role="alert">{action.error || list.error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Annuler</button>
          <button type="button" className="secondary-button" disabled={action.busy || !ready || libelle.trim().length < 3} onClick={() => save(false)}>Garder sans valider</button>
          <button className="primary-button compact" disabled={action.busy || !ready}>{action.busy ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Un compte ----------

const STEP = 60;

export function AccountWindow({ account, period, canEdit, onClose, onChanged }: { account: Account; period: Period; canEdit: boolean; onClose: () => void; onChanged: () => void }) {
  const ledger = useLoad<Ledger>(`/comptabilite/grand-livre?compte=${account.numero}&${rangeQuery(period)}`);
  const [shown, setShown] = useState(STEP);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(account.libelle);
  const action = useAction();
  const data = ledger.data;
  const left = (solde: number) => [formatMoney(plainBalance(account.classe, solde)), owes(account.classe, solde)].filter(Boolean).join(" ");
  const cash = account.classe === 5;
  const [debit, credit] = cash ? ["Entré", "Sorti"] : ["Débit", "Crédit"];
  const change = (body: { libelle?: string; actif?: boolean }, done: string) => void action.run(async () => {
    await send(`/comptabilite/comptes/${account.id}`, "PATCH", body, true);
    toast(done);
    setRenaming(false);
    onChanged();
  });
  const keepName = () => { setName(account.libelle); setRenaming(false); action.setError(""); };
  const print = () => data && void tablePdf({
    title: `GRAND LIVRE · COMPTE ${account.numero}`,
    subtitle: `${account.libelle} · ${period.label}`,
    fileName: `compte-${account.numero}-${period.debut}.pdf`,
    columns: [{ label: "Date", width: 24 }, { label: "Écriture", width: 34 }, { label: "Libellé", width: 104 }, { label: debit, width: 35, align: "right" }, { label: credit, width: 35, align: "right" }, { label: "Solde", width: 35, align: "right" }],
    rows: [
      ["", "", "SOLDE AU DÉBUT", "", "", left(data.report)],
      ...data.lignes.map((line) => [formatDate(line.date), line.numero, entryName(line.libelle), line.debit ? formatMoney(line.debit) : "", line.credit ? formatMoney(line.credit) : "", left(line.solde)]),
      ["", "", "SOLDE À LA FIN", "", "", left(data.solde)],
    ],
  }).catch((failure) => toast(messageOf(failure, "Le document n'a pas pu être préparé."), "error"));
  const facts: Array<[string, ReactNode]> = [["Numéro", account.numero], ["Au début", data ? left(data.report) : "…"], ["À la fin", data ? left(data.solde) : "…"]];
  return (
    <Modal wide title={account.libelle} onClose={onClose} onBack={renaming ? keepName : undefined}>
      {renaming ? (
        <form className="entity-form" onSubmit={(event) => { event.preventDefault(); change({ libelle: name.trim() }, "Le nom du compte est changé."); }}>
          <label>Nom du compte<input required minLength={2} maxLength={160} autoFocus value={name} onChange={(event) => setName(event.target.value)} /></label>
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={name.trim() === account.libelle} onCancel={keepName} />
        </form>
      ) : (
        <>
          {!account.actif && <p className="notice"><span>Ce compte n&apos;est plus proposé dans les nouvelles écritures.</span></p>}
          <Facts items={facts} />
          {ledger.error && <p className="notice warn">{ledger.error}</p>}
          {!data && !ledger.error && <LoadingBlock lines={5} />}
          {data && (data.lignes.length ? (
            <div className="table-wrap">
              <table className="plain-table money-table moves">
                <thead><tr><th>Date</th><th>Quoi</th><th>{debit}</th><th>{credit}</th><th>Solde</th></tr></thead>
                <tbody>{data.lignes.slice(0, shown).map((line) => <tr key={line.id}><td>{dayText(localDay(line.date), { day: "numeric", month: "short" })}</td><td><strong>{entryName(line.libelle)}</strong></td><td>{line.debit ? formatMoney(line.debit) : ""}</td><td>{line.credit ? formatMoney(line.credit) : ""}</td><td>{left(line.solde)}</td></tr>)}</tbody>
              </table>
            </div>
          ) : <p className="quiet-note">Rien ne s&apos;est passé sur ce compte pendant cette période.</p>)}
          {data && data.lignes.length > shown && <button type="button" className="list-more" onClick={() => setShown(shown + STEP * 4)}>Voir les {data.lignes.length - shown} autres</button>}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions">
            {canEdit && <ActionMenu label="Autres actions" actions={[
              { label: "Changer le nom", icon: PencilLine, onClick: () => setRenaming(true) },
              { label: account.actif ? "Ne plus utiliser ce compte" : "Utiliser à nouveau ce compte", hint: account.actif ? "Il disparaît des choix, son passé reste" : undefined, icon: Power, onClick: () => change({ actif: !account.actif }, account.actif ? "Ce compte n'est plus proposé." : "Ce compte est à nouveau proposé.") },
            ]} />}
            <button type="button" className="secondary-button" disabled={!data} onClick={print}>Imprimer</button>
            <button type="button" className="primary-button compact" onClick={onClose}>Fermer</button>
          </div>
        </>
      )}
    </Modal>
  );
}

/** Un nouveau compte : son nom, sa famille, et un numéro proposé. */
export function NewAccountWindow({ known, onClose, onSaved }: { known: Account[]; onClose: () => void; onSaved: () => void }) {
  const [libelle, setLibelle] = useState("");
  const [numero, setNumero] = useState("");
  const action = useAction();
  const taken = known.find((account) => account.numero === numero);
  // Le compte le plus proche dit dans quelle famille le nouveau se rangera.
  const parent = numero.length > 1 ? [...known].filter((account) => account.numero !== numero && numero.startsWith(account.numero)).sort((a, b) => b.numero.length - a.numero.length)[0] : undefined;
  const family = /^[1-8]/.test(numero) ? ACCOUNT_GROUPS.find((group) => group.classe === Number(numero[0]))?.nom : undefined;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => { await send("/comptabilite/comptes", "POST", { numero, libelle: libelle.trim() }, true); toast("Le compte est ajouté."); onSaved(); });
  };
  return (
    <Modal title="Ajouter un compte" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Son nom<input required minLength={2} maxLength={160} autoFocus value={libelle} onChange={(event) => setLibelle(event.target.value)} /></label>
        <label>Son numéro<input required inputMode="numeric" pattern="[1-8][0-9]{1,9}" title="De 2 à 10 chiffres, le premier entre 1 et 8" placeholder="6058" value={numero} onChange={(event) => setNumero(event.target.value.replace(/\D/g, ""))} /></label>
        {taken ? <p className="form-error" role="alert">Ce numéro est déjà celui du compte « {taken.libelle} ».</p>
          : (parent || family) && <p className="quiet-note">Il se rangera dans « {family} »{parent ? `, sous « ${parent.libelle} »` : ""}.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={Boolean(taken)} label="Ajouter" onCancel={onClose} />
      </form>
    </Modal>
  );
}
