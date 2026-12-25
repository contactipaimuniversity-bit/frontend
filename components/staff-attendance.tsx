"use client";

import { FormEvent, useState } from "react";
import { Clock3, FileText, ScanLine } from "lucide-react";
import { askConfirm, toast } from "@/components/feedback";
import { PeriodPicker } from "@/components/period-picker";
import { StaffScan } from "@/components/staff-scan";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, FormActions, LoadingBlock, Modal, PageActions, PillChoice, SearchBox, personName, send, useAction, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { monthLabel, tablePdf } from "@/lib/pdf-docs";
import { Scale, localDay } from "@/lib/periods";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForEmployee } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { LEAVES, dayWords, daysText } from "@/lib/staff";
import type { Remark } from "@/lib/students";
import { User, fullName } from "@/lib/types";

// Qui est là aujourd'hui : on note l'arrivée, le départ ou l'absence sur la
// ligne de chacun. Les professeurs, eux, sont notés avec leurs cours.

type Person = { id: string; nom: string; prenom: string; matricule: string; fonction: string; service?: string | null };
type Hours = { heureArrivee: string; heureDepart: string; toleranceRetard: number };
type Line = {
  employe: Person;
  etat: "PRESENT" | "ABSENT" | "CONGE" | "A_POINTER";
  pointage: { heureArrivee: string | null; heureDepart: string | null } | null;
  absence: { id: string; justifiee: boolean; motif?: string | null } | null;
  conge: { id: string; type: string; dateFin: string } | null;
  /** Sa paie de ce mois est faite : une absence ne s'ajoute ni ne s'efface plus. */
  paieFaite?: boolean;
  retardMinutes: number;
  departAnticipeMinutes: number;
};
type Day = { date: string; horaires: Hours; lignes: Line[] };
type MonthLine = { employe: Person; joursPointes: number; retards: number; minutesRetard: number; departsAnticipes: number; minutesDepartAnticipe: number; heuresTravaillees: number; joursAbsence: number; joursAbsenceInjustifiee: number };

