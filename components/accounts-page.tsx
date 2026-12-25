"use client";

import { FormEvent, useState } from "react";
import { Copy, KeyRound, Plus, Trash2, UserRoundCog } from "lucide-react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, Facts, FormActions, LoadingBlock, MenuAction, Modal, PageActions, PillChoice, SearchBox, messageOf, send, useAction, useAutoOpen, useLoad } from "@/components/ui-kit";
import { JOB_MODELS, Level, RIGHT_GROUPS, easyPassword, groupSummary, hasAnyRight, levelOf, levelsOf, rightsSummary, withLevel } from "@/lib/rights";
import { navigateTo, pathForView } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { StaffRow, jobOf, teaches } from "@/lib/staff";
import { JobPosition, User } from "@/lib/types";
import { de } from "@/lib/words";

// Les comptes des collègues et ce que chaque poste a le droit de faire. Un
// compte prend les droits de son poste : on ne règle les droits qu'une fois.

type Account = User & { id: string };
type Employee = StaffRow & { email?: string | null; utilisateurId?: string | null };

const nameOf = (person: { nom: string; prenom?: string | null }) => [person.prenom, person.nom].filter(Boolean).join(" ");
const people = (count: number) => (count > 1 ? `${count} personnes` : count ? "1 personne" : "Personne");
const same = (first: readonly string[], second: readonly string[]) => first.length === second.length && first.every((permission) => second.includes(permission));

// ---------- Les droits ----------

/** Ce qu'une personne peut faire, une ligne par partie du menu. */
function RightsReadout({ permissions }: { permissions: readonly string[] }) {
  const shown = RIGHT_GROUPS.map((group) => ({ label: group.label, text: groupSummary(group, permissions) })).filter((group) => group.text !== "Rien");
  if (!shown.length) return <p className="notice warn">Aucun droit : cette personne ne verra que l&apos;accueil et son compte.</p>;
  return <dl className="facts one">{shown.map((group) => <div key={group.label}><dt>{group.label}</dt><dd>{group.text}</dd></div>)}</dl>;
}

function RightsEditor({ permissions, onChange }: { permissions: string[]; onChange: (permissions: string[]) => void }) {
  return (
    <div className="rights">
      {RIGHT_GROUPS.map((group) => (
        <details key={group.label} name="droits">
          <summary><strong>{group.label}</strong><span>{groupSummary(group, permissions)}</span></summary>
          <ul>
            {group.rights.map((right) => {
              const level = levelOf(right, permissions);
              return (
                <li key={right.key}>
                  <span>{right.label}{right.hint && <small>{right.hint}</small>}</span>
                  <div className="pill-choices small" role="radiogroup" aria-label={right.label}>
                    {levelsOf(right).map((choice) => <button key={choice.value} type="button" role="radio" aria-checked={level === choice.value} onClick={() => onChange(withLevel(right, choice.value as Level, permissions))}>{choice.label}</button>)}
                  </div>
                </li>
              );
            })}
          </ul>
        </details>
      ))}
    </div>
  );
}

// ---------- Les comptes ----------

export function AccountsPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const accounts = useLoad<Account[]>("/utilisateurs", refreshSignal);
  const jobs = useLoad<JobPosition[]>("/utilisateurs/postes", refreshSignal);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Account | "nouveau" | null>(null);
  useAutoOpen("nouveau", () => setOpen("nouveau"));
  const reload = () => { accounts.reload(); jobs.reload(); };
  const { rows: shown, near } = searchIn(accounts.data, query, (item) => [`${item.prenom} ${item.nom}`, item.email, item.poste?.nom]);
  const item = (account: Account): ListItem<Account> => ({
    key: account.id,
    name: [account.nom, account.prenom].filter(Boolean).join(" "),
    detail: account.role === "admin" ? "Administrateur : voit et fait tout" : account.poste?.nom ?? "Droits choisis un par un",
    marks: account.id === user?.id ? [{ text: "C'est vous", tone: "off" }] : account.role !== "admin" && !hasAnyRight(account.permissions ?? []) ? [{ text: "Aucun droit", tone: "wait" }] : [],
    row: account,
  });
  return (
    <div className="content-scroll">
      <PageActions><button type="button" className="primary-button compact" onClick={() => setOpen("nouveau")}><Plus size={18} aria-hidden="true" /> Ajouter un compte</button></PageActions>
      {(accounts.data?.length ?? 0) > 8 && <div className="list-tools"><SearchBox value={query} onChange={setQuery} placeholder="Chercher un collègue" near={near} /></div>}
      {accounts.error && <p className="notice warn">{accounts.error}</p>}
      <ListRows items={shown?.map(item) ?? (accounts.error ? [] : null)} onOpen={setOpen} empty={<p>{query ? "Aucun collègue à ce nom." : "Aucun compte."}</p>} />
      {open === "nouveau" && <NewAccount jobs={jobs.data} onClose={() => setOpen(null)} onCreated={reload} />}
      {open && open !== "nouveau" && <AccountModal account={open} own={open.id === user?.id} jobs={jobs.data} onClose={() => setOpen(null)} onChanged={reload} />}
    </div>
  );
}

