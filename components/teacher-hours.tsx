"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { askConfirm, askReason, toast } from "@/components/feedback";
import { ContractFor } from "@/components/staff-windows";
import { LessonWindow } from "@/components/lesson-window";
import { PeriodPicker } from "@/components/period-picker";
import { ListItem, ListRows } from "@/components/student-rows";
import { LoadingBlock, Modal, PageActions, SearchBox, personName, send, useAction, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { ExtraLesson, Lesson, PlannedLesson, TeacherName, classNames, extraLesson, hasStarted, isNoted, lasting, minutesOf, plannedLesson } from "@/lib/lessons";
import { tablePdf } from "@/lib/pdf-docs";
import { dayText, localDay } from "@/lib/periods";
import { printTask } from "@/lib/print-progress";
import { searchIn } from "@/lib/search-match";
import type { Remark } from "@/lib/students";
import { User, formatDate, formatMoney, fullName } from "@/lib/types";

// Les heures des professeurs, mois par mois : ce qu'ils ont fait, leurs absences
// et, pour qui en a le droit, ce qu'on leur doit.

type Pay = { tarif: { montant: number; minutes: number; horaire: number; rythme: string } | null; salaireFixe: boolean; montantMois: number | null; heuresDues: number | null; montantDu: number | null; /** Dans ce qui est dû, les cours des mois d'avant. */ montantAvant?: number | null };
type Total = { employe: TeacherName; seances: number; heuresFaites: number; absences: number; absencesInjustifiees: number; paie: Pay | null };
type Month = { enseignant: TeacherName; lignes: Array<PlannedLesson & { date: string }>; exceptionnelles: Array<ExtraLesson & { date: string }>; heures: number; aPointer: number };

const TEACHERS = "/rh/pointage/enseignants";
const hoursText = (hours: number) => lasting(Math.round(hours * 60));
const durationOf = (lesson: Lesson) => lesson.kept?.dureeMinutes ?? minutesOf(lesson.end) - minutesOf(lesson.start);
const monthText = (day: string) => dayText(day, { month: "long", year: "numeric" });
const olderText = (amount?: number | null) => (amount ? `, dont ${formatMoney(amount)} pour des cours des mois d'avant` : "");
const noContract = (total?: Total | null) => Boolean(total?.paie && !total.paie.tarif && !total.paie.salaireFixe);

export function TeacherHours({ user, own, signal }: { user: User | null; own: boolean; signal: number }) {
  const [day, setDay] = useKept("heures:mois", localDay());
  const [year, month] = day.split("-").map(Number);
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<TeacherName | null>(null);
  const totals = useLoad<{ lignes: Total[] }>(own ? null : `${TEACHERS}/recapitulatif?annee=${year}&mois=${month}`, signal);
  const teachers = useLoad<{ data: TeacherName[] }>(own ? null : "/rh/employes?categorie=ENSEIGNANT&statut=ACTIF&limit=200", signal);
  const action = useAction();
  const picker = <PeriodPicker scale="mois" scales={["mois"]} day={day} onChange={(_, next) => setDay(next)} />;
  if (own) return <><div className="list-tools">{picker}</div><TeacherMonth key={day.slice(0, 7)} day={day} user={user} own signal={signal} /></>;
  const lines = totals.data?.lignes ?? [];
  const known = new Map(lines.map((line) => [line.employe.id, line]));
  // Ceux qui ont des heures d'abord, puis les autres : on peut noter les cours de chacun.
  const everyone = [...lines.map((line) => line.employe), ...(teachers.data?.data ?? []).filter((teacher) => !known.has(teacher.id))];
  const { rows, near } = searchIn(everyone, query, (teacher) => [personName(teacher)]);
  const due = lines.reduce((sum, line) => sum + (line.paie?.montantDu ?? 0), 0);
  const older = lines.reduce((sum, line) => sum + (line.paie?.montantAvant ?? 0), 0);
  const row = (teacher: TeacherName): ListItem<TeacherName> => {
    const total = known.get(teacher.id);
    const marks: Remark[] = [];
    if (total?.absences) marks.push({ text: total.absences > 1 ? `${total.absences} absences` : "1 absence", tone: total.absencesInjustifiees ? "bad" : "off" });
    if (noContract(total)) marks.push({ text: "Pas de contrat", tone: "wait" });
    return {
      key: teacher.id,
      name: personName(teacher),
      detail: total?.seances ? `${total.seances} cours, ${hoursText(total.heuresFaites)}` : "Aucun cours enregistré ce mois-ci",
      ...(due ? { amount: total?.paie?.montantDu ? formatMoney(total.paie.montantDu) : "" } : {}),
      marks,
      row: teacher,
    };
  };
  const print = () => action.run(() => printTask("Préparation des heures…", () => tablePdf({
    title: "HEURES DES PROFESSEURS",
    subtitle: `${monthText(day)}${due ? ` · ${formatMoney(due)} à payer${olderText(older)}` : ""}`,
    columns: [{ label: "Professeur", width: 58 }, { label: "Cours", width: 16, align: "right" }, { label: "Heures", width: 24, align: "right" }, { label: "Absences", width: 20, align: "right" }, ...(due ? [{ label: "Heures à payer", width: 30, align: "right" as const }, { label: "À payer", width: 32, align: "right" as const }] : [])],
    rows: lines.map((line) => [personName(line.employe), line.seances || "", line.heuresFaites ? hoursText(line.heuresFaites) : "", line.absences || "", ...(due ? [line.paie?.heuresDues ? hoursText(line.paie.heuresDues) : "", line.paie?.montantDu ? formatMoney(line.paie.montantDu) : ""] : [])]),
    fileName: `heures-professeurs-${day.slice(0, 7)}.pdf`,
  })));
  return (
    <>
      <PageActions>{lines.length > 0 && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void print()}><Printer size={18} aria-hidden="true" /> Imprimer</button>}</PageActions>
      <div className="list-tools">{picker}{everyone.length > 8 && <SearchBox value={query} onChange={setQuery} placeholder="Chercher un professeur" near={near} />}</div>
      {due > 0 && <p className="big-money"><strong>{formatMoney(due)}</strong> à payer aux professeurs{olderText(older) || " pour ce mois"}.</p>}
      {(totals.error || teachers.error || action.error) && <p className="notice warn">{totals.error || teachers.error || action.error}</p>}
      <ListRows faces={false} onOpen={setOpened} items={totals.data && teachers.data ? rows.map(row) : totals.error || teachers.error ? [] : null} empty={<p>{query ? "Aucun professeur à ce nom." : "Aucun professeur n'est encore enregistré."}</p>} />
      {opened && (
        <Modal wide title={`${personName(opened)}, ${monthText(day)}`} onClose={() => setOpened(null)}>
          <div className="entity-form"><TeacherMonth day={day} teacher={opened} total={known.get(opened.id) ?? null} user={user} signal={signal} onChanged={totals.reload} /></div>
        </Modal>
      )}
    </>
  );
}

