"use client";

import { useState } from "react";
import { CalendarOff, FileText, IdCard, Palmtree, UserPlus } from "lucide-react";
import { toast } from "@/components/feedback";
import { AwayFor, ContractFor, HireWindow, LeaveRequest, decideLeave } from "@/components/staff-windows";
import { ChosenBar, ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, Filters, PageActions, SearchBox, personName, useAction, useAllPages, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { printStaffCards } from "@/lib/cards";
import { rosterPdf } from "@/lib/pdf-docs";
import { printTask } from "@/lib/print-progress";
import { navigateTo, pathForEmployee } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { CATEGORIES, Leave, StaffRow, contractState, jobOf, staffMarks, teaches, toSettle } from "@/lib/staff";
import { User } from "@/lib/types";
import { phoneText } from "@/lib/words";

// Les employés de l'école : une seule liste. Ce qui attend une réponse est en
// haut, ce qui manque à quelqu'un se voit et se règle sur sa ligne.

type Group = "tous" | "profs" | "ADMINISTRATIF" | "TECHNIQUE" | "regler";
const GROUPS: Array<{ value: Group; label: string }> = [
  { value: "tous", label: "Tous" },
  { value: "profs", label: "Professeurs" },
  { value: "ADMINISTRATIF", label: CATEGORIES.ADMINISTRATIF },
  { value: "TECHNIQUE", label: CATEGORIES.TECHNIQUE },
  { value: "regler", label: "Contrat à faire" },
];
const inGroup = (row: StaffRow, group: Group) => group === "tous" || (group === "regler" ? toSettle(row) : group === "profs" ? teaches(row.categorie) : row.categorie === group);

export function StaffList({ user, signal, onChanged }: { user: User | null; signal: number; onChanged: () => void }) {
  const canEdit = hasAccess(user, "hr", "edit");
  const list = useAllPages<StaffRow>("/rh/employes", signal);
  const requests = useLoad<Leave[]>("/rh/conges/en-attente", signal);
  const [group, setGroup] = useKept<Group>("employes:groupe", "tous");
  const [gone, setGone] = useState(false);
  const [query, setQuery] = useState("");
  const [hiring, setHiring] = useState(false);
  const [contractOf, setContractOf] = useState<StaffRow | null>(null);
  const [away, setAway] = useState<"conge" | "absence" | null>(null);
  const [cards, setCards] = useState<Set<string> | null>(null);
  const action = useAction();
  useAutoOpen("nouveau", () => { if (canEdit) setHiring(true); });
  useAutoOpen("conge", () => { if (canEdit) setAway("conge"); });
  useAutoOpen("filtre", () => { setGroup("regler"); setQuery(""); });
  const reload = () => { list.reload(); requests.reload(); onChanged(); };

  const all = list.rows ?? [];
  const present = all.filter((row) => row.statut !== "SORTI");
  const pool = gone ? all : present;
  const count = (value: Group) => pool.filter((row) => inGroup(row, value)).length;
  const choices = GROUPS.map((item) => ({ ...item, count: count(item.value) })).filter((item) => item.value === "tous" || item.value === group || item.count > 0);
  const { rows, near } = searchIn(query.trim() ? pool : pool.filter((row) => inGroup(row, group)), query, (row) => [personName(row), row.matricule, row.telephone, jobOf(row)]);

  const decide = (leave: Leave, approuve: boolean) =>
    action.run(async () => {
      if (!(await decideLeave(leave, approuve))) return;
      toast(approuve ? "Congé accordé." : "Congé refusé.");
      reload();
    });
  const printList = () =>
    void printTask("Préparation de la liste du personnel…", () =>
      rosterPdf({
        title: "LISTE DU PERSONNEL",
        subtitle: `${GROUPS.find((item) => item.value === group)?.label} · ${rows.length} ${rows.length > 1 ? "personnes" : "personne"}`,
        columns: [{ label: "N°", width: 10 }, { label: "Nom et prénom", width: 62 }, { label: "Travail", width: 72 }, { label: "Téléphone", width: 36 }],
        rows: rows.map((row, index) => [String(index + 1), personName(row), jobOf(row), phoneText(row.telephone)]),
        fileName: "liste-du-personnel.pdf",
      })).catch(() => undefined);
  const printCards = () =>
    action.run(async () => {
      if (!cards?.size) return;
      const chosen = present.filter((row) => cards.has(row.id));
      await printStaffCards(chosen.map((row) => row.id), { fileName: chosen.length === 1 ? `carte-${chosen[0].matricule}.pdf` : "cartes-du-personnel.pdf" });
      setCards(null);
    });

  return (
    <>
      <PageActions>
        <ActionMenu label="Autres actions" actions={[
          ...(canEdit ? [{ label: "Noter un congé", hint: "Annuel, maladie, maternité, permission", icon: Palmtree, onClick: () => setAway("conge") }, { label: "Noter une absence", hint: "Excusée, ou retirée du salaire", icon: CalendarOff, onClick: () => setAway("absence") }] : []),
          { label: "Imprimer la liste", hint: "Noms, travail et téléphones", icon: FileText, onClick: printList },
          ...(canEdit ? [{ label: "Imprimer les cartes", hint: "Pour noter les heures d'arrivée et de départ", icon: IdCard, onClick: () => { setGone(false); setCards(new Set(rows.filter((row) => row.statut !== "SORTI").map((row) => row.id))); } }] : []),
        ]} />
        {canEdit && <button type="button" className="primary-button compact" onClick={() => setHiring(true)}><UserPlus size={18} aria-hidden="true" /> Ajouter un employé</button>}
      </PageActions>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}
      {canEdit && Boolean(requests.data?.length) && (
        <section className="list-group">
          <h2>Congés à accepter ou refuser <b>{requests.data!.length}</b></h2>
          <ul className="todo-cards">
            {requests.data!.map((leave) => <LeaveRequest key={leave.id} leave={leave} name={leave.employe ? personName(leave.employe) : undefined} own={Boolean(user && leave.employe && (leave.employe as StaffRow & { utilisateurId?: string | null }).utilisateurId === user.id)} busy={action.busy} onDecide={(approuve) => void decide(leave, approuve)} />)}
          </ul>
        </section>
      )}
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, travail ou téléphone" near={near} />
        <Filters label="Lesquels ?" value={query.trim() ? "" : group} onChange={(value) => { setGroup(value); setQuery(""); }} choices={choices} />
        {all.length > present.length && !cards && <label className="check-line inline"><input type="checkbox" checked={gone} onChange={() => setGone(!gone)} /><span>Voir aussi ceux qui ont quitté l&apos;école</span></label>}
      </div>
      {list.error && !list.rows && <p className="notice warn">{list.error}</p>}
      {cards && <p className="notice"><span>Décochez ceux dont la carte n&apos;est pas à imprimer.</span><button type="button" className="link-button" onClick={() => setCards(null)}>Annuler</button></p>}
      <ListRows key={`${group}|${query}|${gone}|${Boolean(cards)}`}
        items={list.rows ? rows.map((row): ListItem<StaffRow> => ({ key: row.id, name: personName(row), detail: jobOf(row), marks: staffMarks(row), row })) : list.error ? [] : null}
        choice={cards ? { chosen: cards, onChange: setCards } : undefined}
        onOpen={cards ? undefined : (row) => navigateTo(pathForEmployee(row.id))}
        tail={(row) => canEdit && !cards && toSettle(row) ? <button type="button" className="secondary-button" onClick={() => setContractOf(row)}>{contractState(row.contrats ?? []).kind === "aucun" ? "Faire son contrat" : "Renouveler"}</button> : null}
        empty={query ? <p>Personne ne correspond à « {query} ».</p> : group === "regler" ? <p>Tout le monde a un contrat.</p> : <><p>{all.length ? "Personne ici." : "Aucun employé pour l'instant."}</p>{canEdit && !all.length && <button type="button" className="primary-button compact" onClick={() => setHiring(true)}>Ajouter un employé</button>}</>} />
      {cards && <ChosenBar count={cards.size} noun={["carte", "cartes"]} onClear={() => setCards(null)}><button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void printCards()}>{action.busy ? "Préparation…" : "Imprimer"}</button></ChosenBar>}
      {hiring && <HireWindow user={user} onClose={() => setHiring(false)} onCreated={(id) => { setHiring(false); reload(); navigateTo(pathForEmployee(id)); }} />}
      {away && <AwayFor kind={away} people={list.rows ? present : null} user={user} onClose={() => setAway(null)} onSaved={reload} />}
      {contractOf && <ContractFor id={contractOf.id} onClose={() => setContractOf(null)} onSaved={reload} />}
    </>
  );
}