const STAFF = "/rh/pointage/personnel";
const lasting = (minutes: number) => (minutes >= 60 ? `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${String(minutes % 60).padStart(2, "0")}` : ""}` : `${minutes} minutes`);
const clock = () => new Date().toTimeString().slice(0, 5);

export function StaffAttendance({ user, signal, scanning = false }: { user: User | null; signal: number; scanning?: boolean }) {
  const canEdit = hasAccess(user, "hr", "edit");
  const [scale, setScale] = useState<Scale>("jour");
  const [day, setDay] = useState(localDay);
  const pick = (next: Scale, date: string) => { setScale(next); setDay(date); };
  const picker = <PeriodPicker scale={scale} scales={["jour", "mois"]} day={day} onChange={pick} />;
  return scale === "jour" ? <DayAttendance key={day} day={day} picker={picker} canEdit={canEdit} signal={signal} scanning={scanning} /> : <MonthAttendance day={day} picker={picker} signal={signal} />;
}

function DayAttendance({ day, picker, canEdit, signal, scanning }: { day: string; picker: React.ReactNode; canEdit: boolean; signal: number; scanning: boolean }) {
  const loaded = useLoad<Day>(`${STAFF}?date=${day}`, signal);
  const [opened, setOpened] = useState<{ line: Line; absent?: boolean } | null>(null);
  const [window, setWindow] = useState<"cartes" | "horaires" | null>(scanning ? "cartes" : null);
  const [query, setQuery] = useState("");
  const action = useAction();
  const data = loaded.data;
  const today = day === localDay();
  const run = (work: () => Promise<Day>, done?: string) => action.run(async () => { loaded.setData(await work()); if (done) toast(done); });
  const note = (line: Line, arrival: string, departure: string | null) =>
    run(() => send<Day>(`${STAFF}/${line.employe.id}`, "PUT", { date: day, heureArrivee: arrival, heureDepart: departure }, true), departure ? `Départ de ${fullName(line.employe)} à ${departure}.` : `Arrivée de ${fullName(line.employe)} à ${arrival}.`);

  const { rows: lines, near } = searchIn(data?.lignes ?? [], query, (line) => [personName(line.employe), line.employe.fonction]);
  const waiting = lines.filter((line) => line.etat === "A_POINTER");
  const groups = [
    { title: "À noter", lines: waiting },
    { title: "Au travail", lines: lines.filter((line) => line.etat === "PRESENT") },
    { title: "Absences et congés", lines: lines.filter((line) => ["ABSENT", "CONGE"].includes(line.etat)) },
  ].filter((group) => group.lines.length);
  const everyone = async () => {
    if (!data || !(await askConfirm({ title: `Noter l'arrivée de ${waiting.length > 1 ? `ces ${waiting.length} personnes` : fullName(waiting[0].employe)} à ${data.horaires.heureArrivee} ?`, message: waiting.map((line) => fullName(line.employe)).join(", "), confirmLabel: "Noter l'arrivée" }))) return;
    void run(async () => {
      let last = data;
      for (const line of waiting) last = await send<Day>(`${STAFF}/${line.employe.id}`, "PUT", { date: day, heureArrivee: data.horaires.heureArrivee, heureDepart: null }, true);
      return last;
    }, "Arrivées notées.");
  };

  const detail = (line: Line) => {
    const { heureArrivee, heureDepart } = line.pointage ?? {};
    if (line.etat === "ABSENT") return line.absence?.motif || line.employe.fonction;
    if (line.etat === "CONGE") return `${LEAVES[line.conge?.type ?? ""] ?? "Congé"} jusqu'au ${dayWords(line.conge?.dateFin ?? day)}`;
    return heureArrivee ? `Arrivée à ${heureArrivee}${heureDepart ? `, départ à ${heureDepart}` : ""}` : line.employe.fonction;
  };
  const marks = (line: Line): Remark[] => [
    ...(line.retardMinutes ? [{ text: `${lasting(line.retardMinutes)} de retard`, tone: "wait" as const }] : []),
    ...(line.departAnticipeMinutes ? [{ text: `Départ ${lasting(line.departAnticipeMinutes)} trop tôt`, tone: "wait" as const }] : []),
    ...(line.etat === "ABSENT" ? [line.absence?.justifiee ? { text: "Absence excusée", tone: "off" as const } : { text: "Absence non excusée", tone: "bad" as const }] : []),
    ...(line.etat === "CONGE" ? [{ text: "En congé", tone: "off" as const }] : []),
  ];
  const tail = (line: Line) => {
    if (!canEdit) return null;
    if (line.etat === "A_POINTER")
      return (
        <span className="row-pair">
          <button type="button" className="secondary-button" disabled={action.busy} onClick={() => (today ? void note(line, clock(), null) : setOpened({ line }))}>Arrivée</button>
          {!line.paieFaite && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => setOpened({ line, absent: true })}>Absence</button>}
        </span>
      );
    return today && line.etat === "PRESENT" && line.pointage?.heureArrivee && !line.pointage.heureDepart
      ? <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void note(line, line.pointage!.heureArrivee!, clock())}>Départ</button> : null;
  };
  return (
    <>
      <PageActions>
        {canEdit && data && <ActionMenu label="Autres actions" actions={[{ label: "Changer les horaires de travail", hint: `Aujourd'hui : de ${data.horaires.heureArrivee} à ${data.horaires.heureDepart}`, icon: Clock3, onClick: () => setWindow("horaires") }]} />}
        {canEdit && <button type="button" className="secondary-button" onClick={() => setWindow("cartes")}><ScanLine size={18} aria-hidden="true" /> Scanner les cartes</button>}
      </PageActions>
      <div className="list-tools">
        {picker}
        {(data?.lignes.length ?? 0) > 12 && <SearchBox value={query} onChange={setQuery} placeholder="Chercher un nom" near={near} />}
      </div>
      {(action.error || loaded.error) && <p className="form-error" role="alert">{action.error || loaded.error}</p>}
      {!data ? !loaded.error && <LoadingBlock lines={7} /> : !lines.length ? (
        <div className="list-empty">{query ? <p>Personne ne correspond à « {query} ».</p> : <><p>Personne n&apos;est à noter ce jour-là.</p>{canEdit && <button type="button" className="secondary-button" onClick={() => navigateTo("/personnel?vue=dossiers&nouveau=1")}>Ajouter un employé</button>}</>}</div>
      ) : groups.map((group) => (
        <section key={group.title} className="list-group">
          <h2>{group.title} <b>{group.lines.length}</b>{group.lines === waiting && waiting.length > 1 && canEdit && !query && <button type="button" className="link-button" disabled={action.busy} onClick={() => void everyone()}>Tout le monde est arrivé à {data.horaires.heureArrivee}</button>}</h2>
          <ListRows onOpen={canEdit ? (line) => setOpened({ line, absent: line.etat === "ABSENT" }) : undefined} tail={tail} empty={null}
            items={group.lines.map((line): ListItem<Line> => ({ key: line.employe.id, name: personName(line.employe), detail: detail(line), marks: marks(line), row: line }))} />
        </section>
      ))}
      {opened && data && <DayWindow line={opened.line} absent={opened.absent} day={day} hours={data.horaires} onClose={() => setOpened(null)} onSaved={loaded.setData} />}
      {window === "horaires" && data && <HoursWindow hours={data.horaires} onClose={() => setWindow(null)} onSaved={loaded.reload} />}
      {window === "cartes" && (
        <Modal wide title="Scanner les cartes" onClose={() => setWindow(null)}>
          <div className="entity-form">
            <p className="quiet-note">Le premier passage du jour note l&apos;arrivée, le suivant note le départ.</p>
            <StaffScan onRead={loaded.reload} />
            <div className="form-actions"><button type="button" className="primary-button compact" onClick={() => setWindow(null)}>C&apos;est fini</button></div>
          </div>
        </Modal>
      )}
    </>
  );
}

