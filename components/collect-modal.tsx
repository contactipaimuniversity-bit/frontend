"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { MoneyInput } from "@/components/money-input";
import { PaymentReceipt, receiptOf } from "@/components/receipt";
import { MissingPrice } from "@/components/tuition-page";
import { LoadingBlock, Modal, SearchBox, messageOf, personName, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { ApiError, apiFetch } from "@/lib/api";
import { isOffline } from "@/lib/connectivity";
import { Due, duesOfApplication, duesOfPlan, duesWithoutPlan } from "@/lib/dues";
import { searchIn } from "@/lib/search-match";
import { PersonSheet, SheetEnrollment, StudentsList, left, remarksOf, sheetPath, studentsPath } from "@/lib/students";
import { COLLECT_EVENT } from "@/lib/tasks";
import { ApplicationFinance, ApplicationPage, PAYMENT_MODE_LABELS, PaymentTransaction, TuitionPlan, User, formatMoney, fullName } from "@/lib/types";

// Recevoir de l'argent, d'où que l'on soit : qui paie, pour quoi, combien, et
// le reçu s'affiche aussitôt. Le système connaît déjà tout ce qui est dû.

/** Écoute la demande « Encaisser » de n'importe quel écran et ouvre la fenêtre par-dessus. */
export function CollectHost({ user, onSaved }: { user: User | null; onSaved: () => void }) {
  const [request, setRequest] = useState<{ personId?: string } | null>(null);
  useEffect(() => {
    const open = (event: Event) => setRequest((event as CustomEvent<{ personId?: string }>).detail ?? {});
    window.addEventListener(COLLECT_EVENT, open);
    return () => window.removeEventListener(COLLECT_EVENT, open);
  }, []);
  if (!request) return null;
  return <CollectModal user={user} personId={request.personId} onClose={() => setRequest(null)} onSaved={onSaved} />;
}

export function CollectModal({ user, personId, dueKey, onClose, onSaved }: { user: User | null; personId?: string; dueKey?: string; onClose: () => void; onSaved: () => void }) {
  const [picked, setPicked] = useState<string | null>(personId ?? null);
  const [receipt, setReceipt] = useState<PaymentTransaction | null>(null);
  if (receipt) return <PaymentReceipt saved payment={receipt} onClose={onClose} />;
  return (
    <Modal title="Encaisser un paiement" onClose={onClose} onBack={picked && !personId ? () => setPicked(null) : undefined}>
      {picked
        ? <CollectForm key={picked} user={user} personId={picked} dueKey={dueKey} onChangePerson={personId ? undefined : () => setPicked(null)} onClose={onClose} onPriced={onSaved} onCollected={(payment) => { setReceipt(payment); onSaved(); }} />
        : <PayerSearch onPick={setPicked} />}
    </Modal>
  );
}

type Payer = { key: string; personId: string; name: string; detail: string; words: Array<string | null | undefined>; owes?: string };

// Qui paie : un étudiant de l'année, ou un candidat qui dépose sa demande de bourse.
function PayerSearch({ onPick }: { onPick: (personId: string) => void }) {
  const students = useLoad<StudentsList>(studentsPath());
  const [query, setQuery] = useState("");
  const [candidates, setCandidates] = useState<{ query: string; list: Payer[] }>({ query: "", list: [] });
  const typed = query.trim();
  useEffect(() => {
    if (typed.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void apiFetch<ApplicationPage>(`/demandes-bourse?page=1&limit=8&q=${encodeURIComponent(typed)}`)
        .then((page) => {
          if (active) setCandidates({ query: typed, list: page.data.flatMap((item) => (item.personne ? [{ key: item.id, personId: item.personne.id, name: personName(item.personne), detail: "Candidat à une bourse", words: [item.personne.telephone, item.personne.matricule] }] : [])) });
        })
        .catch(() => { if (active) setCandidates({ query: typed, list: [] }); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [typed]);
  const rows = (students.data?.etudiants ?? []).filter((row) => !left(row));
  const known = new Set(rows.map((row) => row.personneId));
  // Étudiants et candidats ensemble : le plus ressemblant d'abord, d'où qu'il vienne.
  // On attend d'avoir les deux : sinon un autre nom s'afficherait le temps d'un instant.
  const ready = Boolean(students.data || students.error) && candidates.query === typed;
  const people: Payer[] = typed.length < 2 || !(students.data || students.error) ? [] : [
    ...rows.map((row) => ({ key: row.inscriptionId, personId: row.personneId, name: personName(row), detail: [row.classe?.nom ?? `${row.niveau} · ${row.filiere}`, row.matricule].filter(Boolean).join(" · "), words: [row.telephone, row.tuteurTelephone], owes: row.argent && row.argent.aujourdhui > 0 ? remarksOf(row)[0].text : "" })),
    ...(candidates.query === typed ? candidates.list.filter((item, index, all) => !known.has(item.personId) && all.findIndex((other) => other.personId === item.personId) === index) : []),
  ];
  const { rows: found, near } = searchIn(people, typed, (person) => [person.name, person.detail, ...person.words]);
  return (
    <div className="pick">
      <SearchBox autoFocus value={query} onChange={setQuery} placeholder="Nom, matricule ou téléphone" near={ready && near} busy={typed.length > 1 && !ready} />
      {students.error && !students.data && <p className="form-error">{students.error}</p>}
      {typed.length < 2 ? <p className="quiet-note">Tapez le nom de l&apos;étudiant ou du candidat qui paie.</p> : (
        <ul className="pick-results">
          {found.slice(0, 8).map((person) => (
            <li key={person.key}>
              <button type="button" onClick={() => onPick(person.personId)}>
                <span><strong>{person.name}</strong><small>{person.detail}</small></span>
                {person.owes && <em className="tone-bad">{person.owes}</em>}
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </li>
          ))}
          {!found.length && <li className="pick-empty">{ready ? `Personne ne ressemble à « ${typed} ». Essayez une partie du nom.` : "Recherche…"}</li>}
        </ul>
      )}
    </div>
  );
}

function CollectForm({ user, personId, dueKey, onChangePerson, onClose, onPriced, onCollected }: { user: User | null; personId: string; dueKey?: string; onChangePerson?: () => void; onClose: () => void; onPriced: () => void; onCollected: (payment: PaymentTransaction) => void }) {
  const sheet = useLoad<PersonSheet>(sheetPath(personId));
  const [dues, setDues] = useState<Due[] | null>(null);
  const [unpriced, setUnpriced] = useState<SheetEnrollment | null>(null);
  const [pricing, setPricing] = useState(false);
  const [error, setError] = useState("");
  const person = sheet.data?.personne;
  // Tous les dossiers de la personne : ses inscriptions, puis ses demandes de bourse.
  useEffect(() => {
    const data = sheet.data;
    if (!data) return;
    let active = true;
    const running = data.inscriptions.filter((item) => !left(item));
    void Promise.all([
      Promise.all(running.map(readDues)),
      Promise.all(data.demandes.filter((item) => item.statut !== "REFUSEE" || (item.frais ?? 0) > 0).map(async (item) => duesOfApplication(item, await apiFetch<ApplicationFinance>(`/demandes-bourse/${item.id}/finance`)))),
    ])
      .then(([plans, applications]) => {
        if (!active) return;
        const all = [...plans.flatMap((item) => item.dues), ...applications.flat()];
        setUnpriced(running.find((_, index) => !plans[index].priced) ?? null);
        // Ce qui est en retard passe devant ; les frais d'inscription restent en tête.
        setDues(all.sort((a, b) => Number(b.typePaiement === "FRAIS_INSCRIPTION") - Number(a.typePaiement === "FRAIS_INSCRIPTION") || Number(b.retard) - Number(a.retard)));
      })
      .catch((failure) => { if (active) setError(messageOf(failure, "Ce que doit cette personne n'a pas pu être lu.")); });
    return () => { active = false; };
  }, [sheet.data]);
  if (error || (sheet.error && !person)) return <p className="form-error">{error || sheet.error}</p>;
  if (!person || !dues) return <LoadingBlock lines={5} />;
  const file = sheet.data?.inscriptions.find((item) => !left(item));
  const canPrice = hasAccess(user, "tuition-settings", "edit");
  const missing = unpriced && `son prix n'est pas encore écrit pour ${unpriced.filiere}, ${unpriced.niveau}.${canPrice ? "" : " La direction doit l'écrire."}`;
  return (
    <>
      <div className="pick-chosen">
        <span><strong>{fullName(person)}</strong><small>{file ? [file.classe?.nom ?? `${file.niveau} · ${file.filiere}`, person.matricule].filter(Boolean).join(" · ") : "Candidat à une bourse"}</small></span>
        {onChangePerson && <button type="button" className="link-button" onClick={onChangePerson}>Changer</button>}
      </div>
      {dues.length
        ? <AmountForm dues={dues} dueKey={dueKey} person={person} onClose={onClose} onCollected={onCollected} note={missing && <div className="notice warn"><span>La scolarité n&apos;est pas dans cette liste : {missing}</span>{canPrice && <button type="button" className="secondary-button" onClick={() => setPricing(true)}>Écrire le prix</button>}</div>} />
        : (
          <>
            <p className="all-paid" role="status">{person.prenom} ne doit rien{unpriced ? " pour l'instant" : " : tout est payé"}.</p>
            {missing && <p className="quiet-note">La scolarité n&apos;est pas encore comptée : {missing}</p>}
            <div className="form-actions">
              <button type="button" className="secondary-button" onClick={onClose}>Fermer</button>
              {unpriced && canPrice && <button type="button" className="primary-button compact" onClick={() => setPricing(true)}>Écrire le prix</button>}
            </div>
          </>
        )}
      {pricing && unpriced && <MissingPrice enrollment={unpriced} onClose={() => setPricing(false)} onSaved={() => { sheet.reload(); onPriced(); }} />}
    </>
  );
}

/** Ce que doit une inscription. Sans connexion, on s'appuie sur les listes gardées dans l'appareil. */
async function readDues(file: SheetEnrollment) {
  if (!isOffline())
    try {
      const plan = await apiFetch<TuitionPlan>(`/frais-scolarite/inscriptions/${file.inscriptionId}`, { skipCache: true });
      return { dues: duesOfPlan(plan, file.filiere), priced: plan.mensualites.length > 0 };
    } catch (failure) {
      if (failure instanceof ApiError) throw failure;
    }
  const finance = await apiFetch<ApplicationFinance>(`/inscriptions/${file.inscriptionId}/finance`).catch(() => null);
  return { dues: duesWithoutPlan(file, finance), priced: true };
}

// Le bouton dit aussi comment c'est payé : une erreur se voit avant d'encaisser,
// même quand le choix est plus bas que l'écran.
const PAID_BY: Record<string, string> = { ESPECES: "en espèces", MOBILE_MONEY: "par mobile money", VIREMENT: "par virement", CHEQUE: "par chèque" };
const amountOf = (value: string) => Number(value.replace(/\s/g, "").replace(",", "."));

function AmountForm({ dues, dueKey, person, note, onClose, onCollected }: { dues: Due[]; dueKey?: string; person: PersonSheet["personne"]; note?: ReactNode; onClose: () => void; onCollected: (payment: PaymentTransaction) => void }) {
  const [key, setKey] = useState(dues.find((due) => due.key === dueKey)?.key ?? dues[0].key);
  const due = dues.find((item) => item.key === key) ?? dues[0];
  const [amount, setAmount] = useState(String(due.montants[0].montant));
  const [mode, setMode] = useState("ESPECES");
  const action = useAction();
  const value = amountOf(amount);
  const tooMuch = value > due.reste;
  const valid = Number.isFinite(value) && value > 0 && !tooMuch;
  const choose = (next: Due) => { setKey(next.key); setAmount(String(next.montants[0].montant)); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    void action.run(async () => {
      const saved = await send<{ id: string; numeroRecu?: string | null; datePaiement?: string; saisiParNom?: string | null; _offline?: boolean }>("/paiements", "POST", { ...due.cible, montant: String(value), modePaiement: mode, typePaiement: due.typePaiement }, true);
      onCollected(receiptOf(saved, { person, dossierId: due.dossierId, dossierType: due.dossierType, dossier: due.dossier, obligation: due.obligation, montant: value, typePaiement: due.typePaiement, modePaiement: mode }));
    });
  };
  return (
    <form className="collect" onSubmit={submit}>
      <fieldset>
        <legend>Pour payer quoi ?</legend>
        <div className="choice-lines" role="radiogroup" aria-label="Pour payer quoi ?">
          {dues.map((item) => (
            <button key={item.key} type="button" role="radio" aria-checked={item.key === due.key} onClick={() => choose(item)}>
              <i aria-hidden="true" />
              <span><strong>{item.label}</strong>{item.detail && <small className={item.retard ? "tone-bad" : undefined}>{item.detail}</small>}</span>
              <em>Reste {formatMoney(item.reste)}</em>
            </button>
          ))}
        </div>
        {note}
      </fieldset>
      <fieldset>
        <legend>Combien ?</legend>
        <label className="money-field"><MoneyInput required aria-label="Montant reçu" aria-invalid={tooMuch} value={amount} onChange={setAmount} onFocus={(event) => event.target.select()} /><span aria-hidden="true">F</span></label>
        {due.montants.length > 1 && (
          <div className="quick-amounts">
            {due.montants.map((item) => <button key={item.label} type="button" aria-pressed={value === item.montant} onClick={() => setAmount(String(item.montant))}><strong>{item.label}</strong><span>{formatMoney(item.montant)}</span></button>)}
          </div>
        )}
        {tooMuch && <p className="form-error" role="alert">C&apos;est trop : il reste seulement {formatMoney(due.reste)} à payer pour cela.</p>}
        {valid && <p className="quiet-note">{value < due.reste ? `Après ce paiement, il restera ${formatMoney(due.reste - value)} à payer pour cela.` : "Après ce paiement, il ne restera plus rien à payer pour cela."}</p>}
      </fieldset>
      <fieldset>
        <legend>Payé comment ?</legend>
        <div className="pill-choices" role="radiogroup" aria-label="Payé comment ?">
          {Object.entries(PAYMENT_MODE_LABELS).map(([code, label]) => <button key={code} type="button" role="radio" aria-checked={mode === code} onClick={() => setMode(code)}>{label}</button>)}
        </div>
      </fieldset>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={onClose}>Annuler</button>
        <button className="primary-button compact" disabled={action.busy || !valid}>{action.busy ? "Enregistrement…" : valid ? `Encaisser ${formatMoney(value)} ${PAID_BY[mode]}` : "Encaisser"}</button>
      </div>
    </form>
  );
}