/** Le mot de passe se montre une seule fois, prêt à être donné. Un professeur reçoit aussi l'adresse où faire l'appel. */
function Credentials({ account, password, teacher, onClose }: { account: { nom: string; prenom?: string | null; email: string }; password: string; teacher: boolean; onClose: () => void }) {
  const address = typeof window === "undefined" ? "" : window.location.origin;
  const roll = `${address}/enseignant`;
  const text = [`Site : ${address}`, `Adresse email : ${account.email}`, `Mot de passe : ${password}`, ...(teacher ? [`Pour faire l'appel avec votre téléphone : ${roll}`] : [])].join("\n");
  const copy = () => void navigator.clipboard.writeText(text).then(() => toast("Copié. Vous pouvez le coller dans un message.")).catch(() => toast("Copie impossible sur cet appareil : notez-le à la main.", "error"));
  return (
    <div className="entity-form">
      <p className="quiet-note">Notez ou copiez ceci maintenant : le mot de passe ne s&apos;affichera plus.</p>
      <Facts items={[["Adresse email", account.email], ["Mot de passe", <strong className="code-text" key="mot">{password}</strong>], ["Pour faire l'appel avec son téléphone", teacher ? roll : null]]} />
      <p className="quiet-note">{nameOf(account)} pourra en choisir un autre dans « Mon compte ».</p>
      <div className="form-actions">
        <button type="button" className="secondary-button" onClick={copy}><Copy size={17} aria-hidden="true" /> Copier</button>
        <button type="button" className="primary-button compact" onClick={onClose}>C&apos;est noté</button>
      </div>
    </div>
  );
}

const SOMEONE = "autre";

