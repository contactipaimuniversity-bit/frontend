"use client";

import { FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { Copy, Printer } from "lucide-react";
import { YearModal } from "@/components/academic-structure-page";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { Birth, BirthModal, birthGap } from "@/components/person-fields";
import { PersonPhotoCard } from "@/components/student-photo";
import { FormActions, LoadingBlock, Modal, PillChoice, messageOf, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { AccountState, IssuedCode, accessState, closeAccess, copyAccess, giveCodes, issueCode, printAccessSlip, studentAppAddress } from "@/lib/access-codes";
import { MissingCard, printStudentCards } from "@/lib/cards";
import { enrollmentCertificate, scholarshipCertificate, schoolCertificate } from "@/lib/certificates";
import type { AcademicYear } from "@/lib/school";
import { SheetApplication, SheetEnrollment, StudentRow, left } from "@/lib/students";
import { Person, User, formatDate, formatMoney, fullName } from "@/lib/types";
import { de, fileSlug } from "@/lib/words";

// Les fenêtres de l'étudiant : elles s'ouvrent par-dessus l'écran où l'on est,
// disent ce qui va se passer et finissent la tâche sans envoyer ailleurs.

type Level = { code: string; libelle: string; actif?: boolean };
type Program = { id: string; code: string; nom: string; actif: boolean; troncCommun?: boolean; pole?: { nom: string } | null };

/** Les niveaux et les filières que l'école propose aujourd'hui. */
export function useSchoolChoices() {
  const levels = useLoad<Level[]>("/academique/niveaux");
  const programs = useLoad<Program[]>("/academique/filieres");
  return {
    ready: Boolean(levels.data && programs.data),
    levels: (levels.data ?? []).filter((item) => item.actif !== false),
    programs: (programs.data ?? []).filter((item) => item.actif && !item.troncCommun),
  };
}

/** La filière : à toucher quand il y en a peu, à dérouler quand il y en a beaucoup. */
export function ProgramPicker({ label, value, onChange, programs }: { label: string; value: string; onChange: (id: string) => void; programs: Program[] }) {
  const poleOf = (item: Program) => item.pole?.nom ?? "Autres filières";
  const poles = [...new Set(programs.map(poleOf))];
  if (!programs.length) return <div className="field"><span className="field-label">{label}</span><p className="quiet-note">Aucune filière n&apos;est encore enregistrée.</p></div>;
  if (programs.length <= 8) return <PillChoice label={label} value={value} onChange={onChange} choices={programs.map((item) => ({ value: item.id, label: item.nom }))} />;
  return (
    <label>{label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>Choisir la filière</option>
        {poles.length > 1
          ? poles.map((pole) => <optgroup key={pole} label={pole}>{programs.filter((item) => poleOf(item) === pole).map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}</optgroup>)
          : programs.map((item) => <option key={item.id} value={item.id}>{item.nom}</option>)}
      </select>
    </label>
  );
}

// ---------- Cartes ----------

/** Imprime les cartes et dit, pour ceux qui n'en ont pas, pourquoi. */
export async function printCards(rows: Array<{ inscriptionId: string }>, name: string, renew = false): Promise<MissingCard[]> {
  const { missing } = await printStudentCards(rows.map((row) => row.inscriptionId), {
    renouveler: renew,
    fileName: `cartes-${fileSlug(name) || "etudiants"}.pdf`,
    libelle: (card) => `${card.personne.nom} ${card.personne.prenom}`,
  });
  return missing;
}

/** Ceux qui n'ont pas eu leur carte, avec la raison et le bouton pour ouvrir leur fiche. */
export function MissingCardsModal({ missing, onOpen, onClose }: { missing: MissingCard[]; onOpen: (inscriptionId: string) => void; onClose: () => void }) {
  return (
    <Modal title={missing.length > 1 ? `${missing.length} étudiants n'ont pas eu leur carte` : "Un étudiant n'a pas eu sa carte"} onClose={onClose}>
      <ul className="reason-list">
        {missing.map((item) => (
          <li key={item.inscriptionId}>
            <span><strong>{item.nom}</strong><small>{item.raison[0].toUpperCase() + item.raison.slice(1)}</small></span>
            <button type="button" className="secondary-button" onClick={() => onOpen(item.inscriptionId)}>Ouvrir sa fiche</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

// ---------- Codes d'accès ----------

/** Donne son code à un étudiant : créé tout de suite s'il n'en a pas, sinon on demande d'abord. */
export function AccessCodeModal({ person, onClose, onChanged }: { person: Person; onClose: () => void; onChanged: () => void }) {
  const [state, setState] = useState<AccountState | null>(null);
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const action = useAction();
  const started = useRef(false);
  const create = () => action.run(async () => {
    const result = await issueCode(person.id);
    setIssued(result);
    onChanged();
  });
  const open = useEffectEvent(() => action.run(async () => {
    const current = await accessState(person.id);
    setState(current);
    // Rien à remplacer : on ne demande pas ce qui est évident.
    if (current.etat === "AUCUN" || (current.etat === "EN_ATTENTE" && !current.codeEnCours)) await create();
  }));
  useEffect(() => {
    // Une seule fois : chaque appel crée un vrai code.
    if (started.current) return;
    started.current = true;
    void open();
  }, []);
  const close = async () => {
    if (!(await askConfirm({ title: "Fermer son accès ?", message: `${person.prenom} ne pourra plus ouvrir l'application. Un nouveau code suffira pour rouvrir l'accès.`, confirmLabel: "Fermer l'accès", danger: true }))) return;
    void action.run(async () => { setState(await closeAccess(person.id)); setIssued(null); onChanged(); toast("Accès fermé."); });
  };
  return (
    <Modal title={`Code d'accès ${de(person.prenom)}`} onClose={onClose}>
      {issued ? (
        <div className="access-code">
          <p>Avec ce code, {person.prenom} ouvre l&apos;application étudiant sur son téléphone.</p>
          <strong className="access-code-value">{issued.codeActivation}</strong>
          <dl className="facts">
            <div><dt>Adresse à ouvrir</dt><dd>{studentAppAddress()}</dd></div>
            <div><dt>Son matricule</dt><dd>{issued.matricule}</dd></div>
            {issued.codeExpireLe && <div><dt>Le code marche jusqu&apos;au</dt><dd>{formatDate(issued.codeExpireLe)}</dd></div>}
          </dl>
          <p className="notice warn">Ce code ne sera plus affiché : imprimez ou copiez-le maintenant.</p>
          <div className="form-actions">
            <button type="button" className="secondary-button" onClick={() => void copyAccess(issued)}><Copy size={17} aria-hidden="true" /> Copier</button>
            <button type="button" className="primary-button compact" onClick={() => void action.run(() => printAccessSlip(issued))}><Printer size={17} aria-hidden="true" /> Imprimer sa fiche</button>
          </div>
        </div>
      ) : !state || action.busy ? (action.error ? null : <LoadingBlock lines={4} />) : (
        <div className="access-code">
          {state.etat === "ACTIF" ? (
            <p>{person.prenom} utilise déjà l&apos;application{state.derniereConnexion ? ` (dernière visite le ${formatDate(state.derniereConnexion)})` : ""}. Mot de passe oublié ? Donnez un nouveau code.</p>
          ) : state.etat === "DESACTIVE" ? (
            <p>Son accès a été fermé{state.desactiveLe ? ` le ${formatDate(state.desactiveLe)}` : ""}. Un nouveau code le rouvre.</p>
          ) : (
            <p>Un code lui a déjà été donné{state.codeCreeLe ? ` le ${formatDate(state.codeCreeLe)}` : ""}{state.codeCreeParNom ? ` par ${state.codeCreeParNom}` : ""}. Il marche jusqu&apos;au {state.codeExpireLe ? formatDate(state.codeExpireLe) : "—"}. Code perdu ? Donnez-en un nouveau : l&apos;ancien ne marchera plus.</p>
          )}
          <div className="form-actions">
            {(state.etat === "ACTIF" || state.etat === "EN_ATTENTE") && <button type="button" className="link-button danger" onClick={() => void close()}>Fermer son accès</button>}
            <button type="button" className="primary-button compact" onClick={() => void create()}>Donner un nouveau code</button>
          </div>
        </div>
      )}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
    </Modal>
  );
}

/** Des codes pour plusieurs étudiants d'un coup, avec les fiches à découper. */
export function GiveCodesModal({ rows: asked, name, onClose, onDone }: { rows: StudentRow[]; name: string; onClose: () => void; onDone: () => void }) {
  // Sans matricule, pas encore de code ; ceux qui utilisent déjà l'application gardent leur mot de passe.
  const rows = asked.filter((row) => row.matricule && row.acces !== "ACTIF");
  const using = asked.filter((row) => row.acces === "ACTIF").length;
  const waiting = asked.length - rows.length - using;
  const withCode = rows.filter((row) => row.acces === "CODE_REMIS").length;
  const [days, setDays] = useState("30");
  const [replace, setReplace] = useState(false);
  const [done, setDone] = useState(0);
  // Connexion coupée en route : ceux qui attendent encore leur code.
  const [left, setLeft] = useState<string[] | null>(null);
  const action = useAction();
  // Tous en ont déjà un : ouvrir cette fenêtre, c'est en vouloir de nouveaux (fiches perdues).
  const again = withCode > 0 && withCode === rows.length;
  const ids = left ?? rows.filter((row) => replace || again || row.acces !== "CODE_REMIS").map((row) => row.personneId);
  const close = () => { if (left) onDone(); onClose(); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      const result = await giveCodes(ids, { days: Number(days), replace: replace || again, name }, setDone);
      if (result.left.length) {
        setLeft(result.left);
        action.setError(`${result.given} ${result.given > 1 ? "codes sont prêts" : "code est prêt"} à imprimer, il en manque ${result.left.length}. ${result.failure}`);
        return;
      }
      const rest = [result.active ? `${result.active} ${result.active > 1 ? "utilisent" : "utilise"} déjà l'application` : "", result.kept ? `${result.kept} ${result.kept > 1 ? "gardent leur" : "garde son"} code` : ""].filter(Boolean).join(", ");
      toast(result.given ? `${result.given} ${result.given > 1 ? "codes prêts" : "code prêt"} à imprimer${rest ? ` (${rest})` : ""}.` : `Aucun nouveau code : ${rest || "personne n'en a besoin"}.`, result.given ? "success" : "info");
      onDone();
      onClose();
    });
  };
  return (
    <Modal title={ids.length > 1 ? `Donner un code à ${ids.length} étudiants` : "Donner un code d'accès"} onClose={close}>
      <form className="entity-form" onSubmit={submit}>
        {waiting > 0 && !left && <p className="notice warn">{waiting > 1 ? `${waiting} étudiants n'ont pas encore de matricule. Ils auront leur code quand leurs frais d'inscription seront payés.` : "Un étudiant n'a pas encore de matricule. Son code viendra quand ses frais d'inscription seront payés."}</p>}
        {again && !left && <p className="notice">{withCode > 1 ? "Tous ont déjà reçu un code." : "Un code a déjà été donné."} Fiches perdues ? Créez de nouveaux codes : les anciens ne marcheront plus.</p>}
        <p className="quiet-note">Vous obtenez une feuille à découper : une fiche par étudiant, avec son matricule et son code. Il la suit pour ouvrir l&apos;application sur son téléphone.</p>
        <PillChoice label="Le code marche pendant" value={days} onChange={setDays} choices={[{ value: "7", label: "1 semaine" }, { value: "30", label: "1 mois" }, { value: "90", label: "3 mois" }]} />
        {withCode > 0 && !again && !left && <label className="check-line"><input type="checkbox" checked={replace} onChange={(event) => setReplace(event.target.checked)} /><span>Changer aussi le code de {withCode > 1 ? `ceux qui en ont déjà un (${withCode})` : "celui qui en a déjà un"}<small>L&apos;ancien code ne marchera plus.</small></span></label>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} disabled={!ids.length} busyLabel={ids.length > 8 ? `${done} sur ${ids.length}…` : "Création…"} label={left ? "Créer les codes qui manquent" : "Créer et imprimer les codes"} onCancel={close} />
      </form>
    </Modal>
  );
}

// ---------- Certificats ----------

/** Les certificats d'un étudiant : ceux qu'on peut imprimer, et pour les autres ce qui manque. */
export function CertificatesModal({ person: found, enrollment, applications, user, onCollect, onPlace, onChanged, onClose }: { person: Person; enrollment?: SheetEnrollment; applications: SheetApplication[]; user: User | null; onCollect?: () => void; onPlace?: () => void; onChanged?: () => void; onClose: () => void }) {
  const action = useAction();
  const [birth, setBirth] = useState<Birth | null>(null);
  const [writing, setWriting] = useState(false);
  const person = birth ? { ...found, ...birth } : found;
  const [printed, setPrinted] = useState("");
  const accepted = applications.find((item) => item.statut === "ACCEPTEE" && item.typeBourse);
  const paid = enrollment ? !enrollment.manqueMatricule.some((text) => text.includes("frais")) || (enrollment.argent?.inscription ?? 1) <= 0 : false;
  const lines: Array<{ key: string; title: string; text: string; print?: () => Promise<void>; fix?: { label: string; run: () => void } }> = [];
  if (enrollment) {
    lines.push(enrollment.classe
      ? { key: "scolarite", title: "Certificat de scolarité", text: `Classe ${enrollment.classe.nom}, année ${enrollment.annee}.`, print: () => schoolCertificate(person, { inscriptionId: enrollment.inscriptionId, annee: enrollment.annee, niveau: enrollment.niveau, filiere: enrollment.filiere, classe: enrollment.classe!.nom }) }
      : { key: "scolarite", title: "Certificat de scolarité", text: "Pas encore de classe : c'est ce qu'il faut faire d'abord.", fix: onPlace && { label: "Mettre en classe", run: onPlace } });
    lines.push(paid
      ? { key: "inscription", title: "Certificat d'inscription", text: `Ses frais d'inscription ${enrollment.annee} sont payés.`, print: () => enrollmentCertificate(enrollment.inscriptionId, `${fullName(person)} · ${enrollment.filiere}`) }
      : { key: "inscription", title: "Certificat d'inscription", text: enrollment.argent?.inscription ? `Les frais d'inscription ne sont pas finis de payer : il reste ${formatMoney(enrollment.argent.inscription)}.` : "Les frais d'inscription ne sont pas finis de payer.", fix: onCollect && { label: "Encaisser", run: onCollect } });
  }
  if (accepted) lines.push({ key: "bourse", title: "Certificat de bourse", text: `Bourse accordée : ${accepted.typeBourse!.nom}.`, print: () => scholarshipCertificate(accepted.id, `${fullName(person)} · ${accepted.typeBourse!.nom}`) });
  const allowed = hasAccess(user, "certificates") || hasAccess(user, "enrollments") || hasAccess(user, "academics");
  const gap = allowed && lines.some((line) => line.print) ? birthGap(person) : "";
  if (writing) return <BirthModal person={person} onClose={() => setWriting(false)} onSaved={(next) => { setBirth(next); onChanged?.(); }} />;
  return (
    <Modal title={`Certificats ${de(person.prenom)}`} onClose={onClose}>
      {gap && <p className="notice warn"><span>Il manque {gap} : le certificat sortira sans.</span>{hasAccess(user, "people", "edit") && <button type="button" className="secondary-button" onClick={() => setWriting(true)}>Compléter</button>}</p>}
      <ul className="reason-list">
        {lines.map((line) => (
          <li key={line.key}>
            <span><strong>{line.title}</strong><small>{line.text}</small></span>
            {line.print && allowed && <button type="button" className={printed === line.key ? "secondary-button" : "primary-button compact"} disabled={action.busy} onClick={() => void action.run(async () => { await line.print!(); setPrinted(line.key); })}><Printer size={17} aria-hidden="true" /> {printed === line.key ? "Réimprimer" : "Imprimer"}</button>}
            {line.fix && <button type="button" className="secondary-button" onClick={line.fix.run}>{line.fix.label}</button>}
          </li>
        ))}
        {!lines.length && <li><span><small>Aucun certificat : cette personne n&apos;est pas inscrite et n&apos;a pas de bourse acceptée.</small></span></li>}
      </ul>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
    </Modal>
  );
}

// ---------- Classe ----------

type PossibleClass = { id: string; nom: string; troncCommun: boolean; effectif: number; capacite: number | null };
type Waiting = { inscriptionId: string; nom: string; raison: string; code: "FILIERE" | "ANNEE" | "COMPLETE" | "AUCUNE_CLASSE" | "AUTRE" };
type Placed = { places: Array<{ inscriptionId: string; nom: string; classe: string }>; restants: Waiting[] };

const seats = (item: PossibleClass) => `${item.effectif} étudiant${item.effectif > 1 ? "s" : ""}${item.capacite ? ` sur ${item.capacite} places` : ""}`;

/** Met un étudiant en classe : le système choisit la bonne ; s'il ne peut pas, il dit pourquoi et propose la solution. */
export function PlaceModal({ person, enrollment, user, onChangeStudies, onLeave, onClose, onDone }: { person: Person; enrollment: SheetEnrollment; user: User | null; onChangeStudies: () => void; onLeave?: () => void; onClose: () => void; onDone: () => void }) {
  const canChoose = hasAccess(user, "academics", "edit");
  const possible = useLoad<{ classes: PossibleClass[] }>(canChoose ? `/academique/inscriptions/${enrollment.inscriptionId}/classes-possibles` : null);
  const [chosen, setChosen] = useState<string>("");
  const [reason, setReason] = useState("");
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [kept, setKept] = useState(false);
  const [opening, setOpening] = useState(false);
  const years = useLoad<AcademicYear[]>(canChoose && waiting?.code === "ANNEE" ? "/academique/annees" : null);
  const action = useAction();
  const started = useRef(false);
  const current = enrollment.classe;
  const done = (name: string) => { toast(`${person.prenom} est maintenant dans la classe ${name}.`); onDone(); onClose(); };
  const automatic = () => action.run(async () => {
    const result = await send<Placed>("/inscriptions/mise-en-classe", "POST", { inscriptionIds: [enrollment.inscriptionId] }, true);
    if (result.places[0]) done(result.places[0].classe);
    else setWaiting(result.restants[0] ?? { inscriptionId: enrollment.inscriptionId, nom: fullName(person), raison: "la mise en classe n'a pas marché", code: "AUTRE" });
  });
  const start = useEffectEvent(() => { if (!current) void automatic(); });
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, []);
  const choose = (event: FormEvent) => {
    event.preventDefault();
    const target = possible.data?.classes.find((item) => item.id === chosen);
    if (!target) return;
    void action.run(async () => {
      await send(`/academique/inscriptions/${enrollment.inscriptionId}/changer-classe`, "POST", { classeId: target.id, motif: reason.trim() || undefined }, true);
      done(target.nom);
    });
  };
  const leaveClass = async () => {
    if (!current || !(await askConfirm({ title: `Retirer ${person.prenom} de la classe ${current.nom} ?`, message: "Son inscription est gardée. Son nom disparaît de la liste d'appel jusqu'à ce qu'une autre classe soit choisie.", confirmLabel: "Retirer de la classe" }))) return;
    void action.run(async () => {
      await send(`/academique/classes/${current.id}/affectations/${enrollment.inscriptionId}`, "DELETE", undefined, true);
      toast(`${person.prenom} n'est plus dans la classe ${current.nom}.`);
      onDone();
      onClose();
      return true;
    }).then((done) => setKept(!done));
  };
  const createClass = () => action.run(async () => {
    const [years, programs] = await Promise.all([apiFetch<Array<{ id: string; libelle: string }>>("/academique/annees"), apiFetch<Program[]>("/academique/filieres")]);
    const year = years.find((item) => item.libelle === enrollment.annee);
    const program = programs.find((item) => item.nom === enrollment.filiere);
    if (!year || !program) throw new Error("L'année ou la filière de cet étudiant n'a pas été trouvée.");
    await send("/academique/classes", "POST", { anneeAcademiqueId: year.id, filiereId: program.id, niveau: enrollment.niveau, groupe: waiting?.code === "COMPLETE" ? "B" : "A" }, true);
    setWaiting(null);
    await automatic();
  });
  const others = possible.data?.classes ?? [];
  if (!current && !waiting) return <Modal title={`Mettre ${person.prenom} en classe`} onClose={onClose}>{action.error ? <p className="form-error" role="alert">{action.error}</p> : <LoadingBlock lines={3} />}</Modal>;
  return (
    <Modal title={current ? `Changer ${person.prenom} de classe` : `Mettre ${person.prenom} en classe`} onClose={onClose}>
      <form className="entity-form" onSubmit={choose}>
        {current && <p className="quiet-note">Classe actuelle : {current.nom}. Ses notes et ses absences sont gardées dans la nouvelle classe.</p>}
        {waiting && <p className="notice warn">Pas encore de classe : {waiting.raison}.</p>}
        {waiting?.code === "FILIERE" && <div className="form-actions"><button type="button" className="primary-button compact" onClick={onChangeStudies}>Choisir sa filière</button></div>}
        {(waiting?.code === "AUCUNE_CLASSE" || waiting?.code === "COMPLETE") && (canChoose
          ? <div className="form-actions"><button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void createClass()}>{waiting.code === "COMPLETE" ? "Créer une deuxième classe" : `Créer la classe ${enrollment.filiere} ${enrollment.niveau}`}</button></div>
          : <p className="quiet-note">Le responsable des études peut créer cette classe. Demandez-lui, puis revenez ici.</p>)}
        {waiting?.code === "ANNEE" && (canChoose
          ? <div className="form-actions"><button type="button" className="primary-button compact" disabled={!years.data} onClick={() => setOpening(true)}>Ouvrir l&apos;année {enrollment.annee}</button></div>
          : <p className="quiet-note">Le responsable des études doit ouvrir cette année. Demandez-lui, puis revenez ici.</p>)}
        {canChoose && others.length > 0 && (
          <>
            <div className="choice-lines" role="radiogroup" aria-label="Sa nouvelle classe">
              {others.map((item) => {
                const full = item.capacite !== null && item.effectif >= item.capacite;
                return <button key={item.id} type="button" role="radio" aria-checked={chosen === item.id} disabled={full} onClick={() => setChosen(item.id)}><i aria-hidden="true" /><span><strong>{item.nom}</strong><small>{full ? "Complète" : seats(item)}{item.troncCommun ? " · cours communs à plusieurs filières" : ""}</small></span></button>;
              })}
            </div>
            {current && <label>Pourquoi ? (facultatif)<input value={reason} maxLength={300} placeholder="Reste écrit dans son parcours" onChange={(event) => setReason(event.target.value)} /></label>}
          </>
        )}
        {canChoose && current && possible.data && !others.length && <p className="quiet-note">Il n&apos;y a pas d&apos;autre classe pour sa filière et son niveau.</p>}
        {(action.error || possible.error) && <p className="form-error" role="alert">{action.error || possible.error}</p>}
        {kept && onLeave && <div className="form-actions"><button type="button" className="secondary-button" onClick={onLeave}>Noter son départ de l&apos;école</button></div>}
        {canChoose && current && !kept && <button type="button" className="link-button danger" disabled={action.busy} onClick={() => void leaveClass()}>Retirer de cette classe</button>}
        {canChoose && others.length > 0 && <FormActions busy={action.busy} disabled={!chosen} label="Mettre dans cette classe" onCancel={onClose} />}
      </form>
      {opening && <YearModal known={years.data ?? []} onClose={() => setOpening(false)} onSaved={() => { setWaiting(null); void automatic(); }} />}
    </Modal>
  );
}

/** Le résultat d'une mise en classe de plusieurs étudiants. */
export function PlacedModal({ result, onOpen, onClose }: { result: Placed; onOpen: (inscriptionId: string) => void; onClose: () => void }) {
  return (
    <Modal title={result.places.length ? `${result.places.length} ${result.places.length > 1 ? "étudiants mis en classe" : "étudiant mis en classe"}` : "Personne n'a été mis en classe"} onClose={onClose}>
      {result.places.length > 0 && <p className="quiet-note">{[...new Set(result.places.map((item) => item.classe))].map((name) => `${name} : ${result.places.filter((item) => item.classe === name).length}`).join(" · ")}</p>}
      {result.restants.length > 0 && (
        <>
          <p className="notice warn">{result.restants.length > 1 ? `${result.restants.length} étudiants attendent encore` : "Un étudiant attend encore"} :</p>
          <ul className="reason-list">
            {result.restants.map((item) => (
              <li key={item.inscriptionId}><span><strong>{item.nom}</strong><small>{item.raison[0].toUpperCase() + item.raison.slice(1)}</small></span><button type="button" className="secondary-button" onClick={() => onOpen(item.inscriptionId)}>Ouvrir sa fiche</button></li>
            ))}
          </ul>
        </>
      )}
      <div className="form-actions"><button type="button" className="primary-button compact" onClick={onClose}>D&apos;accord</button></div>
    </Modal>
  );
}

export const placeAll = (inscriptionIds: string[]) => send<Placed>("/inscriptions/mise-en-classe", "POST", { inscriptionIds }, true);
export type { Placed };

// ---------- Corrections ----------

/** Corriger le niveau, la filière ou l'année : la classe suit toute seule. */
export function StudiesModal({ person, enrollment, onClose, onSaved }: { person: Person; enrollment: SheetEnrollment; onClose: () => void; onSaved: () => void }) {
  const { ready, levels, programs } = useSchoolChoices();
  const [level, setLevel] = useState(enrollment.niveau);
  const [picked, setPicked] = useState<string | null>(null);
  const program = picked ?? programs.find((item) => item.nom === enrollment.filiere)?.id ?? "";
  const action = useAction();
  const target = programs.find((item) => item.id === program);
  const changed = level !== enrollment.niveau || (target && target.nom !== enrollment.filiere) || (!enrollment.filiereConnue && Boolean(target));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target) return action.setError("Choisissez sa filière.");
    void action.run(async () => {
      const result = await send<{ classement?: { classe: string | null; raison: string | null } | null }>(`/inscriptions/${enrollment.inscriptionId}`, "PATCH", { ...(level !== enrollment.niveau ? { niveau: level } : {}), filiere: target.nom, filiereId: target.id, reclasser: true }, true);
      toast(result.classement?.classe ? `C'est corrigé. ${person.prenom} est maintenant dans la classe ${result.classement.classe}.` : "C'est corrigé.");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title={`Filière et niveau ${de(person.prenom)}`} onClose={onClose}>
      {!ready ? <LoadingBlock lines={4} /> : (
        <form className="entity-form" onSubmit={submit}>
          {!enrollment.filiereConnue && <p className="notice warn">« {enrollment.filiere} » n&apos;est pas dans la liste des filières de l&apos;école. Choisissez la bonne.</p>}
          <PillChoice label="Niveau" value={level} onChange={setLevel} choices={levels.map((item) => ({ value: item.code, label: item.code }))} />
          <ProgramPicker label="Filière" value={program} onChange={setPicked} programs={programs} />
          <p className="quiet-note">{enrollment.classe ? "La classe changera toute seule pour celle qui convient. " : ""}Un changement de niveau change aussi les pièces et les frais demandés.</p>
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <FormActions busy={action.busy} disabled={!changed} onCancel={onClose} />
        </form>
      )}
    </Modal>
  );
}

export function PhotoModal({ person, onClose, onChanged }: { person: Person; onClose: () => void; onChanged: () => void }) {
  return <Modal title={`Photo ${de(person.prenom)}`} onClose={onClose}><PersonPhotoCard person={person} canEdit onChanged={onChanged} /></Modal>;
}

/** Départ de l'école : le nom sort des listes d'appel et de ce qui est à payer, sans rien effacer. */
export async function markLeft(person: Person, enrollment: SheetEnrollment) {
  const leaving = !left(enrollment);
  const sure = await askConfirm(leaving
    ? { title: `${person.prenom} a quitté l'école ?`, message: "Son nom ne sera plus dans les listes de la classe et plus rien ne sera à payer. Ses notes et ses paiements sont gardés. Vous pourrez revenir en arrière.", confirmLabel: "Oui, noter le départ" }
    : { title: `${person.prenom} est de retour ?`, message: "Son nom revient dans les listes de la classe, avec ses mois à payer.", confirmLabel: "Oui, noter le retour" });
  if (!sure) return false;
  try {
    await send(`/inscriptions/${enrollment.inscriptionId}`, "PATCH", { statut: leaving ? "ABANDONNEE" : "EN_COURS" }, true);
    toast(leaving ? "Départ noté." : "Retour noté.");
    return true;
  } catch (failure) {
    toast(messageOf(failure), "error");
    return false;
  }
}

type Removable = { kind: "inscription"; id: string; name: string } | { kind: "demande"; id: string; name: string } | { kind: "personne"; id: string; name: string };
const REMOVALS = {
  inscription: { title: "Supprimer cette inscription ?", what: "Son inscription, ses pièces et les paiements de cette inscription", path: "/inscriptions/" },
  demande: { title: "Supprimer cette demande de bourse ?", what: "Sa demande de bourse, ses pièces et ses paiements", path: "/demandes-bourse/" },
  personne: { title: "Supprimer cette personne ?", what: "Sa fiche, ses inscriptions, ses demandes et ses paiements", path: "/personnes/" },
} as const;

/** Met à la corbeille ce qui a été saisi par erreur ; on peut toujours l'en ressortir. */
export async function removeRecord(target: Removable) {
  const text = REMOVALS[target.kind];
  const motif = await askReason({ title: text.title, message: `${target.name} — ${text.what.toLowerCase()} partent à la corbeille. Un administrateur peut les en ressortir. Pour un départ de l'école, ne supprimez pas : utilisez « Départ de l'école ».`, confirmLabel: "Supprimer", danger: true, reason: { label: "Pourquoi le supprimer ?", minLength: 5, placeholder: "Par exemple : inscrit deux fois" } });
  if (!motif) return false;
  try {
    await send(`${text.path}${encodeURIComponent(target.id)}`, "DELETE", { motif, ...(target.kind === "inscription" ? { sortirDeClasse: true } : {}) }, true);
    toast("C'est supprimé. C'est encore dans la corbeille si c'était une erreur.");
    return true;
  } catch (failure) {
    toast(messageOf(failure), "error");
    return false;
  }
}