/** Le mois d'un professeur, cours par cours : un toucher suffit pour dire que le cours a eu lieu. */
function TeacherMonth({ day, teacher, total, user, own = false, signal, onChanged }: { day: string; teacher?: TeacherName; total?: Total | null; user: User | null; own?: boolean; signal: number; onChanged?: () => void }) {
  const [year, month] = day.split("-").map(Number);
  const loaded = useLoad<Month>(`${TEACHERS}/fiche?annee=${year}&mois=${month}${teacher ? `&employeId=${teacher.id}` : ""}`, signal);
  const [opened, setOpened] = useState<Lesson | null>(null);
  const [contract, setContract] = useState(false);
  const action = useAction();
  const canSign = !own && (hasAccess(user, "teaching", "edit") || hasAccess(user, "hr", "edit"));
  const canHire = hasAccess(user, "hr", "edit");
  const data = loaded.data;
  const reload = () => { loaded.reload(); onChanged?.(); };
  const lessons = data ? [...data.lignes.map((line) => plannedLesson(line.date.slice(0, 10), line)), ...data.exceptionnelles.map((line) => extraLesson(line.date.slice(0, 10), line))].sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start)) : [];
  // Un cours de cet après-midi ne peut pas encore être « fait ».
  const toNote = (lesson: Lesson) => lesson.state === "A_POINTER" && hasStarted(lesson);
  const open = lessons.filter(toNote);
  const came = (lesson: Lesson) => send(`${TEACHERS}/presence`, "POST", { creneauId: lesson.slotId, date: lesson.date }, true);
  const note = (work: () => Promise<unknown>, done: string) => action.run(async () => { try { await work(); toast(done); } finally { reload(); } });
  const allCame = async () => {
    if (!(await askConfirm({ title: `${open.length} cours ont eu lieu ?`, message: "Ils seront comptés comme faits, aux heures de l'emploi du temps. Vous pourrez corriger chaque cours ensuite.", confirmLabel: "Oui, tous faits" }))) return;
    void note(async () => { for (const lesson of open) await came(lesson); }, "Tous ses cours sont enregistrés.");
  };
  const absent = async (lesson: Lesson) => {
    const excuse = await askReason({ title: "Une excuse pour cette absence ?", message: `${lesson.subject}, ${dayText(lesson.date, { weekday: "long", day: "numeric", month: "long" })}.`, confirmLabel: "Noter son absence", reason: { label: "L'excuse (laisser vide s'il n'y en a pas)", minLength: 0, placeholder: "Maladie, mission…" } });
    if (excuse === null) return;
    void note(() => send(`${TEACHERS}/absence`, "POST", { creneauId: lesson.slotId, date: lesson.date, justifiee: Boolean(excuse.trim()), motif: excuse.trim() }, true), "Absence notée.");
  };
  const print = () => action.run(() => printTask("Préparation de la feuille…", () => tablePdf({
    title: "HEURES DE COURS",
    subtitle: `${fullName(data!.enseignant)} · ${monthText(day)} · ${hoursText(data!.heures)}`,
    columns: [{ label: "Date", width: 24 }, { label: "Prévu", width: 28 }, { label: "Arrivée et départ", width: 32 }, { label: "Matière", width: 44 }, { label: "Classe", width: 32 }, { label: "Durée", width: 20, align: "right" }],
    rows: [...lessons].reverse().map((lesson) => [formatDate(lesson.date), `${lesson.start} à ${lesson.end}`, lesson.kept?.heureArrivee ? `${lesson.kept.heureArrivee} à ${lesson.kept.heureDepart}` : "", lesson.subject, classNames(lesson), lesson.state === "ABSENT" ? "Absent" : lesson.state === "A_POINTER" ? "" : lasting(durationOf(lesson))]),
    fileName: `heures-${data!.enseignant.nom.replace(/\s+/g, "-").toLowerCase()}-${day.slice(0, 7)}.pdf`,
  })));
  const row = (lesson: Lesson): ListItem<Lesson> => ({
    key: lesson.key,
    name: `${dayText(lesson.date, { weekday: "long", day: "numeric" }).replace(/^./, (letter) => letter.toUpperCase())}, ${lesson.start} à ${lesson.end}`,
    detail: `${lesson.subject} · ${classNames(lesson)}${lesson.slotId ? "" : " · En dehors de l'emploi du temps"}`,
    marks: lesson.state === "ABSENT" ? [lesson.absence?.justifiee ? { text: "Absent, avec excuse", tone: "off" } : { text: "Absent", tone: "bad" }] : lesson.state === "PRESENT" ? [{ text: lasting(durationOf(lesson)), tone: "ok" }, ...(!isNoted(lesson) ? [{ text: "Appel à faire", tone: "wait" } as Remark] : [])] : !hasStarted(lesson) ? [{ text: "Plus tard aujourd'hui", tone: "off" }] : own ? [{ text: "Appel à faire", tone: "wait" }] : [],
    row: lesson,
  });
  if (!data) return loaded.error ? <p className="notice warn">{loaded.error}</p> : <LoadingBlock lines={6} />;
  const missed = lessons.filter((lesson) => lesson.state === "ABSENT").length;
  return (
    <>
      <p className="big-money"><strong>{hoursText(data.heures)}</strong> de cours{missed ? `, ${missed > 1 ? `${missed} absences` : "1 absence"}` : ""}{total?.paie?.montantDu ? `, ${formatMoney(total.paie.montantDu)} à payer${olderText(total.paie.montantAvant)}` : ""}</p>
      {noContract(total) && <p className="notice warn"><span>Son contrat n&apos;est pas rempli : on ne peut pas calculer ce qu&apos;on lui doit.</span>{canHire && <button type="button" className="secondary-button" onClick={() => setContract(true)}>Remplir son contrat</button>}</p>}
      {canSign && open.length > 0 && <p className="notice"><span>{open.length > 1 ? `On ne sait pas encore si ${open.length} cours ont eu lieu.` : "On ne sait pas encore si un cours a eu lieu."}</span>{open.length > 1 && <button type="button" className="secondary-button" disabled={action.busy} onClick={() => void allCame()}>{action.busy ? "Un instant…" : "Ils ont tous eu lieu"}</button>}</p>}
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      <ListRows faces={false} onOpen={setOpened} items={lessons.map(row)} empty={<p>Aucun cours à son emploi du temps ce mois-ci.</p>}
        tail={(lesson) => canSign && toNote(lesson) ? <span className="row-pair"><button type="button" className="secondary-button" disabled={action.busy} onClick={() => void note(() => came(lesson), "Cours enregistré.")}>Fait</button><button type="button" className="secondary-button" disabled={action.busy} onClick={() => void absent(lesson)}>Absent</button></span> : undefined} />
      {lessons.length > 0 && <div className="sheet-links"><button type="button" className="link-button" disabled={action.busy} onClick={() => void print()}><Printer size={17} aria-hidden="true" /> Imprimer sa feuille d&apos;heures</button></div>}
      {opened && <LessonWindow lesson={opened} user={user} own={own} onClose={() => setOpened(null)} onSaved={reload} />}
      {contract && teacher && <ContractFor id={teacher.id} onClose={() => setContract(false)} onSaved={reload} />}
    </>
  );
}

