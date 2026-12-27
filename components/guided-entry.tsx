"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Check, ChevronRight, IdCard, KeyRound, ReceiptText, UserPlus, UserRound, Wallet } from "lucide-react";
import { toast } from "@/components/feedback";
import { YearModal } from "@/components/academic-structure-page";
import { MoneyInput } from "@/components/money-input";
import { FamilyFields, IdentityFields, PersonDraft, draftOf } from "@/components/person-fields";
import { PaymentReceipt, receiptOf } from "@/components/receipt";
import { InterviewModal } from "@/components/scholarship-tab";
import { CollectModal } from "@/components/collect-modal";
import { WHY_FREE } from "@/components/free-fee";
import { PhotoField, attachPhotoAfterSave } from "@/components/student-photo";
import { AccessCodeModal, ProgramPicker, printCards, useSchoolChoices } from "@/components/student-windows";
import { BackButton, LoadingBlock, PillChoice, SearchBox, messageOf, personName, send, useAction, useKept, useLoad, useLocationSearch } from "@/components/ui-kit";
import { canOpenSheet, hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { Similar, similarPeople } from "@/lib/duplicates";
import { navigateTo, pathForStudent, pathForView } from "@/lib/routes";
import { type AcademicYear, currentYear } from "@/lib/school";
import { searchIn } from "@/lib/search-match";
import { PersonSheet, SheetApplication, left, sheetPath } from "@/lib/students";
import { ApplicationPage, CatalogElement, PAYMENT_MODE_LABELS, PaymentTransaction, Person, PersonPage, ScholarshipType, User, formatDate, formatMoney, fullName } from "@/lib/types";
import { de, phoneText } from "@/lib/words";

// Ajouter quelqu'un, une petite question à la fois : qui, sa famille, ses
// études, ce qu'il apporte. À la fin, tout ce qui suit (reçu, carte, code)
// est proposé sur place. Ce qui est tapé reste là si on quitte l'écran.

type Kind = "inscription" | "demande";
type Entry = {
  step: number;
  /** Personne déjà connue de l'école ; vide pour une nouvelle. */
  personId: string;
  draft: PersonDraft;
  photo: File | null;
  /** Le nom vérifié : « non, ce n'est pas la même personne ». */
  notSame: string;
  year: string;
  level: string;
  programId: string;
  useGrant: boolean;
  classId: string;
  request: string;
  second: string;
  school: string;
  pieces: string[];
  spares: string[];
  feeId: string;
  pay: "TOUT" | "PARTIE" | "PLUS_TARD" | "GRATUIT";
  /** Pourquoi sa demande de bourse est gratuite. */
  why: string;
  amount: string;
  mode: string;
};
const EMPTY: Entry = { step: 0, personId: "", draft: draftOf(), photo: null, notSame: "", year: "", level: "", programId: "", useGrant: true, classId: "auto", request: "PREMIERE_ANNEE", second: "", school: "", pieces: [], spares: [], feeId: "", pay: "PLUS_TARD", why: "", amount: "", mode: "ESPECES" };

const STEPS: Record<Kind, string[]> = {
  inscription: ["L'étudiant", "Famille et photo", "Études", "Pièces et paiement"],
  demande: ["Le candidat", "Famille et photo", "Sa demande", "Pièces et paiement"],
};
const nameKey = (draft: PersonDraft) => `${draft.nom} ${draft.prenom}`.trim().toLocaleLowerCase();
const amountOf = (value: string) => Number(value.replace(/\s/g, "").replace(",", "."));
const begun = (entry: Entry) => Boolean(entry.personId || entry.draft.nom.trim() || entry.draft.prenom.trim());
const pending = (item: SheetApplication) => item.statut === "ACCEPTEE" && !item.inscriptions.length;

type Saved = { id: string; personneId?: string; personne?: Person; paiements?: Array<{ id: string; montant: string | number; datePaiement: string; numeroRecu: string | null; saisiParNom: string | null }>; classement?: { classe: string | null; raison: string | null } | null; _offline?: boolean };
type Done = { id: string; name: string; /** Sans internet, le numéro provisoire de sa fiche. */ personId?: string; offline: boolean; free: boolean; receipt: PaymentTransaction | null; classReason: string | null };

export function GuidedEntryPage({ kind, user, onChanged }: { kind: Kind; user: User | null; onChanged: () => void }) {
  const params = new URLSearchParams(useLocationSearch());
  const known = params.get("demande") ?? params.get("personne") ?? "";
  // Une saisie par personne demandée : arriver depuis une autre fiche repart de zéro.
  return <GuidedEntry key={`${kind}:${known}`} kind={kind} known={known} user={user} onChanged={onChanged} />;
}

function GuidedEntry({ kind, known, user, onChanged }: { kind: Kind; known: string; user: User | null; onChanged: () => void }) {
  const start: Entry = known ? { ...EMPTY, personId: known, step: 2 } : EMPTY;
  const [entry, setEntry] = useKept<Entry>(`ajout:${kind}:${known}`, start);
  const [done, setDone] = useState<Done | null>(null);
  // Une saisie laissée en route tout à l'heure : on le dit, elle ne surprend personne.
  const [resumed, setResumed] = useState(() => !known && begun(entry));
  const set = (patch: Partial<Entry>) => { if (patch.step !== undefined) setResumed(false); setEntry({ ...entry, ...patch }); };
  const sheet = useLoad<PersonSheet>(entry.personId ? sheetPath(entry.personId) : null);
  const person = entry.personId ? sheet.data?.personne ?? null : null;
  const grant = kind === "inscription" ? sheet.data?.demandes.find(pending) ?? null : null;
  const who = person ? fullName(person) : entry.personId ? "" : `${entry.draft.prenom} ${entry.draft.nom}`.trim();
  const title = kind === "inscription" ? "Inscrire un étudiant" : "Enregistrer une demande de bourse";
  const listPath = pathForView(kind === "inscription" ? "Étudiants" : "Demandes de bourse");
  const steps = STEPS[kind];
  const restart = () => { setDone(null); setResumed(false); setEntry(EMPTY); if (known) navigateTo(window.location.pathname); };
  // Une personne déjà connue a déjà son identité et sa famille : on passe tout droit aux études.
  const back = entry.step === 2 && entry.personId ? 0 : entry.step - 1;
  // Chaque étape commence en haut de l'écran.
  const place = done ? "fin" : String(entry.step);
  useEffect(() => { document.querySelector(".content-area")?.scrollTo({ top: 0 }); }, [place]);
  if (done) return <DoneScreen kind={kind} done={done} user={user} onAgain={restart} onChanged={onChanged} />;
  return (
    <div className="content-scroll sheet guided">
      <BackButton to={listPath} onBack={entry.step > 0 && !(known && entry.step === 2) ? () => set({ step: back }) : undefined} />
      <h1 className="entry-title">{title}</h1>
      <ol className="stepper" aria-label="Étapes">
        {steps.map((label, index) => (
          <li key={label} className={index < entry.step ? "done" : index === entry.step ? "now" : undefined} aria-current={index === entry.step ? "step" : undefined}>
            <button type="button" disabled={index >= entry.step || (index === 1 && Boolean(entry.personId))} onClick={() => set({ step: index })}><i aria-hidden="true">{index < entry.step ? <Check size={15} strokeWidth={3} /> : index + 1}</i><span>{label}</span></button>
          </li>
        ))}
      </ol>
      {resumed && who && <p className="notice"><span>Vous aviez commencé avec {who}.</span><button type="button" className="secondary-button" onClick={restart}>Ajouter quelqu&apos;un d&apos;autre</button></p>}
      {entry.step > 1 && (
        <p className="entry-who"><UserRound size={18} aria-hidden="true" /> <strong>{who || "…"}</strong>{person?.matricule && <small>{person.matricule}</small>}</p>
      )}
      {entry.personId && sheet.error && !person ? (
        <><p className="notice warn">{sheet.error}</p><div className="form-actions"><button type="button" className="secondary-button" onClick={restart}>Recommencer</button></div></>
      ) : entry.personId && !person ? <LoadingBlock lines={5} />
        : entry.step === 0 ? <WhoStep kind={kind} entry={entry} person={person} set={set} />
        : entry.step === 1 ? <FamilyStep entry={entry} set={set} />
        : entry.step === 2 ? (kind === "inscription"
          ? <StudiesStep entry={entry} sheet={sheet.data} grant={grant} user={user} set={set} onBack={() => set({ step: back })} />
          : <RequestStep entry={entry} sheet={sheet.data} set={set} onBack={() => set({ step: back })} />)
        : <PiecesStep kind={kind} canOffer={kind === "demande" && hasAccess(user, "tuition-adjustments", "edit")} entry={entry} person={person} grant={entry.useGrant ? grant : null} set={set} onBack={() => set({ step: 2 })} onSaved={(result) => { setEntry(known ? start : EMPTY); setDone(result); onChanged(); }} />}
    </div>
  );
}

/** Le bas de chaque étape : revenir, ou continuer. */
function StepActions({ onBack, label = "Continuer", busy, disabled, children }: { onBack?: () => void; label?: string; busy?: boolean; disabled?: boolean; children?: ReactNode }) {
  return (
    <div className="entry-actions">
      {onBack ? <button type="button" className="secondary-button" onClick={onBack}>Étape d&apos;avant</button> : <span />}
      {children}
      <button className="primary-button compact" disabled={busy || disabled}>{busy ? "Enregistrement…" : label}{!busy && label === "Continuer" && <ChevronRight size={18} aria-hidden="true" />}</button>
    </div>
  );
}

// ---------- 1. Qui ? ----------

function WhoStep({ kind, entry, person, set }: { kind: Kind; entry: Entry; person: Person | null; set: (patch: Partial<Entry>) => void }) {
  const [known, setKnown] = useState(Boolean(entry.personId));
  const [similar, setSimilar] = useState<{ key: string; list: Similar[] }>({ key: "", list: [] });
  const [asked, setAsked] = useState(false);
  const [checking, setChecking] = useState(false);
  const { draft } = entry;
  const key = nameKey(draft);
  const complete = draft.nom.trim().length > 1 && draft.prenom.trim().length > 1;
  useEffect(() => {
    if (known || !complete) return;
    let active = true;
    const timer = window.setTimeout(() => void similarPeople(draft).then((list) => { if (active) setSimilar({ key, list }); }).catch(() => undefined), 450);
    return () => { active = false; window.clearTimeout(timer); };
    // La date et le téléphone affinent la comparaison.
  }, [known, complete, key, draft]);
  const twins = similar.key === key && entry.notSame !== key ? similar.list : [];
  const next = (event: FormEvent) => {
    event.preventDefault();
    if (person) return set({ step: 2 });
    if (twins.length) return setAsked(true);
    if (entry.notSame === key || similar.key === key) return set({ step: 1 });
    // Tapé trop vite pour la vérification : on la fait avant de continuer.
    setChecking(true);
    void similarPeople(draft).catch(() => []).then((list) => {
      setChecking(false);
      setSimilar({ key, list });
      if (list.length) setAsked(true);
      else set({ step: 1 });
    });
  };
  const pick = (id: string) => set({ personId: id, step: 2, classId: "auto" });
  return (
    <form className="entity-form entry-card" onSubmit={next}>
      <div className="segmented-options" role="radiogroup" aria-label="Qui est-ce ?">
        <button type="button" role="radio" aria-checked={!known} className="segmented-option" onClick={() => { setKnown(false); if (entry.personId) set({ personId: "" }); }}>Nouvelle personne</button>
        <button type="button" role="radio" aria-checked={known} className="segmented-option" onClick={() => setKnown(true)}>{kind === "inscription" ? "Déjà boursier" : "Déjà connue de l'école"}</button>
      </div>
      {known ? (
        person
          ? <><div className="pick-chosen"><span><strong>{fullName(person)}</strong><small>{[person.matricule, phoneText(person.telephone)].filter(Boolean).join(" · ") || "Aucun autre renseignement"}</small></span><button type="button" className="link-button" onClick={() => set({ personId: "" })}>Changer</button></div><StepActions /></>
          : <KnownSearch kind={kind} onPick={pick} />
      ) : (
        <>
          <IdentityFields autoFocus draft={draft} onChange={(patch) => set({ draft: { ...draft, ...patch } })} />
          {twins.length > 0 && (
            <div className={asked ? "twins asked" : "twins"} role="alert">
              <p><strong>{twins.length > 1 ? "Des personnes de ce nom sont déjà connues." : "Une personne de ce nom est déjà connue."}</strong> Est-ce la même ?</p>
              <ul>
                {twins.map((item) => (
                  <li key={item.id}>
                    <span><strong>{item.nom} {item.prenom}</strong><small>{[item.matricule, item.dateNaissance ? `naissance le ${formatDate(item.dateNaissance)}` : null, phoneText(item.telephone)].filter(Boolean).join(" · ") || "Aucun autre renseignement"}</small></span>
                    <button type="button" className="secondary-button" onClick={() => { setKnown(true); pick(item.id); }}>Oui, c&apos;est la même</button>
                  </li>
                ))}
              </ul>
              <button type="button" className="link-button" onClick={() => { setAsked(false); set({ notSame: key, ...(asked ? { step: 1 } : {}) }); }}>Non, c&apos;est quelqu&apos;un d&apos;autre</button>
            </div>
          )}
          <StepActions busy={checking} />
        </>
      )}
    </form>
  );
}

type Found = { id: string; name: string; detail: string };

// Chercher quelqu'un que l'école connaît ; ceux dont la bourse est accordée attendent en tête.
function KnownSearch({ kind, onPick }: { kind: Kind; onPick: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [waiting, setWaiting] = useState<Found[]>([]);
  const [found, setFound] = useState<{ query: string; list: Found[] }>({ query: "", list: [] });
  const typed = query.trim();
  useEffect(() => {
    if (kind !== "inscription") return;
    let active = true;
    void apiFetch<ApplicationPage>("/demandes-bourse?statut=ACCEPTEE&page=1&limit=100")
      .then((page) => {
        if (active) setWaiting(page.data.flatMap((item) => (item.personne && !item.inscriptions?.length ? [{ id: item.id, name: personName(item.personne), detail: `Bourse accordée · ${item.filiereSouhaitee}` }] : [])));
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [kind]);
  useEffect(() => {
    if (typed.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void apiFetch<PersonPage>(`/personnes?page=1&limit=8&q=${encodeURIComponent(typed)}`)
        .then((page) => { if (active) setFound({ query: typed, list: page.data.map((item) => ({ id: item.id, name: personName(item), detail: [item.matricule, phoneText(item.telephone)].filter(Boolean).join(" · ") })) }); })
        .catch(() => { if (active) setFound({ query: typed, list: [] }); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [typed]);
  const list = typed.length < 2 ? waiting : found.query === typed ? found.list : null;
  return (
    <div className="pick">
      <SearchBox autoFocus value={query} onChange={setQuery} placeholder="Nom, matricule ou téléphone" near={found.query === typed && searchIn(found.list, typed, (item) => [item.name, item.detail]).near} />
      {typed.length < 2 && <p className="quiet-note">{waiting.length ? `${waiting.length > 1 ? `${waiting.length} personnes ont une bourse accordée et attendent` : "Une personne a une bourse accordée et attend"} leur inscription :`.replace("attend leur", "attend son") : "Tapez le nom de la personne."}</p>}
      <ul className="pick-results">
        {(list ?? []).map((item) => <li key={item.id}><button type="button" onClick={() => onPick(item.id)}><span><strong>{item.name}</strong><small>{item.detail}</small></span><ChevronRight size={18} aria-hidden="true" /></button></li>)}
        {typed.length > 1 && !list && <li className="pick-empty">Recherche…</li>}
        {typed.length > 1 && list && !list.length && <li className="pick-empty">Personne ne ressemble à « {typed} ». Choisissez « Nouvelle personne ».</li>}
      </ul>
    </div>
  );
}

// ---------- 2. Famille et photo ----------

function FamilyStep({ entry, set }: { entry: Entry; set: (patch: Partial<Entry>) => void }) {
  return (
    <form className="entity-form entry-card" onSubmit={(event) => { event.preventDefault(); set({ step: 2 }); }}>
      <p className="quiet-note">Tout est facultatif : ce qui manque pourra être ajouté plus tard sur sa fiche.</p>
      <FamilyFields draft={entry.draft} onChange={(patch) => set({ draft: { ...entry.draft, ...patch } })} />
      <PhotoField value={entry.photo} onChange={(photo) => set({ photo })} />
      <StepActions onBack={() => set({ step: 0 })} />
    </form>
  );
}

// ---------- 3. Études ----------

type ClassChoice = { id: string; nom: string; troncCommun: boolean; effectif: number; capacite: number | null; cours: number; complete: boolean; conseillee: boolean };
const seats = (item: ClassChoice) => (item.complete ? "Complète" : `${item.effectif} étudiant${item.effectif > 1 ? "s" : ""}${item.capacite ? ` sur ${item.capacite} places` : ""}`);

/** Le niveau et la filière proposés d'office quand une bourse est accordée. */
function grantStudies(grant: SheetApplication | null, levels: Array<{ code: string }>, programs: Array<{ id: string; nom: string }>) {
  if (!grant) return { level: "", programId: "" };
  return {
    level: levels.find((item) => item.code === (grant.niveauDemande === "DEUXIEME_ANNEE" ? "L2" : "L1"))?.code ?? "",
    programId: programs.find((item) => item.nom === grant.filiereSouhaitee)?.id ?? "",
  };
}

function StudiesStep({ entry, sheet, grant, user, set, onBack }: { entry: Entry; sheet: PersonSheet | null; grant: SheetApplication | null; user: User | null; set: (patch: Partial<Entry>) => void; onBack: () => void }) {
  const { ready, levels, programs } = useSchoolChoices();
  const years = useLoad<AcademicYear[]>("/academique/annees");
  const [choosing, setChoosing] = useState(false);
  const [opening, setOpening] = useState(false);
  const action = useAction();
  const open = (years.data ?? []).filter((item) => item.statut !== "CLOTUREE");
  const year = entry.year || currentYear(open)?.libelle || "";
  const suggested = grantStudies(entry.useGrant ? grant : null, levels, programs);
  const level = entry.level || suggested.level;
  const programId = entry.programId || suggested.programId;
  const program = programs.find((item) => item.id === programId);
  const classesPath = year && level && programId ? `/inscriptions/classes?anneeScolaire=${encodeURIComponent(year)}&niveau=${level}&filiereId=${programId}` : null;
  const classes = useLoad<ClassChoice[]>(classesPath);
  const already = sheet?.inscriptions.find((item) => item.annee === year && !left(item));
  const list = classes.data ?? [];
  const best = list.find((item) => item.conseillee) ?? null;
  const chosen = list.find((item) => item.id === entry.classId) ?? best;
  const canCreate = hasAccess(user, "academics", "edit");
  const createClass = () => void action.run(async () => {
    const target = open.find((item) => item.libelle === year);
    if (!target) return;
    await send("/academique/classes", "POST", { anneeAcademiqueId: target.id, filiereId: programId, niveau: level, groupe: list.length ? "B" : "A" }, true);
    toast("Classe créée.");
    classes.reload();
  });
  const next = (event: FormEvent) => {
    event.preventDefault();
    if (!level) return action.setError("Choisissez le niveau.");
    if (!programId) return action.setError("Choisissez la filière.");
    if (!year) return action.setError("Aucune année scolaire n'est ouverte.");
    set({ step: 3, year, level, programId, feeId: "", ...(level === entry.level ? {} : { pieces: [], spares: [], pay: "PLUS_TARD", amount: "" }) });
  };
  if (!ready || !years.data) return years.error ? <p className="form-error">{years.error}</p> : <LoadingBlock lines={6} />;
  if (already)
    return (
      <div className="entry-card entity-form">
        <p className="notice warn">{fullName(sheet?.personne)} est déjà dans la liste des étudiants pour {year} ({already.classe?.nom ?? `${already.niveau} ${already.filiere}`}).</p>
        {open.length > 1 && <PillChoice label="Inscrire pour une autre année ?" value={year} onChange={(value) => set({ year: value })} choices={open.map((item) => ({ value: item.libelle, label: item.libelle }))} />}
        <div className="entry-actions"><button type="button" className="secondary-button" onClick={onBack}>Étape d&apos;avant</button><button type="button" className="primary-button compact" onClick={() => navigateTo(pathForStudent(sheet!.personne.id))}>Ouvrir sa fiche</button></div>
      </div>
    );
  return (
    <>
    <form className="entity-form entry-card" onSubmit={next}>
      {grant && (
        <label className="check-line"><input type="checkbox" checked={entry.useGrant} onChange={(event) => set({ useGrant: event.target.checked })} /><span>Avec sa bourse : {grant.typeBourse?.nom ?? "bourse accordée"}<small>La réduction est appliquée toute seule.</small></span></label>
      )}
      {open.length > 1 ? <PillChoice label="Année" value={year} onChange={(value) => set({ year: value, classId: "auto" })} choices={open.map((item) => ({ value: item.libelle, label: item.libelle }))} /> : year && <p className="quiet-note">Pour l&apos;année {year}.</p>}
      {!open.length && <p className="notice warn">{canCreate ? <>Aucune année scolaire n&apos;est ouverte. <button type="button" className="link-button" onClick={() => setOpening(true)}>Ouvrir une année</button></> : "Aucune année scolaire n'est ouverte : le responsable des études doit l'ouvrir."}</p>}
      <PillChoice label="Niveau" value={level} onChange={(value) => set({ level: value, classId: "auto", pieces: [], spares: [], feeId: "", pay: "PLUS_TARD", amount: "" })} choices={levels.map((item) => ({ value: item.code, label: item.code, detail: item.libelle }))} />
      <ProgramPicker label="Filière" value={programId} onChange={(value) => set({ programId: value, classId: "auto" })} programs={programs} />
      {grant && entry.useGrant && !suggested.programId && !entry.programId && <p className="quiet-note">Filière demandée : « {grant.filiereSouhaitee} ». Choisissez celle qui correspond.</p>}
      {classesPath && (
        <div className="field">
          <span className="field-label">Classe</span>
          {classes.error ? <p className="quiet-note">La classe sera choisie toute seule à l&apos;enregistrement.</p> : !classes.data ? <div className="auto-choice"><LoadingBlock compact lines={2} /></div> : chosen && !choosing ? (
            <p className="auto-choice"><Check size={18} aria-hidden="true" /><span><strong>{chosen.nom}</strong><small>{chosen.id === best?.id ? "Choisie toute seule" : "Choisie par vous"} · {seats(chosen)}</small></span>{list.length > 1 && <button type="button" className="link-button" onClick={() => setChoosing(true)}>Changer</button>}</p>
          ) : list.length && choosing ? (
            <div className="choice-lines" role="radiogroup" aria-label="Classe">
              {list.map((item) => <button key={item.id} type="button" role="radio" aria-checked={chosen?.id === item.id} disabled={item.complete} onClick={() => { set({ classId: item.id }); setChoosing(false); }}><i aria-hidden="true" /><span><strong>{item.nom}</strong><small>{seats(item)}{item.troncCommun ? " · cours communs à plusieurs filières" : ""}</small></span></button>)}
            </div>
          ) : (
            <div className="notice warn">
              {list.length ? `Toutes les classes ${de(program?.nom ?? "cette filière")} en ${level} sont complètes.` : `La classe ${de(program?.nom ?? "cette filière")} en ${level} n'existe pas encore.`} {canCreate ? <button type="button" className="secondary-button" disabled={action.busy} onClick={createClass}>{list.length ? "Créer une deuxième classe" : "Créer la classe"}</button> : "Vous pouvez continuer : il faudra le mettre en classe plus tard."}
            </div>
          )}
        </div>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <StepActions onBack={onBack} />
    </form>
    {opening && <YearModal known={years.data} onClose={() => setOpening(false)} onSaved={years.reload} />}
    </>
  );
}

// ---------- 3 bis. Ce que demande le candidat ----------

function RequestStep({ entry, sheet, set, onBack }: { entry: Entry; sheet: PersonSheet | null; set: (patch: Partial<Entry>) => void; onBack: () => void }) {
  const { ready, programs } = useSchoolChoices();
  const action = useAction();
  const running = sheet?.demandes.find((item) => !["REFUSEE", "ACCEPTEE"].includes(item.statut) || pending(item));
  const next = (event: FormEvent) => {
    event.preventDefault();
    if (!entry.programId) return action.setError("Choisissez la filière souhaitée.");
    set({ step: 3 });
  };
  if (!ready) return <LoadingBlock lines={6} />;
  return (
    <form className="entity-form entry-card" onSubmit={next}>
      {running && <p className="notice warn">Cette personne a déjà une demande en cours, du {formatDate(running.dateDepot)}. <button type="button" className="link-button" onClick={() => navigateTo(pathForStudent(sheet!.personne.id))}>Ouvrir sa fiche</button></p>}
      <PillChoice label="Année demandée" value={entry.request} onChange={(request) => set({ request, pieces: [], spares: [], feeId: "", pay: "PLUS_TARD", amount: "" })} choices={[{ value: "PREMIERE_ANNEE", label: "1re année" }, { value: "DEUXIEME_ANNEE", label: "2e année" }]} />
      <ProgramPicker label="Filière souhaitée" value={entry.programId} onChange={(programId) => set({ programId, ...(programs.find((item) => item.id === programId)?.nom === entry.second ? { second: "" } : {}) })} programs={programs} />
      <div className="form-grid">
        <label>Deuxième choix (facultatif)
          <select value={entry.second} onChange={(event) => set({ second: event.target.value })}>
            <option value="">Aucun</option>
            {programs.filter((item) => item.id !== entry.programId).map((item) => <option key={item.id} value={item.nom}>{item.nom}</option>)}
          </select>
        </label>
        <label>École d&apos;avant (facultatif)<input value={entry.school} onChange={(event) => set({ school: event.target.value })} /></label>
      </div>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <StepActions onBack={onBack} />
    </form>
  );
}

// ---------- 4. Pièces et paiement ----------

const SCOPES = (rank: number) => (rank <= 1 ? "PREMIERE_ANNEE" : rank === 2 ? "DEUXIEME_ANNEE" : "DEUXIEME_ANNEE_PLUS");

function PiecesStep({ kind, canOffer, entry, person, grant, set, onBack, onSaved }: { kind: Kind; canOffer: boolean; entry: Entry; person: Person | null; grant: SheetApplication | null; set: (patch: Partial<Entry>) => void; onBack: () => void; onSaved: (done: Done) => void }) {
  const enrollment = kind === "inscription";
  const { ready, levels, programs } = useSchoolChoices();
  const rank = (levels.find((item) => item.code === entry.level) as { rang?: number } | undefined)?.rang ?? 1;
  const catalogue = useLoad<CatalogElement[]>(ready ? `/elements-requis?contexte=${enrollment ? "INSCRIPTION_DIRECTE" : "BOURSE"}&niveauApplicable=${enrollment ? SCOPES(rank) : entry.request}` : null);
  // Certaines bourses réduisent aussi les frais d'inscription.
  const types = useLoad<Array<ScholarshipType & { reductionSurInscription?: boolean }>>(grant ? "/types-bourse" : null);
  const type = types.data?.find((item) => item.id === grant?.typeBourse?.id);
  const reduction = type?.reductionSurInscription ? Number(type.tauxReduction ?? 0) : 0;
  const action = useAction();
  const list = catalogue.data ?? [];
  const pieces = list.filter((item) => item.montantAttendu === null || item.montantAttendu === undefined);
  const fees = list.filter((item) => Number(item.montantAttendu) > 0).map((item) => ({ ...item, due: Math.round(Number(item.montantAttendu) * (item.categorie === "FRAIS" ? 1 - reduction / 100 : 1) * 100) / 100 })).filter((item) => item.due > 0);
  const fee = fees.find((item) => item.id === entry.feeId) ?? fees[0];
  const program = programs.find((item) => item.id === entry.programId);
  const free = Boolean(fee) && canOffer && entry.pay === "GRATUIT";
  const paying = Boolean(fee) && (entry.pay === "TOUT" || entry.pay === "PARTIE");
  const amount = !fee || !paying ? 0 : entry.pay === "TOUT" ? fee.due : amountOf(entry.amount);
  const tooMuch = Boolean(fee) && amount > (fee?.due ?? 0);
  const toggle = (id: string) => set({ pieces: entry.pieces.includes(id) ? entry.pieces.filter((item) => item !== id) : [...entry.pieces, id], spares: entry.spares.filter((item) => item !== id) });
  const spare = (id: string) => set({ spares: [...entry.spares, id], pieces: entry.pieces.filter((item) => item !== id) });
  const name = person ? fullName(person) : `${entry.draft.prenom} ${entry.draft.nom}`.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (paying && !(amount > 0)) return action.setError("Écrivez le montant reçu, ou choisissez « Plus tard ».");
    if (tooMuch) return action.setError(`C'est trop : ces frais coûtent ${formatMoney(fee!.due)}.`);
    void action.run(async () => {
      const who = person ? { personneId: person.id } : { nouvellePersonne: Object.fromEntries(Object.entries(entry.draft).map(([field, value]) => [field, value.trim() || undefined])) };
      const preparation = {
        statuses: { ...Object.fromEntries(entry.pieces.map((id) => [id, "FOURNI"])), ...Object.fromEntries(entry.spares.map((id) => [id, "SUBSTITUE"])) },
        montant: paying ? String(amount) : "",
        typePaiement: enrollment ? "FRAIS_INSCRIPTION" : "FRAIS_DEPOT",
        modePaiement: entry.mode,
        elementId: paying || free ? fee!.id : "",
        ...(free ? { raisonGratuit: entry.why.trim() } : {}),
      };
      const saved = enrollment
        ? await send<Saved>("/inscriptions", "POST", { ...who, anneeScolaire: entry.year, niveau: entry.level, filiere: program?.nom, filiereId: program?.id, viaBourse: Boolean(grant), ...(grant ? { demandeBourseId: grant.id } : {}), classeId: entry.classId || "auto", preparation }, true)
        : await send<Saved>("/demandes-bourse", "POST", { ...who, niveauDemande: entry.request, filiereSouhaitee: program?.nom, filiereSecondaireSouhaitee: entry.second || undefined, ecoleOrigine: entry.school.trim() || undefined, preparation }, true);
      await attachPhotoAfterSave(saved.personneId ?? person?.id, entry.photo);
      const payment = saved.paiements?.[0];
      const payer = saved.personne ?? person ?? ({ id: "", nom: entry.draft.nom, prenom: entry.draft.prenom } as Person);
      onSaved({
        id: saved.id,
        name,
        offline: Boolean(saved._offline),
        free,
        personId: saved.personneId,
        classReason: saved.classement && !saved.classement.classe ? saved.classement.raison : null,
        receipt: paying && (payment || saved._offline) ? receiptOf(payment ?? { id: saved.id, _offline: true }, { person: payer, dossierId: saved.id, dossierType: enrollment ? "inscription" : "demande-bourse", dossier: `${enrollment ? "Inscription" : "Demande de bourse"} · ${program?.nom ?? ""}`, obligation: fee!.nom, montant: amount, typePaiement: preparation.typePaiement, modePaiement: entry.mode }) : null,
      });
    });
  };
  if (!ready || (!catalogue.data && !catalogue.error)) return <LoadingBlock lines={6} />;
  return (
    <form className="entity-form entry-card" onSubmit={submit}>
      {catalogue.error && <p className="notice warn">La liste des pièces n&apos;a pas pu être lue. Vous pouvez enregistrer et les cocher plus tard sur sa fiche.</p>}
      {pieces.length > 0 && (
        <div className="field">
          <span className="field-label">Touchez ce qui a été apporté</span>
          <ul className="piece-list">
            {pieces.map((piece) => {
              const isDone = entry.pieces.includes(piece.id);
              const replaced = entry.spares.includes(piece.id);
              return (
                <li key={piece.id}>
                  <button type="button" role="checkbox" aria-checked={isDone || replaced} onClick={() => toggle(piece.id)}><i aria-hidden="true">{(isDone || replaced) && <Check size={17} strokeWidth={3} />}</i><span><strong>{piece.nom}</strong>{replaced ? <small>Remplacée par : {piece.elementSubstitut?.nom}</small> : !piece.obligatoire && <small>Pas obligatoire</small>}</span></button>
                  {piece.elementSubstitutId && piece.elementSubstitut && !isDone && !replaced && <button type="button" className="link-button" onClick={() => spare(piece.id)}>A apporté : {piece.elementSubstitut.nom}</button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {fee && (
        <>
          {fees.length > 1 && <PillChoice label="Quels frais payer maintenant ?" value={fee.id} onChange={(feeId) => set({ feeId })} choices={fees.map((item) => ({ value: item.id, label: item.nom, detail: formatMoney(item.due) }))} />}
          <PillChoice label={fees.length > 1 ? "Payer" : `${fee.nom} : ${formatMoney(fee.due)}`} value={entry.pay} onChange={(pay) => set({ pay })} choices={[{ value: "TOUT", label: `Tout payer (${formatMoney(fee.due)})` }, { value: "PARTIE", label: "Payer une partie" }, { value: "PLUS_TARD", label: "Plus tard" }, ...(canOffer ? [{ value: "GRATUIT" as const, label: "Gratuit" }] : [])]} />
          {free && <label>Pourquoi ?<input required autoFocus minLength={3} maxLength={500} autoComplete="off" value={entry.why} placeholder={WHY_FREE} onChange={(event) => set({ why: event.target.value })} /></label>}
          {entry.pay === "PARTIE" && <label className="money-field"><MoneyInput autoFocus required aria-label="Montant reçu" aria-invalid={tooMuch} placeholder="Montant reçu" value={entry.amount} onChange={(amount) => set({ amount })} /><span aria-hidden="true">F</span></label>}
          {paying && <PillChoice label="Payé comment ?" value={entry.mode} onChange={(mode) => set({ mode })} choices={Object.entries(PAYMENT_MODE_LABELS).map(([value, label]) => ({ value, label }))} />}
          {reduction > 0 && <p className="quiet-note">Prix après la réduction de {reduction} % de sa bourse.</p>}
        </>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <StepActions onBack={onBack} busy={action.busy} label={enrollment ? `Inscrire ${name}` : "Enregistrer la demande"} />
    </form>
  );
}

// ---------- C'est fait ----------

function DoneScreen({ kind, done, user, onAgain, onChanged }: { kind: Kind; done: Done; user: User | null; onAgain: () => void; onChanged: () => void }) {
  const sheet = useLoad<PersonSheet>(done.offline ? null : sheetPath(done.id));
  const [open, setOpen] = useState<"recu" | "code" | "encaisser" | "entretien" | null>(null);
  const [printing, setPrinting] = useState(false);
  const person = sheet.data?.personne;
  const file = sheet.data?.inscriptions.find((item) => item.inscriptionId === done.id);
  const application = sheet.data?.demandes.find((item) => item.id === done.id);
  const canCards = hasAccess(user, "enrollments", "edit") || hasAccess(user, "academics", "edit");
  const canCollect = hasAccess(user, "payments", "edit");
  const owed = kind === "inscription" ? file?.argent?.inscription ?? 0 : application?.frais ?? 0;
  const changed = () => { sheet.reload(); onChanged(); };
  const card = async () => {
    if (!file || !person) return;
    setPrinting(true);
    try {
      const missing = await printCards([file], person.matricule ?? person.nom);
      if (missing[0]) toast(`Pas de carte : ${missing[0].raison}.`, "error");
      changed();
    } catch (failure) {
      toast(messageOf(failure, "La carte n'a pas pu être préparée."), "error");
    } finally {
      setPrinting(false);
    }
  };
  return (
    <div className="content-scroll sheet guided">
      <section className="entry-done" role="status">
        <span className="entry-done-mark" aria-hidden="true"><Check size={34} strokeWidth={3} /></span>
        <h1>{kind === "inscription" ? `Inscription ${de(done.name)} enregistrée` : `Demande ${de(done.name)} enregistrée`}</h1>
        {done.offline ? <p>Enregistré sur cet ordinateur. Tout partira tout seul quand internet reviendra.</p>
          : kind === "demande" ? <p>{done.free ? "C'est gratuit : rien à payer. " : ""}Prochaine étape : fixer son entretien.</p>
          : file ? <p>{[file.classe ? `Classe ${file.classe.nom}` : `${file.niveau} · ${file.filiere}, sans classe pour l'instant`, person?.matricule ? `Matricule ${person.matricule}` : null].filter(Boolean).join(" · ")}</p>
          : sheet.error ? null : <LoadingBlock compact lines={1} />}
        {file && !person?.matricule && owed > 0 && <p className="quiet-note">Son matricule et sa carte arrivent dès que les frais d&apos;inscription sont payés : il reste {formatMoney(owed)}.</p>}
        {done.classReason && !file?.classe && <p className="quiet-note">Pas encore de classe : {done.classReason}.</p>}
      </section>
      <div className="next-tiles">
        {done.receipt && <button type="button" className="next-tile" onClick={() => setOpen("recu")}><ReceiptText size={24} aria-hidden="true" /><strong>Imprimer son reçu</strong></button>}
        {owed > 0 && canCollect && !done.offline && <button type="button" className="next-tile" onClick={() => setOpen("encaisser")}><Wallet size={24} aria-hidden="true" /><strong>Encaisser</strong><small>Reste {formatMoney(owed)}</small></button>}
        {file && person?.matricule && canCards && <button type="button" className="next-tile" disabled={printing} onClick={() => void card()}><IdCard size={24} aria-hidden="true" /><strong>{file.carte ? "Réimprimer sa carte" : "Imprimer sa carte"}</strong></button>}
        {file && person?.matricule && (hasAccess(user, "enrollments", "edit") || hasAccess(user, "people", "edit")) && <button type="button" className="next-tile" onClick={() => setOpen("code")}><KeyRound size={24} aria-hidden="true" /><strong>Donner son code</strong><small>Pour l&apos;application</small></button>}
        {application && !application.dateEntretien && hasAccess(user, "scholarships", "edit") && <button type="button" className="next-tile" onClick={() => setOpen("entretien")}><Check size={24} aria-hidden="true" /><strong>Fixer son entretien</strong></button>}
        {(person || (done.offline && done.personId && canOpenSheet(user))) && <button type="button" className="next-tile" onClick={() => navigateTo(pathForStudent(person?.id ?? done.personId!))}><UserRound size={24} aria-hidden="true" /><strong>Ouvrir sa fiche</strong></button>}
      </div>
      <div className="entry-again"><button type="button" className="secondary-button" onClick={onAgain}><UserPlus size={18} aria-hidden="true" /> {kind === "inscription" ? "Inscrire un autre étudiant" : "Enregistrer une autre demande"}</button></div>
      {open === "recu" && done.receipt && <PaymentReceipt payment={person ? { ...done.receipt, personne: person } : done.receipt} onClose={() => setOpen(null)} />}
      {open === "encaisser" && person && <CollectModal user={user} personId={person.id} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "code" && person && <AccessCodeModal person={person} onClose={() => setOpen(null)} onChanged={changed} />}
      {open === "entretien" && person && application && <InterviewModal person={person} application={application} onClose={() => setOpen(null)} onSaved={changed} />}
    </div>
  );
}