function NewAccount({ jobs, onClose, onCreated }: { jobs: JobPosition[] | null; onClose: () => void; onCreated: () => void }) {
  // Un employé a déjà une fiche : on reprend son nom, et son compte s'y relie tout seul.
  const staff = useLoad<{ data: Employee[] }>("/rh/employes?limit=200&statut=ACTIF");
  const free = staff.data?.data.filter((person) => !person.utilisateurId) ?? [];
  const [who, setWho] = useState("");
  const [form, setForm] = useState({ prenom: "", nom: "", email: "", role: "employe", posteId: "" });
  const [password, setPassword] = useState(easyPassword);
  const [created, setCreated] = useState<Account | null>(null);
  const [adding, setAdding] = useState(false);
  const [extra, setExtra] = useState<JobPosition[]>([]);
  const action = useAction();
  const set = (patch: Partial<typeof form>) => { action.setError(""); setForm((current) => ({ ...current, ...patch })); };
  const known = [...(jobs ?? []), ...extra.filter((job) => !jobs?.some((item) => item.id === job.id))];
  const job = known.find((item) => item.id === form.posteId);
  const choose = (value: string) => {
    setWho(value);
    const person = free.find((item) => item.id === value);
    set({ prenom: person?.prenom ?? "", nom: person?.nom ?? "", email: person?.email ?? "" });
  };
  const someone = who === SOMEONE || (staff.data !== null && !free.length) || Boolean(staff.error);
  const teacher = free.some((person) => person.id === who && teaches(person.categorie));
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (form.role !== "admin" && !job) return action.setError("Choisissez le poste de cette personne.");
    void action.run(async () => {
      const account = await send<Account>("/utilisateurs", "POST", { ...form, posteId: form.role === "admin" ? null : form.posteId, permissions: form.role === "admin" ? [] : job?.permissions ?? [], motDePasse: password, employeId: someone ? null : who }, true);
      setCreated(account);
      onCreated();
    });
  };
  if (created) return <Modal title={`Le compte ${de(nameOf(created))} est prêt`} onClose={onClose}><Credentials account={created} password={password} teacher={teacher} onClose={onClose} /></Modal>;
  return (
    <>
      <Modal title="Ajouter un compte" onClose={onClose}>
        {!staff.data && !staff.error ? <LoadingBlock lines={5} compact /> : (
          <form className="entity-form" onSubmit={submit}>
            {free.length > 0 && (
              <label>Pour qui ?
                <select required value={who} onChange={(event) => choose(event.target.value)}>
                  <option value="" disabled>Choisir une personne</option>
                  <optgroup label="Dans le personnel, sans compte">{free.map((person) => <option key={person.id} value={person.id}>{nameOf(person)}{jobOf(person) ? `, ${jobOf(person)}` : ""}</option>)}</optgroup>
                  <option value={SOMEONE}>Quelqu&apos;un d&apos;autre</option>
                </select>
              </label>
            )}
            {someone && (
              <div className="form-grid">
                <label>Prénom<input value={form.prenom} onChange={(event) => set({ prenom: event.target.value })} /></label>
                <label>Nom<input required value={form.nom} onChange={(event) => set({ nom: event.target.value })} /></label>
              </div>
            )}
            {(who || someone) && (
              <>
                <label>Adresse email<input required type="email" value={form.email} onChange={(event) => set({ email: event.target.value })} placeholder="Pour se connecter" /></label>
                <label>Mot de passe<input required minLength={8} value={password} autoComplete="off" onChange={(event) => setPassword(event.target.value)} /><small>Proposé par le système, à donner à la personne.</small></label>
                <PillChoice label="Son poste" value={form.role === "admin" ? "admin" : form.posteId} onChange={(value) => set(value === "admin" ? { role: "admin", posteId: "" } : { role: "employe", posteId: value })}
                  choices={[...known.map((item) => ({ value: item.id, label: item.nom })), { value: "admin", label: "Administrateur" }]} />
                <div><button type="button" className="link-button" onClick={() => setAdding(true)}>Ajouter un autre poste</button></div>
                {form.role === "admin" && <p className="notice warn">Un administrateur voit et change tout, y compris l&apos;argent et les droits des autres. Son compte ne se supprime pas.</p>}
                {job && <p className="quiet-note">{rightsSummary(job.permissions)}.</p>}
              </>
            )}
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
            <FormActions busy={action.busy} label="Créer le compte" onCancel={onClose} />
          </form>
        )}
      </Modal>
      {adding && <JobModal onClose={() => setAdding(false)} onSaved={(saved) => { setExtra([...extra, saved]); set({ role: "employe", posteId: saved.id }); onCreated(); }} />}
    </>
  );
}

