"use client";

import { FormEvent, ReactNode, useState } from "react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { MoneyInput } from "@/components/money-input";
import { ListItem, ListRows } from "@/components/student-rows";
import { FormActions, LoadingBlock, Modal, PillChoice, SearchBox, personName, send, today, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { CATEGORIES, Contract, ContractType, LEAVES, LESSON_LENGTHS, Leave, RHYTHMS, Staff, StaffRow, addDays, daysText, jobOf, lastDayOf, leaveDays, leaveText, monthPaid, payText, rangeWords, subjectOf, teaches } from "@/lib/staff";
import { localDay } from "@/lib/periods";
import { sameName, searchIn } from "@/lib/search-match";
import { PAYMENT_MODE_LABELS, User, formatMoney, fullName } from "@/lib/types";
import { de } from "@/lib/words";

// Les petites fenêtres du personnel. Chacune fait une seule chose et la
// termine : ajouter quelqu'un avec son contrat, noter un congé, une absence…

// ---------- Le contrat ----------

type ContractDraft = { type: ContractType; dateDebut: string; dateFin: string; salaireBase: string; tarifMontant: string; tarifMinutes: string; periodicitePaie: string };

/** Ce qu'on peut proposer à chacun : un professeur payé à l'heure n'a pas de salaire du mois. */
const typesFor = (categorie: string): ContractType[] =>
  categorie === "ENSEIGNANT_VACATAIRE" ? ["VACATION"] : categorie === "ENSEIGNANT_PERMANENT" ? ["CDI", "CDD", "VACATION"] : ["CDI", "CDD", "STAGE"];
const TYPE_LABELS: Record<ContractType, string> = { CDI: "Sans date de fin (CDI)", CDD: "Avec une date de fin (CDD)", STAGE: "Stage", VACATION: "À l'heure de cours" };
const DURATIONS: Array<[number, string]> = [[1, "1 mois"], [3, "3 mois"], [6, "6 mois"], [12, "1 an"]];

const amount = (value: string) => (Number(value) > 0 ? String(Number(value)) : "");
const emptyContract = (categorie: string, start = today()): ContractDraft => ({ type: typesFor(categorie)[0], dateDebut: start, dateFin: "", salaireBase: "", tarifMontant: "", tarifMinutes: "60", periodicitePaie: "MENSUEL" });

/** Le contrat qui suit : les mêmes conditions, dès le lendemain de la fin, pour la même durée. */
function following(contract: Contract): ContractDraft {
  const end = contract.dateFin ? localDay(contract.dateFin) : null;
  const first = localDay(contract.dateDebut);
  // Fini depuis plus d'un mois : le nouveau commence aujourd'hui, pas dans le passé.
  const start = end && end >= addDays(today(), -31) ? addDays(end, 1) : today();
  let dateFin = "";
  if (end && contract.statut === "ACTIF") {
    const months = Array.from({ length: 36 }, (_, index) => index + 1).find((count) => lastDayOf(first, count) >= addDays(end, -2)) ?? 12;
    dateFin = lastDayOf(start, months);
  }
  return { type: contract.type, dateDebut: start, dateFin, salaireBase: amount(contract.salaireBase), tarifMontant: amount(contract.tarifMontant) || amount(contract.tauxHoraire), tarifMinutes: String(contract.tarifMinutes || 60), periodicitePaie: contract.periodicitePaie };
}
const bodyOf = ({ type, dateDebut, dateFin, salaireBase, ...rate }: ContractDraft) =>
  type === "VACATION" ? { type, dateDebut, dateFin: dateFin || null, ...rate } : { type, dateDebut, dateFin: type === "CDI" ? null : dateFin, salaireBase: salaireBase || 0 };

const clock = (value: string) => { const [hours, minutes] = value.split(":").map(Number); return hours * 60 + minutes; };
/** Les heures de cours de la semaine, lues dans l'emploi du temps. */
const weeklyHours = (staff?: Staff) => (staff?.cours ?? []).reduce((total, course) => total + (course.creneaux ?? []).reduce((sum, slot) => sum + clock(slot.heureFin) - clock(slot.heureDebut), 0), 0) / 60;

function ContractFields({ categorie, draft, onChange, staff, min }: { categorie: string; draft: ContractDraft; onChange: (draft: ContractDraft) => void; staff?: Staff; min?: string }) {
  const types = typesFor(categorie);
  const set = (patch: Partial<ContractDraft>) => onChange({ ...draft, ...patch });
  const hourly = draft.type === "VACATION";
  const ends = draft.type === "CDD" || draft.type === "STAGE";
  const rate = Math.round((Number(draft.tarifMontant) * 60) / Number(draft.tarifMinutes));
  const hours = weeklyHours(staff);
  return (
    <>
      {types.length > 1 && <PillChoice label="Contrat" value={draft.type} onChange={(type) => set({ type })} choices={types.map((value) => ({ value, label: TYPE_LABELS[value] }))} />}
      <div className="form-grid">
        <label>Commence le<input required type="date" min={min} value={draft.dateDebut} onChange={(event) => set({ dateDebut: event.target.value })} /></label>
        {draft.type !== "CDI" && <label>Finit le{ends ? "" : " (facultatif)"}<input type="date" required={ends} min={draft.dateDebut && addDays(draft.dateDebut, 1)} value={draft.dateFin} onChange={(event) => set({ dateFin: event.target.value })} /></label>}
      </div>
      {ends && draft.dateDebut && (
        <div className="pill-choices small" role="group" aria-label="Durée du contrat">
          {DURATIONS.map(([months, label]) => { const end = lastDayOf(draft.dateDebut, months); return <button key={months} type="button" aria-pressed={draft.dateFin === end} onClick={() => set({ dateFin: end })}>{label}</button>; })}
        </div>
      )}
      {hourly ? (
        <>
          <div className="form-grid">
            <label>Prix<MoneyInput required min={1} value={draft.tarifMontant} onChange={(tarifMontant) => set({ tarifMontant })} /></label>
            <label>Pour combien de cours ?<select value={draft.tarifMinutes} onChange={(event) => set({ tarifMinutes: event.target.value })}>{LESSON_LENGTHS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          <label>Quand payer ses heures ?<select value={draft.periodicitePaie} onChange={(event) => set({ periodicitePaie: event.target.value })}>{Object.entries(RHYTHMS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {rate > 0 && <p className="quiet-note">{draft.tarifMinutes === "60" ? "" : `Cela fait ${formatMoney(rate)} l'heure. `}{hours > 0 ? `Avec ses ${hours.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h de cours par semaine, environ ${formatMoney(Math.round(rate * hours * 4))} par mois. ` : ""}Seuls les cours vraiment faits sont payés.</p>}
        </>
      ) : (
        <label>Salaire par mois{draft.type === "STAGE" ? " (facultatif)" : ""}<MoneyInput required={draft.type !== "STAGE"} min={draft.type === "STAGE" ? 0 : 1} value={draft.salaireBase} onChange={(salaireBase) => set({ salaireBase })} /></label>
      )}
      {!hourly && draft.dateDebut && Number(draft.dateDebut.slice(8)) !== 1 && Number(draft.salaireBase) > 0 && <p className="quiet-note">Le mois se compte {rangeWords(draft.dateDebut, lastDayOf(draft.dateDebut, 1))}, et il est payé en entier.</p>}
    </>
  );
}

/** Faire un contrat, ou le renouveler : tout est déjà rempli, il reste à vérifier. */
export function ContractWindow({ staff, renew, onClose, onSaved }: { staff: Staff; renew?: boolean; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const current = staff.contrats.find((item) => item.statut === "ACTIF");
  const previous = current ?? staff.contrats[0];
  // Un premier contrat commence le jour de l'embauche.
  const [draft, setDraft] = useState(() => (renew && previous ? following(previous) : emptyContract(staff.categorie, previous ? today() : localDay(staff.dateEmbauche))));
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Staff>(`/rh/employes/${staff.id}/contrats`, "POST", bodyOf(draft), true));
      toast("Contrat enregistré.");
      onClose();
    });
  };
  return (
    <Modal title={`${renew && current ? "Renouveler le contrat" : "Contrat"} ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <ContractFields categorie={staff.categorie} draft={draft} onChange={setDraft} staff={staff} min={localDay(staff.dateEmbauche)} />
        {current && !renew && <p className="quiet-note">Son contrat actuel ({payText(current)}) s&apos;arrêtera la veille.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label={renew && current ? "Renouveler" : "Enregistrer le contrat"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Une fenêtre du personnel ouverte depuis un autre écran : la fiche se charge d'abord. */
function StaffFor({ id, title, onClose, children }: { id: string; title: string; onClose: () => void; children: (staff: Staff) => ReactNode }) {
  const staff = useLoad<Staff>(`/rh/employes/${id}`);
  if (staff.data) return children(staff.data);
  return <Modal title={title} onClose={onClose}>{staff.error ? <p className="notice warn">{staff.error}</p> : <LoadingBlock lines={4} />}</Modal>;
}

/** Faire ou renouveler le contrat de quelqu'un, sans quitter l'écran où l'on est. */
export function ContractFor({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  return <StaffFor id={id} title="Contrat" onClose={onClose}>{(staff) => <ContractWindow staff={staff} renew={staff.contrats.length > 0} onClose={onClose} onSaved={onSaved} />}</StaffFor>;
}

/** Noter un congé ou une absence : pour qui, puis quand. */
export function AwayFor({ kind, people, user, onClose, onSaved }: { kind: "conge" | "absence"; people: StaffRow[] | null; user: User | null; onClose: () => void; onSaved: () => void }) {
  const [id, setId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const title = kind === "conge" ? "Noter un congé" : "Noter une absence";
  if (id) return <StaffFor id={id} title={title} onClose={onClose}>{(staff) => kind === "conge" ? <LeaveWindow staff={staff} user={user} onClose={onClose} onSaved={onSaved} /> : <AbsenceWindow staff={staff} onClose={onClose} onSaved={onSaved} />}</StaffFor>;
  const { rows, near } = searchIn(people, query, (row) => [personName(row), jobOf(row)]);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="entity-form">
        <p className="form-part">Pour qui ?</p>
        {(people?.length ?? 0) > 7 && <SearchBox value={query} onChange={setQuery} placeholder="Chercher un nom" autoFocus near={near} />}
        <ListRows step={8} onOpen={(row) => setId(row.id)} items={rows?.map((row): ListItem<StaffRow> => ({ key: row.id, name: personName(row), detail: jobOf(row), row })) ?? null} empty={<p>Personne à ce nom.</p>} />
      </div>
    </Modal>
  );
}

/** Changer la paye en gardant le même contrat ; l'ancienne reste dans l'historique. */
export function PayWindow({ staff, contract, onClose, onSaved }: { staff: Staff; contract: Contract; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const hourly = contract.type === "VACATION";
  const [draft, setDraft] = useState({ dateEffet: today(), montant: "", minutes: String(contract.tarifMinutes || 60), motif: "Augmentation" });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Staff>(`/rh/contrats/${contract.id}/augmentation`, "POST", { dateEffet: draft.dateEffet, motif: draft.motif, ...(hourly ? { tarifMontant: draft.montant, tarifMinutes: draft.minutes } : { salaireBase: draft.montant }) }, true));
      toast("La nouvelle paye est enregistrée.");
      onClose();
    });
  };
  return (
    <Modal title={`Changer la paye ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <p className="quiet-note">Aujourd&apos;hui : {payText(contract)}.</p>
        {hourly ? (
          <div className="form-grid">
            <label>Nouveau prix<MoneyInput required autoFocus min={1} value={draft.montant} onChange={(montant) => setDraft({ ...draft, montant })} /></label>
            <label>Pour combien de cours ?<select value={draft.minutes} onChange={(event) => setDraft({ ...draft, minutes: event.target.value })}>{LESSON_LENGTHS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
        ) : <label>Nouveau salaire par mois<MoneyInput required autoFocus min={1} value={draft.montant} onChange={(montant) => setDraft({ ...draft, montant })} /></label>}
        <div className="form-grid">
          <label>À partir du<input required type="date" min={addDays(localDay(contract.dateDebut), 1)} value={draft.dateEffet} onChange={(event) => setDraft({ ...draft, dateEffet: event.target.value })} /></label>
          <label>Pourquoi ?<input required minLength={5} autoComplete="off" value={draft.motif} onChange={(event) => setDraft({ ...draft, motif: event.target.value })} /></label>
        </div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

const LEAVING = ["Démission", "Fin du contrat", "Licenciement", "Retraite"];
/** Arrêter un contrat, ou noter le départ de la personne : le dernier jour et la raison. */
export function EndWindow({ staff, contract, onClose, onSaved }: { staff: Staff; contract?: Contract; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const motif = reason === "autre" ? other.trim() : reason;
    void action.run(async () => {
      onSaved(contract
        ? await send<Staff>(`/rh/contrats/${contract.id}/fin`, "POST", { dateFin: date, motif }, true)
        : await send<Staff>(`/rh/employes/${staff.id}/sortie`, "POST", { dateSortie: date, motif }, true));
      toast(contract ? "Le contrat est arrêté." : "Départ noté.");
      onClose();
    });
  };
  return (
    <Modal title={contract ? `Arrêter le contrat ${de(fullName(staff))}` : `Départ ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Dernier jour de travail<input required type="date" max={today()} min={localDay(contract?.dateDebut ?? staff.dateEmbauche)} value={date} onChange={(event) => setDate(event.target.value)} /></label>
        <label>Raison
          <select required value={reason} onChange={(event) => setReason(event.target.value)}>
            <option value="">Choisir</option>
            {LEAVING.map((item) => <option key={item} value={item}>{item}</option>)}
            <option value="autre">Une autre raison</option>
          </select>
        </label>
        {reason === "autre" && <label>Laquelle ?<input required minLength={5} autoComplete="off" value={other} onChange={(event) => setOther(event.target.value)} /></label>}
        <p className="quiet-note">{contract ? "Aucun salaire ne sera calculé après ce jour. Vous pourrez faire un nouveau contrat plus tard." : "Son nom quitte la liste et aucun salaire ne sera calculé après ce jour. Rien n'est effacé : son retour peut être noté plus tard."}</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} danger label={contract ? "Arrêter le contrat" : "Noter le départ"} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- La personne ----------

type PersonDraft = { nom: string; prenom: string; telephone: string; categorie: string; metier: string; service: string; sexe: string; dateNaissance: string; email: string; adresse: string; numeroCnss: string; modePaiement: string; coordonneesPaiement: string };
type Group = "prof" | "ADMINISTRATIF" | "TECHNIQUE";
const groupOf = (categorie: string): Group => (teaches(categorie) ? "prof" : (categorie as Group));
const PAY_BY = (["ESPECES", "VIREMENT", "MOBILE_MONEY"] as const).map((value) => ({ value: value as string, label: PAYMENT_MODE_LABELS[value] }));

const emptyPerson = (categorie: string): PersonDraft => ({ nom: "", prenom: "", telephone: "", categorie, metier: "", service: "", sexe: "", dateNaissance: "", email: "", adresse: "", numeroCnss: "", modePaiement: "ESPECES", coordonneesPaiement: "" });
const metierOf = (categorie: string, fonction: string) => (teaches(categorie) ? subjectOf(fonction) : fonction);
const personBody = ({ metier, ...fields }: PersonDraft) => ({ ...fields, fonction: teaches(fields.categorie) ? (metier.trim() ? `Professeur · ${metier.trim()}` : "Professeur") : metier.trim() });

type PersonFieldsProps = { draft: PersonDraft; onChange: (patch: Partial<PersonDraft>) => void; onlyTeachers?: boolean; autoFocus?: boolean };
function PersonFields({ draft, onChange, onlyTeachers, autoFocus, note }: PersonFieldsProps & { note?: ReactNode }) {
  const group = groupOf(draft.categorie);
  return (
    <>
      <div className="form-grid">
        <label>Nom<input required autoFocus={autoFocus} autoComplete="off" value={draft.nom} onChange={(event) => onChange({ nom: event.target.value })} /></label>
        <label>Prénom<input required autoComplete="off" value={draft.prenom} onChange={(event) => onChange({ prenom: event.target.value })} /></label>
      </div>
      {note}
      <label>Téléphone<input type="tel" autoComplete="off" value={draft.telephone} onChange={(event) => onChange({ telephone: event.target.value })} /></label>
      {!onlyTeachers && <PillChoice label="Son travail" value={group} onChange={(value) => onChange({ categorie: value === "prof" ? "ENSEIGNANT_VACATAIRE" : value })} choices={[{ value: "prof", label: "Donner des cours" }, { value: "ADMINISTRATIF", label: CATEGORIES.ADMINISTRATIF }, { value: "TECHNIQUE", label: CATEGORIES.TECHNIQUE }]} />}
      {group === "prof" && <PillChoice label="Sa paye" value={draft.categorie} onChange={(categorie) => onChange({ categorie })} choices={[{ value: "ENSEIGNANT_VACATAIRE", label: "À l'heure de cours" }, { value: "ENSEIGNANT_PERMANENT", label: "Au mois" }]} />}
      {group === "prof"
        ? <label>Matière enseignée (facultatif)<input autoComplete="off" placeholder="Mathématiques" value={draft.metier} onChange={(event) => onChange({ metier: event.target.value })} /></label>
        : <label>Poste<input required minLength={2} autoComplete="off" placeholder={group === "TECHNIQUE" ? "Gardien, chauffeur, entretien…" : "Secrétaire, comptable, caisse…"} value={draft.metier} onChange={(event) => onChange({ metier: event.target.value })} /></label>}
    </>
  );
}
function MoreFields({ draft, onChange }: PersonFieldsProps) {
  return (
    <>
      <PillChoice label="Sexe" value={draft.sexe} onChange={(sexe) => onChange({ sexe })} choices={[{ value: "F", label: "Féminin" }, { value: "M", label: "Masculin" }]} />
      <div className="form-grid">
        <label>Date de naissance<input type="date" max={today()} value={draft.dateNaissance} onChange={(event) => onChange({ dateNaissance: event.target.value })} /></label>
        <label>Adresse email<input type="email" autoComplete="off" value={draft.email} onChange={(event) => onChange({ email: event.target.value })} /></label>
      </div>
      <div className="form-grid">
        <label>Adresse<input autoComplete="off" value={draft.adresse} onChange={(event) => onChange({ adresse: event.target.value })} /></label>
        <label>Numéro CNSS<input autoComplete="off" value={draft.numeroCnss} onChange={(event) => onChange({ numeroCnss: event.target.value })} /></label>
      </div>
    </>
  );
}
function PayByFields({ draft, onChange }: PersonFieldsProps) {
  return (
    <>
      <PillChoice label="Payer en" value={draft.modePaiement} onChange={(modePaiement) => onChange({ modePaiement })} choices={PAY_BY} />
      {draft.modePaiement !== "ESPECES" && <label>{draft.modePaiement === "VIREMENT" ? "Banque et numéro de compte" : "Numéro mobile money"}<input autoComplete="off" value={draft.coordonneesPaiement} onChange={(event) => onChange({ coordonneesPaiement: event.target.value })} /></label>}
    </>
  );
}

type Candidate = { id: string; nom: string; prenom: string; fonction: string; telephone?: string | null; dateNaissance?: string | null };
const TEACHING = /enseignant|professeur|\bprof\b|formateur|formatrice/i;
const fromCandidate = (draft: PersonDraft, candidate: Candidate): PersonDraft => {
  const categorie = TEACHING.test(candidate.fonction) ? "ENSEIGNANT_VACATAIRE" : teaches(draft.categorie) ? "ADMINISTRATIF" : draft.categorie;
  return { ...draft, nom: candidate.nom, prenom: candidate.prenom, telephone: candidate.telephone ?? "", dateNaissance: candidate.dateNaissance?.slice(0, 10) ?? "", categorie, metier: metierOf(categorie, candidate.fonction) };
};

/** Ajouter un employé : la personne, puis son contrat. Rien n'est enregistré avant la fin. */
export function HireWindow({ user, candidate, category, onClose, onCreated }: { user: User | null; candidate?: Candidate; category?: string; onClose: () => void; onCreated: (id: string) => void }) {
  const accepted = useLoad<{ data: Candidate[] }>(!candidate && !category && hasAccess(user, "recruiting") ? "/candidatures-personnel?statut=RETENU&limit=100" : null);
  const known = useLoad<{ data: StaffRow[] }>("/rh/employes?limit=200");
  const [step, setStep] = useState<0 | 1>(0);
  const [candidateId, setCandidateId] = useState(candidate?.id ?? "");
  const [draft, setDraft] = useState(() => { const empty = emptyPerson(category ?? "ENSEIGNANT_VACATAIRE"); return candidate ? fromCandidate(empty, candidate) : empty; });
  const [contract, setContract] = useState(() => emptyContract(draft.categorie));
  const action = useAction();
  const change = (patch: Partial<PersonDraft>) => {
    setDraft({ ...draft, ...patch });
    if (patch.categorie && !typesFor(patch.categorie).includes(contract.type)) setContract({ ...contract, type: typesFor(patch.categorie)[0] });
  };
  const pick = (id: string) => {
    setCandidateId(id);
    const found = accepted.data?.data.find((item) => item.id === id);
    if (!found) return;
    const next = fromCandidate(draft, found);
    setDraft(next);
    setContract({ ...contract, type: typesFor(next.categorie)[0] });
  };
  const twin = draft.nom.trim() && draft.prenom.trim() ? known.data?.data.find((item) => sameName(fullName(item), fullName(draft))) : undefined;
  const save = (withContract: boolean) =>
    action.run(async () => {
      const created = await send<{ id: string }>("/rh/employes", "POST", { ...personBody(draft), candidatureId: candidateId || null, dateEmbauche: withContract ? contract.dateDebut : today(), ...(withContract ? { contrat: bodyOf(contract) } : {}) }, true);
      toast(withContract ? `${fullName(draft)} est dans la liste, avec son contrat.` : `${fullName(draft)} est dans la liste. Le contrat reste à faire.`);
      onCreated(created.id);
    });
  const steps = ["La personne", "Son contrat"];
  return (
    <Modal title="Ajouter un employé" onClose={onClose} onBack={step ? () => setStep(0) : undefined}>
      <form className="entity-form" onSubmit={(event) => { event.preventDefault(); if (step === 0) { action.setError(""); setStep(1); } else void save(true); }}>
        <ol className="stepper" aria-label="Étapes">
          {steps.map((label, index) => (
            <li key={label} className={index < step ? "done" : index === step ? "now" : undefined} aria-current={index === step ? "step" : undefined}>
              <button type="button" disabled={index >= step} onClick={() => setStep(0)}><i aria-hidden="true">{index + 1}</i><span>{label}</span></button>
            </li>
          ))}
        </ol>
        {step === 0 && (
          <>
            {Boolean(accepted.data?.data.length) && (
              <label>Cette personne avait-elle posé sa candidature ?
                <select value={candidateId} onChange={(event) => pick(event.target.value)}>
                  <option value="">Non</option>
                  {accepted.data?.data.map((item) => <option key={item.id} value={item.id}>{personName(item)}, {item.fonction}</option>)}
                </select>
              </label>
            )}
            <PersonFields draft={draft} onChange={change} onlyTeachers={category ? teaches(category) : false} autoFocus={!candidate}
              note={twin && <p className="notice warn"><span>{fullName(twin)} est déjà dans la liste{twin.statut === "SORTI" ? ", avec ceux qui ont quitté l'école" : ""}. Vérifiez que ce n&apos;est pas la même personne.</span></p>} />
            <details className="sheet-more"><summary>Ajouter d&apos;autres informations</summary><div className="entity-form"><MoreFields draft={draft} onChange={change} /></div></details>
          </>
        )}
        {step === 1 && (
          <>
            <ContractFields categorie={draft.categorie} draft={contract} onChange={setContract} />
            <PayByFields draft={draft} onChange={change} />
            <div className="sheet-links"><button type="button" className="link-button" disabled={action.busy} onClick={() => void save(false)}>Faire le contrat plus tard</button></div>
          </>
        )}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary-button" onClick={step ? () => setStep(0) : onClose}>{step ? "Étape d'avant" : "Annuler"}</button>
          <button className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : step ? `Ajouter ${draft.prenom.trim()}` : "Continuer"}</button>
        </div>
      </form>
    </Modal>
  );
}

/** Corriger ou compléter la fiche d'un employé. */
export function StaffIdentityWindow({ staff, onClose, onSaved }: { staff: Staff; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const [draft, setDraft] = useState<PersonDraft>(() => ({
    nom: staff.nom, prenom: staff.prenom, telephone: staff.telephone ?? "", categorie: staff.categorie, metier: metierOf(staff.categorie, staff.fonction), service: staff.service ?? "", sexe: staff.sexe ?? "", dateNaissance: staff.dateNaissance?.slice(0, 10) ?? "",
    email: staff.email ?? "", adresse: staff.adresse ?? "", numeroCnss: staff.numeroCnss ?? "", modePaiement: staff.modePaiement, coordonneesPaiement: staff.coordonneesPaiement ?? "",
  }));
  const [hired, setHired] = useState(localDay(staff.dateEmbauche));
  const action = useAction();
  const change = (patch: Partial<PersonDraft>) => setDraft({ ...draft, ...patch });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Staff>(`/rh/employes/${staff.id}`, "PATCH", { ...personBody(draft), dateEmbauche: hired }, true));
      toast("Informations enregistrées.");
      onClose();
    });
  };
  return (
    <Modal title={`Informations ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PersonFields draft={draft} onChange={change} />
        <PayByFields draft={draft} onChange={change} />
        <MoreFields draft={draft} onChange={change} />
        <label>Travaille ici depuis le<input required type="date" value={hired} onChange={(event) => setHired(event.target.value)} /></label>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Le compte avec lequel la personne entre dans le logiciel. */
export function AccountWindow({ staff, onClose, onSaved }: { staff: Staff; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const accounts = useLoad<Array<{ id: string; nom: string; prenom?: string | null; email: string }>>("/utilisateurs");
  const [chosen, setChosen] = useState(staff.utilisateurId ?? "");
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Staff>(`/rh/employes/${staff.id}`, "PATCH", { utilisateurId: chosen || null }, true));
      toast("Compte enregistré.");
      onClose();
    });
  };
  return (
    <Modal title={`Compte ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Son compte pour entrer dans le logiciel
          <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
            <option value="">Aucun compte</option>
            {(accounts.data ?? []).map((item) => <option key={item.id} value={item.id}>{[item.prenom, item.nom].filter(Boolean).join(" ")}, {item.email}</option>)}
          </select>
        </label>
        {teaches(staff.categorie) && <p className="quiet-note">Avec son compte, un professeur ne voit que ses matières : ses cours, ses appels et ses notes.</p>}
        {(action.error || accounts.error) && <p className="form-error" role="alert">{action.error || accounts.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Congés et absences ----------

/** Accepter ou refuser un congé ; rend la fiche à jour, ou rien si on renonce. */
export async function decideLeave(leave: Leave, approuve: boolean): Promise<Staff | null> {
  const who = leave.employe ? fullName(leave.employe) : "";
  const commentaire = approuve ? "" : await askReason({ title: who ? `Refuser le congé ${de(who)} ?` : "Refuser ce congé ?", message: `${leaveText(leave)}.`, confirmLabel: "Refuser", danger: true, reason: { label: "Pourquoi ?", minLength: 5, placeholder: "Trop de monde absent à cette date…" } });
  if (!approuve && !commentaire) return null;
  return send<Staff>(`/rh/conges/${leave.id}/decision`, "POST", { approuve, commentaire }, true);
}

/** Enlever un congé déjà demandé ou accordé. */
export async function cancelLeave(leave: Leave): Promise<Staff | null> {
  if (!(await askConfirm({ title: "Annuler ce congé ?", message: `${leaveText(leave)}.`, confirmLabel: "Annuler le congé", danger: true }))) return null;
  return send<Staff>(`/rh/conges/${leave.id}/annulation`, "POST", {}, true);
}

export function LeaveWindow({ staff, user, onClose, onSaved }: { staff: Staff; user: User | null; onClose: () => void; onSaved: (staff: Staff) => void }) {
  // Personne ne s'accorde son propre congé : une autre personne le fera.
  const own = Boolean(user && staff.utilisateurId === user.id);
  const [draft, setDraft] = useState({ type: "ANNUEL", dateDebut: today(), dateFin: "", motif: "" });
  const [granted, setGranted] = useState(!own);
  const action = useAction();
  const days = leaveDays(draft.dateDebut, draft.dateFin);
  const left = Math.max(0, staff.soldeConges.disponible);
  const tooMany = draft.type === "ANNUEL" && days > left;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      let next = await send<Staff>(`/rh/employes/${staff.id}/conges`, "POST", draft, true);
      const asked = next.conges.find((item) => item.statut === "DEMANDE" && localDay(item.dateDebut) === draft.dateDebut && localDay(item.dateFin) === draft.dateFin);
      onSaved(next);
      if (granted && asked) {
        next = await send<Staff>(`/rh/conges/${asked.id}/decision`, "POST", { approuve: true }, true);
        onSaved(next);
      }
      toast(granted ? `Congé accordé ${rangeWords(draft.dateDebut, draft.dateFin)}.` : "Demande de congé enregistrée.");
      onClose();
    });
  };
  return (
    <Modal title={own ? "Votre congé" : `Congé ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PillChoice label="Pourquoi ?" value={draft.type} onChange={(type) => setDraft({ ...draft, type })} choices={Object.entries(LEAVES).map(([value, label]) => ({ value, label }))} />
        <div className="form-grid">
          <label>Premier jour<input required type="date" value={draft.dateDebut} onChange={(event) => setDraft({ ...draft, dateDebut: event.target.value, dateFin: draft.dateFin && draft.dateFin < event.target.value ? event.target.value : draft.dateFin })} /></label>
          <label>Dernier jour<input required type="date" min={draft.dateDebut} value={draft.dateFin} onChange={(event) => setDraft({ ...draft, dateFin: event.target.value })} /></label>
        </div>
        {tooMany ? (
          <p className="notice warn"><span>Cela fait {daysText(days)}, mais il ne {own ? "vous" : "lui"} reste que {daysText(left)} de congé cette année.</span><button type="button" className="secondary-button" onClick={() => setDraft({ ...draft, type: "SANS_SOLDE" })}>Mettre « Sans salaire »</button></p>
        ) : (
          <p className="quiet-note">{days > 0 ? `${daysText(days)}, dimanches non comptés. ` : ""}{draft.type === "ANNUEL" ? `Il ${own ? "vous" : "lui"} reste ${daysText(left)} de congé cette année.` : draft.type === "SANS_SOLDE" ? `Ces jours seront retirés de ${own ? "votre" : "son"} salaire.` : ""}</p>
        )}
        {draft.type !== "ANNUEL" && <label>Raison<input required minLength={3} autoComplete="off" placeholder={draft.type === "MALADIE" ? "Certificat médical" : ""} value={draft.motif} onChange={(event) => setDraft({ ...draft, motif: event.target.value })} /></label>}
        {own ? <p className="quiet-note">C&apos;est votre congé : une autre personne devra l&apos;accepter.</p>
          : <PillChoice label="Ce congé est" value={granted ? "oui" : "non"} onChange={(value) => setGranted(value === "oui")} choices={[{ value: "oui", label: "Déjà accordé" }, { value: "non", label: "À décider plus tard" }]} />}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={tooMany} onCancel={onClose} />
      </form>
    </Modal>
  );
}

export function AbsenceWindow({ staff, onClose, onSaved }: { staff: Staff; onClose: () => void; onSaved: (staff: Staff) => void }) {
  const [draft, setDraft] = useState({ date: today(), length: "1", jours: "2", justifiee: "non", motif: "" });
  const action = useAction();
  const paid = monthPaid(staff, draft.date);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      onSaved(await send<Staff>(`/rh/employes/${staff.id}/absences`, "POST", { date: draft.date, jours: draft.length === "plus" ? draft.jours : draft.length, justifiee: draft.justifiee === "oui", motif: draft.motif }, true));
      toast("Absence notée.");
      onClose();
    });
  };
  return (
    <Modal title={`Absence ${de(fullName(staff))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <PillChoice label="Combien de temps ?" value={draft.length} onChange={(length) => setDraft({ ...draft, length })} choices={[{ value: "1", label: "Une journée" }, { value: "0.5", label: "Une demi-journée" }, { value: "plus", label: "Plusieurs jours" }]} />
        <div className="form-grid">
          <label>{draft.length === "plus" ? "Premier jour" : "Jour"}<input required type="date" max={today()} min={localDay(staff.dateEmbauche)} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} /></label>
          {draft.length === "plus" && <label>Nombre de jours<input required type="number" min="1" max="31" step="0.5" value={draft.jours} onChange={(event) => setDraft({ ...draft, jours: event.target.value })} /></label>}
        </div>
        {paid && <p className="notice warn">Sa paie de ce mois est déjà faite : une absence ne peut plus y être ajoutée. Pour la retirer de son salaire, faites-le sur sa prochaine paie.</p>}
        {!paid && <PillChoice label="Y a-t-il une bonne raison ?" value={draft.justifiee} onChange={(justifiee) => setDraft({ ...draft, justifiee })} choices={[{ value: "non", label: "Non" }, { value: "oui", label: "Oui, absence excusée" }]} />}
        {paid ? null : draft.justifiee === "oui" ? <label>Raison<input required minLength={3} autoComplete="off" placeholder="Certificat médical, décès dans la famille…" value={draft.motif} onChange={(event) => setDraft({ ...draft, motif: event.target.value })} /></label>
          : <p className="quiet-note">Sans bonne raison, l&apos;absence est retirée de son salaire du mois.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={paid} label="Noter l'absence" onCancel={onClose} />
      </form>
    </Modal>
  );
}

/** Une demande de congé et ses deux réponses, la même partout. */
export function LeaveRequest({ leave, name, own, busy, onDecide }: { leave: Leave; name?: ReactNode; own: boolean; busy: boolean; onDecide: (approuve: boolean) => void }) {
  return (
    <li className="warn">
      <i aria-hidden="true" />
      <span><strong>{name ?? "Congé demandé"}</strong><small>{leaveText(leave)}, {daysText(leave.jours)}{leave.motif ? `. ${leave.motif}` : ""}</small></span>
      {own ? <small>Une autre personne doit répondre.</small> : (
        <>
          <button type="button" className="secondary-button" disabled={busy} onClick={() => onDecide(false)}>Refuser</button>
          <button type="button" className="primary-button compact" disabled={busy} onClick={() => onDecide(true)}>Accepter</button>
        </>
      )}
    </li>
  );
}