/** La journée d'une personne : ses heures, ou son absence. */
function DayWindow({ line, absent, day, hours, onClose, onSaved }: { line: Line; absent?: boolean; day: string; hours: Hours; onClose: () => void; onSaved: (day: Day) => void }) {
  const [draft, setDraft] = useState({ state: absent ? "absent" : "travail", arrivee: line.pointage?.heureArrivee ?? hours.heureArrivee, depart: line.pointage?.heureDepart ?? "", excuse: line.absence?.justifiee ? "oui" : "non", motif: line.absence?.motif ?? "" });
  const action = useAction();
  const noted = Boolean(line.pointage || line.absence);
  const path = `${STAFF}/${line.employe.id}`;
  const clear = () => send<Day>(`${path}?date=${day}`, "DELETE", undefined, true);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      if (draft.state === "travail") onSaved(await send<Day>(path, "PUT", { date: day, heureArrivee: draft.arrivee, heureDepart: draft.depart || null }, true));
      else {
        // Ce qui était noté ce jour-là est remplacé par l'absence.
        if (noted) onSaved(await clear());
        onSaved(await send<Day>(`${path}/absence`, "POST", { date: day, justifiee: draft.excuse === "oui", motif: draft.motif }, true));
      }
      toast(draft.state === "travail" ? "Heures notées." : "Absence notée.");
      onClose();
    });
  };
  const title = `${fullName(line.employe)}, ${dayWords(day)}`;
  if (line.paieFaite && line.absence)
    return (
      <Modal title={title} onClose={onClose}>
        <div className="entity-form">
          <p className="notice">{line.absence.justifiee ? `Absence excusée${line.absence.motif ? ` : ${line.absence.motif}` : ""}.` : "Absence non excusée, retirée de son salaire."} Sa paie de ce mois est faite : elle ne change plus.</p>
          <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Fermer</button></div>
        </div>
      </Modal>
    );
  return (
    <Modal title={title} onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {line.conge && <p className="quiet-note">En congé jusqu&apos;au {dayWords(line.conge.dateFin)}.</p>}
        {line.paieFaite ? <p className="quiet-note">Sa paie de ce mois est faite : seules ses heures peuvent encore être notées.</p> : <PillChoice label="Ce jour-là" value={draft.state} onChange={(state) => setDraft({ ...draft, state })} choices={[{ value: "travail", label: "Au travail" }, { value: "absent", label: "Absence" }]} />}
        {draft.state === "travail" ? (
          <div className="form-grid">
            <label>Arrivée<input required type="time" value={draft.arrivee} onChange={(event) => setDraft({ ...draft, arrivee: event.target.value })} /></label>
            <label>Départ (facultatif)<input type="time" min={draft.arrivee} value={draft.depart} onChange={(event) => setDraft({ ...draft, depart: event.target.value })} /></label>
          </div>
        ) : (
          <>
            <PillChoice label="Y a-t-il une bonne raison ?" value={draft.excuse} onChange={(excuse) => setDraft({ ...draft, excuse })} choices={[{ value: "non", label: "Non" }, { value: "oui", label: "Oui, absence excusée" }]} />
            {draft.excuse === "oui" ? <label>Raison<input required minLength={3} autoComplete="off" placeholder="Certificat médical, permission…" value={draft.motif} onChange={(event) => setDraft({ ...draft, motif: event.target.value })} /></label>
              : <p className="quiet-note">Sans bonne raison, la journée est retirée de son salaire.</p>}
          </>
        )}
        {noted && <div className="sheet-links"><button type="button" className="link-button danger" disabled={action.busy} onClick={() => void action.run(async () => { onSaved(await clear()); toast("Effacé : la journée est de nouveau à noter."); onClose(); })}>Effacer ce qui est noté</button></div>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

function HoursWindow({ hours, onClose, onSaved }: { hours: Hours; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState({ heureArrivee: hours.heureArrivee, heureDepart: hours.heureDepart, toleranceRetard: String(hours.toleranceRetard) });
  const action = useAction();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      await send("/rh/parametres", "PATCH", { ...draft, toleranceRetard: Number(draft.toleranceRetard) }, true);
      toast("Horaires enregistrés.");
      onSaved();
      onClose();
    });
  };
  return (
    <Modal title="Horaires de travail" onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        <div className="form-grid">
          <label>Arrivée<input required type="time" value={draft.heureArrivee} onChange={(event) => setDraft({ ...draft, heureArrivee: event.target.value })} /></label>
          <label>Départ<input required type="time" min={draft.heureArrivee} value={draft.heureDepart} onChange={(event) => setDraft({ ...draft, heureDepart: event.target.value })} /></label>
        </div>
        <label>Minutes de retard permises<input required type="number" min="0" max="120" value={draft.toleranceRetard} onChange={(event) => setDraft({ ...draft, toleranceRetard: event.target.value })} /></label>
        <p className="quiet-note">Les retards sont montrés, mais ne retirent rien au salaire.</p>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}

// ---------- Le mois ----------

function MonthAttendance({ day, picker, signal }: { day: string; picker: React.ReactNode; signal: number }) {
  const [year, month] = day.split("-").map(Number);
  const loaded = useLoad<{ lignes: MonthLine[] }>(`${STAFF}/recapitulatif?annee=${year}&mois=${month}`, signal);
  const lines = loaded.data?.lignes ?? [];
  const print = () =>
    void printTask("Préparation des présences…", () =>
      tablePdf({
        title: "PRÉSENCES DU PERSONNEL",
        subtitle: monthLabel(year, month),
        columns: [{ label: "Nom et prénom", width: 44 }, { label: "Travail", width: 40 }, { label: "Jours", width: 14, align: "right" }, { label: "Heures", width: 16, align: "right" }, { label: "Retards", width: 26, align: "right" }, { label: "Absences", width: 18, align: "right" }, { label: "Non excusées", width: 22, align: "right" }],
        rows: lines.map((line) => [personName(line.employe), line.employe.fonction, line.joursPointes, line.heuresTravaillees.toLocaleString("fr-FR", { maximumFractionDigits: 1 }), line.retards ? `${line.retards} (${lasting(line.minutesRetard)})` : "", line.joursAbsence || "", line.joursAbsenceInjustifiee || ""]),
        fileName: `presences-${day.slice(0, 7)}.pdf`,
      })).catch(() => undefined);
  const marks = (line: MonthLine): Remark[] => [
    ...(line.retards ? [{ text: `${line.retards} ${line.retards > 1 ? "retards" : "retard"}, ${lasting(line.minutesRetard)}`, tone: "wait" as const }] : []),
    ...(line.joursAbsenceInjustifiee ? [{ text: `${daysText(line.joursAbsenceInjustifiee)} d'absence non excusée`, tone: "bad" as const }] : []),
    ...(line.joursAbsence > line.joursAbsenceInjustifiee ? [{ text: `${daysText(line.joursAbsence - line.joursAbsenceInjustifiee)} d'absence excusée`, tone: "off" as const }] : []),
  ];
  return (
    <>
      <PageActions>{lines.length > 0 && <button type="button" className="secondary-button" onClick={print}><FileText size={18} aria-hidden="true" /> Imprimer ce mois</button>}</PageActions>
      <div className="list-tools">{picker}</div>
      {loaded.error && <p className="notice warn">{loaded.error}</p>}
      <ListRows onOpen={(line) => navigateTo(pathForEmployee(line.employe.id))}
        items={loaded.data ? lines.map((line): ListItem<MonthLine> => ({ key: line.employe.id, name: personName(line.employe), detail: line.joursPointes ? `${daysText(line.joursPointes)} de travail${line.heuresTravaillees ? `, ${line.heuresTravaillees.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h` : ""}` : "Aucun jour noté", marks: marks(line), row: line })) : loaded.error ? [] : null}
        empty={<p>Personne n&apos;était à noter ce mois-là.</p>} />
    </>
  );
}