function AccountModal({ account, own, jobs, onClose, onChanged }: { account: Account; own: boolean; jobs: JobPosition[] | null; onClose: () => void; onChanged: () => void }) {
  const admin = account.role === "admin";
  const [jobId, setJobId] = useState(account.posteId ?? "");
  const [permissions, setPermissions] = useState<string[]>(account.permissions ?? []);
  const [renewing, setRenewing] = useState(false);
  const [adding, setAdding] = useState(false);
  const action = useAction();
  const job = jobs?.find((item) => item.id === jobId);
  const apart = Boolean(job) && !same(job?.permissions ?? [], permissions);
  const changed = jobId !== (account.posteId ?? "") || !same(permissions, account.permissions ?? []);
  const choose = (id: string) => {
    setJobId(id);
    const next = jobs?.find((item) => item.id === id);
    if (next) setPermissions([...next.permissions]);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/utilisateurs/${account.id}/acces`, "PATCH", { posteId: jobId || null, permissions }, true);
      toast(`Droits ${de(nameOf(account))} enregistrés.`);
      onChanged();
      onClose();
    });
  };
  const remove = async () => {
    const motif = await askReason({ title: `Supprimer le compte ${de(nameOf(account))} ?`, message: "Cette personne ne pourra plus se connecter. Tout ce qu'elle a fait reste enregistré, et le compte peut être repris dans la corbeille.", confirmLabel: "Supprimer le compte", danger: true, reason: { label: "Pourquoi ?", minLength: 5, placeholder: "Exemple : a quitté l'école" } });
    if (!motif) return;
    void action.run(async () => {
      await send(`/utilisateurs/${account.id}`, "DELETE", { motif }, true);
      toast(`Le compte ${de(nameOf(account))} est supprimé.`);
      onChanged();
      onClose();
    });
  };
  const others: MenuAction[] = [
    { label: "Donner un nouveau mot de passe", hint: "Si la personne a oublié le sien", icon: KeyRound, onClick: () => setRenewing(true) },
    { label: "Supprimer le compte", hint: "La personne ne pourra plus se connecter", icon: Trash2, onClick: () => void remove(), danger: true },
  ];
  return (
    <>
      <Modal title={nameOf(account)} onClose={onClose}>
        <form className="entity-form" onSubmit={submit}>
          <Facts items={[["Adresse email", account.email], ["Poste", admin ? "Administrateur" : null]]} />
          {admin ? (
            <p className="quiet-note">Un administrateur voit et fait tout. {own ? "Votre nom et votre mot de passe se changent dans « Mon compte »." : "Son compte ne se supprime pas."}</p>
          ) : (
            <>
              {jobs ? <PillChoice label="Son poste" value={jobId} onChange={choose} choices={jobs.map((item) => ({ value: item.id, label: item.nom }))} /> : <LoadingBlock lines={2} compact />}
              <div><button type="button" className="link-button" onClick={() => setAdding(true)}>Ajouter un autre poste</button></div>
              <section className="form-part">
                <h4>Ce que cette personne peut faire</h4>
                <RightsReadout permissions={permissions} />
                {apart && <p className="notice"><span>Ses droits ne sont pas tout à fait ceux de son poste.</span> <button type="button" className="link-button" onClick={() => setPermissions([...(job?.permissions ?? [])])}>Remettre ceux du poste</button></p>}
              </section>
              <details className="sheet-more"><summary>Changer ses droits à elle seule</summary><RightsEditor permissions={permissions} onChange={setPermissions} /></details>
            </>
          )}
          {action.error && <p className="form-error" role="alert">{action.error}</p>}
          <div className="form-actions">
            {!admin && !own && <ActionMenu label="Autres actions" actions={others} />}
            {own && <button type="button" className="secondary-button" onClick={() => navigateTo(pathForView("Profil"))}><UserRoundCog size={17} aria-hidden="true" /> Mon compte</button>}
            {changed ? (
              <button className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : "Enregistrer"}</button>
            ) : (
              <button type="button" className="primary-button compact" onClick={onClose}>Fermer</button>
            )}
          </div>
        </form>
      </Modal>
      {renewing && <NewPassword account={account} onClose={() => setRenewing(false)} />}
      {adding && <JobModal onClose={() => setAdding(false)} onSaved={(saved) => { onChanged(); setJobId(saved.id); setPermissions([...saved.permissions]); }} />}
    </>
  );
}

function NewPassword({ account, onClose }: { account: Account; onClose: () => void }) {
  const teachers = useLoad<{ data: Employee[] }>("/rh/employes?categorie=ENSEIGNANT&statut=ACTIF&limit=200");
  const [password, setPassword] = useState(easyPassword);
  const [done, setDone] = useState(false);
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send(`/utilisateurs/${account.id}/mot-de-passe`, "PATCH", { motDePasse: password }, true);
      setDone(true);
    });
  };
  if (done) return <Modal title="Nouveau mot de passe prêt" onClose={onClose}><Credentials account={account} password={password} teacher={Boolean(teachers.data?.data.some((person) => person.utilisateurId === account.id))} onClose={onClose} /></Modal>;
  return (
    <Modal title={`Nouveau mot de passe ${de(nameOf(account))}`} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <label>Mot de passe<input required autoFocus minLength={8} autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} /><small>Vous pouvez garder celui-ci ou en écrire un autre.</small></label>
        <p className="quiet-note">L&apos;ancien ne marchera plus.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} label="Changer le mot de passe" onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Les postes ----------

export function JobsPage({ refreshSignal }: { refreshSignal: number }) {
  const jobs = useLoad<JobPosition[]>("/utilisateurs/postes", refreshSignal);
  const [open, setOpen] = useState<JobPosition | "nouveau" | null>(null);
  useAutoOpen("nouveau", () => setOpen("nouveau"));
  return (
    <div className="content-scroll">
      <PageActions><button type="button" className="primary-button compact" onClick={() => setOpen("nouveau")}><Plus size={18} aria-hidden="true" /> Ajouter un poste</button></PageActions>
      {jobs.error && <p className="notice warn">{jobs.error}</p>}
      <ListRows faces={false} onOpen={setOpen} empty={<p>Aucun poste. Un poste dit ce que ses collègues ont le droit de faire : « Caisse », « Scolarité »…</p>}
        items={jobs.data?.map((job): ListItem<JobPosition> => ({ key: job.id, name: job.nom, detail: rightsSummary(job.permissions), side: people(job._count?.utilisateurs ?? 0), row: job })) ?? (jobs.error ? [] : null)} />
      {open && <JobModal job={open === "nouveau" ? undefined : open} onClose={() => setOpen(null)} onSaved={jobs.reload} onRemoved={jobs.reload} />}
    </div>
  );
}

function JobModal({ job, onClose, onSaved, onRemoved }: { job?: JobPosition; onClose: () => void; onSaved: (job: JobPosition) => void; onRemoved?: () => void }) {
  const [name, setName] = useState(job?.nom ?? "");
  const [permissions, setPermissions] = useState<string[]>(job?.permissions ?? []);
  const [model, setModel] = useState("");
  const action = useAction();
  const holders = job?._count?.utilisateurs ?? 0;
  const start = (value: string) => {
    const chosen = JOB_MODELS.find((item) => item.name === value);
    if (!chosen) return;
    setModel(value);
    setPermissions([...chosen.permissions]);
    if (!name.trim() || JOB_MODELS.some((item) => item.name === name)) setName(value);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasAnyRight(permissions)) return action.setError("Ouvrez au moins une partie et choisissez ce que ce poste peut faire.");
    void action.run(async () => {
      const saved = await send<JobPosition>(job ? `/utilisateurs/postes/${job.id}` : "/utilisateurs/postes", job ? "PATCH" : "POST", { nom: name.trim(), permissions }, true);
      toast(job ? `Poste « ${saved.nom} » enregistré.` : `Le poste « ${saved.nom} » est ajouté.`);
      onSaved(saved);
      onClose();
    });
  };
  const remove = async () => {
    if (!job || !(await askConfirm({ title: `Supprimer le poste « ${job.nom} » ?`, message: "Personne n'a ce poste : rien d'autre ne change.", confirmLabel: "Supprimer", danger: true }))) return;
    try {
      await send(`/utilisateurs/postes/${job.id}`, "DELETE", undefined, true);
      toast(`Le poste « ${job.nom} » est supprimé.`);
      onRemoved?.();
      onClose();
    } catch (failure) {
      action.setError(messageOf(failure));
    }
  };
  return (
    <Modal wide title={job ? job.nom : "Ajouter un poste"} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {!job && <PillChoice label="Ce poste ressemble à" value={model} onChange={start} choices={JOB_MODELS.map((item) => ({ value: item.name, label: item.name }))} />}
        <label>Nom du poste<input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Exemple : Responsable de la caisse" /></label>
        <section className="form-part">
          <h4>Ce que ce poste peut faire</h4>
          <RightsEditor permissions={permissions} onChange={setPermissions} />
        </section>
        {holders > 0 && <p className="quiet-note">Un changement vaut aussitôt pour {holders > 1 ? `les ${holders} personnes qui ont` : "la personne qui a"} ce poste.</p>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <div className="form-actions">
          {job && !holders && onRemoved && <button type="button" className="link-button danger" onClick={() => void remove()}>Supprimer ce poste</button>}
          <button type="button" className="secondary-button" onClick={onClose}>Annuler</button>
          <button className="primary-button compact" disabled={action.busy}>{action.busy ? "Enregistrement…" : job ? "Enregistrer" : "Ajouter le poste"}</button>
        </div>
      </form>
    </Modal>
  );
}
