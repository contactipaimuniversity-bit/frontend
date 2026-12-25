"use client";

import { useState } from "react";
import { BadgeDollarSign, CalendarOff, Check, ClipboardList, DoorOpen, FilePlus2, FileX2, IdCard, KeyRound, Palmtree, PencilLine, Repeat, Undo2 } from "lucide-react";
import { DocumentsPanel } from "@/components/documents-panel";
import { askConfirm, toast } from "@/components/feedback";
import { StaffPay } from "@/components/staff-pay";
import { AbsenceWindow, AccountWindow, ContractWindow, EndWindow, LeaveRequest, LeaveWindow, PayWindow, StaffIdentityWindow, cancelLeave, decideLeave } from "@/components/staff-windows";
import { ListItem, ListRows } from "@/components/student-rows";
import { ActionMenu, BackButton, Facts, LoadingBlock, MenuAction, send, useAction, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { printStaffCards } from "@/lib/cards";
import { localDay } from "@/lib/periods";
import { navigateTo, pathForEvaluation } from "@/lib/routes";
import { Contract, Leave, Staff, StaffAbsence, contractStart, contractState, contractText, dayWords, daysText, endReason, fullDay, jobOf, leaveMark, leaveText, monthPaid, payText } from "@/lib/staff";
import { User, formatDate, fullName, paymentModeLabel } from "@/lib/types";
import { de, phoneText } from "@/lib/words";

// La fiche d'un employé, une seule pour tout : ce qu'il reste à faire, son
// contrat, ses congés, ses papiers. Chaque bouton termine sa tâche ici même.

type Tab = "resume" | "contrat" | "conges" | "papiers";
type Window = "identite" | "compte" | "contrat" | "renouveler" | "paye" | "fin" | "depart" | "conge" | "absence";
const STAFF_PATH = "/personnel?vue=dossiers";
const PAPERS = ["Contrat signé", "Pièce d'identité", "Diplôme", "CV", "Attestation CNSS", "Relevé bancaire", "Certificat médical"];
type Away = { key: string; day: string; leave?: Leave; absence?: StaffAbsence };

export function StaffSheetPage({ id, user, refreshSignal, onChanged }: { id: string; user: User | null; refreshSignal: number; onChanged: () => void }) {
  const sheet = useLoad<Staff>(`/rh/employes/${id}`, refreshSignal);
  const canEdit = hasAccess(user, "hr", "edit");
  const [open, setOpen] = useState<Window | null>(null);
  const action = useAction();
  const tabs: Array<[Tab, string]> = [["resume", "Résumé"], ["contrat", "Contrat et paye"], ["conges", "Congés et absences"], ["papiers", "Papiers"]];
  const [tab, openTab] = useSection(tabs.map(([key]) => key), true);
  const staff = sheet.data;
  if (!staff)
    return (
      <div className="content-scroll sheet">
        <BackButton to={STAFF_PATH} />
        {sheet.error ? <p className="notice warn">{sheet.error}</p> : <LoadingBlock lines={7} />}
      </div>
    );

  const name = fullName(staff);
  const gone = staff.statut === "SORTI";
  const own = Boolean(user && staff.utilisateurId === user.id);
  const { kind, contract } = contractState(staff.contrats);
  const requests = staff.conges.filter((leave) => leave.statut === "DEMANDE");
  const saved = (next: Staff) => { sheet.setData(next); onChanged(); };
  const run = (work: () => Promise<Staff | null>, done: string) => action.run(async () => { const next = await work(); if (next) { saved(next); toast(done); } });
  const card = async (renouveler: boolean) => {
    if (renouveler && !(await askConfirm({ title: "Remplacer sa carte ?", message: "L'ancienne carte ne marchera plus.", confirmLabel: "Imprimer la nouvelle", danger: true }))) return;
    void action.run(async () => { await printStaffCards([staff.id], { renouveler, fileName: `carte-${staff.matricule}.pdf` }); });
  };
  const back = async () => {
    if (await askConfirm({ title: `Retour ${de(name)} ?`, message: "Son nom revient dans la liste. Il restera à faire son contrat.", confirmLabel: "Noter son retour" })) void run(() => send<Staff>(`/rh/employes/${staff.id}/reintegration`, "POST", {}, true), "Retour noté.");
  };

  const more: MenuAction[] = !canEdit ? [] : gone ? [{ label: "Retour à l'école", hint: "Son nom revient dans la liste", icon: Undo2, onClick: () => void back() }] : [
    { label: "Noter une absence", hint: "Une journée ou plus, excusée ou non", icon: CalendarOff, onClick: () => setOpen("absence") },
    ...(contract ? [{ label: "Changer sa paye", hint: "Augmentation ou nouvel accord", icon: BadgeDollarSign, onClick: () => setOpen("paye") }] : []),
    { label: contract ? "Faire un autre contrat" : "Faire son contrat", icon: FilePlus2, onClick: () => setOpen("contrat") },
    { label: "Imprimer sa carte", hint: "Pour noter ses heures d'arrivée et de départ", icon: IdCard, onClick: () => void card(false) },
    { label: "Remplacer une carte perdue", hint: "L'ancienne carte ne marchera plus", icon: Repeat, onClick: () => void card(true) },
    { label: "Corriger ses informations", hint: "Nom, téléphone, travail, CNSS", icon: PencilLine, onClick: () => setOpen("identite") },
    ...(hasAccess(user, "evaluations") && staff.categorie !== "ENSEIGNANT_VACATAIRE" ? [{ label: "Ses missions et ses notes", hint: "Fiche de poste, objectifs et évaluation", icon: ClipboardList, onClick: () => navigateTo(pathForEvaluation(staff.id)) }] : []),
    ...(user?.role === "admin" ? [{ label: "Choisir son compte", hint: "Pour entrer dans le logiciel", icon: KeyRound, onClick: () => setOpen("compte") }] : []),
    ...(contract ? [{ label: "Arrêter le contrat", icon: FileX2, danger: true, onClick: () => setOpen("fin") }] : []),
    { label: "Départ de l'école", hint: "Son nom sort de la liste, rien n'est effacé", icon: DoorOpen, danger: true, onClick: () => setOpen("depart") },
  ];
  const lead = !canEdit || gone ? null
    : kind === "aucun" ? <button type="button" className="primary-button compact" onClick={() => setOpen(staff.contrats.length ? "renouveler" : "contrat")}><FilePlus2 size={18} aria-hidden="true" /> Faire son contrat</button>
    : <button type="button" className="primary-button compact" onClick={() => setOpen("conge")}><Palmtree size={18} aria-hidden="true" /> Noter un congé</button>;

  // Congés et absences ensemble, du plus récent au plus ancien.
  const away: Away[] = [
    ...staff.conges.map((leave) => ({ key: leave.id, day: localDay(leave.dateDebut), leave })),
    ...staff.absences.map((absence) => ({ key: absence.id, day: localDay(absence.date), absence })),
  ].sort((first, second) => second.day.localeCompare(first.day));
  const awayRow = (item: Away): ListItem<Away> => item.leave
    ? { key: item.key, name: leaveText(item.leave), detail: [daysText(item.leave.jours), item.leave.motif, item.leave.commentaireDecision].filter(Boolean).join(". "), marks: [leaveMark(item.leave)], row: item }
    : { key: item.key, name: `Absence, le ${dayWords(item.day)}`, detail: [daysText(Number(item.absence!.jours)), item.absence!.motif].filter(Boolean).join(". "), marks: [item.absence!.justifiee ? { text: "Excusée", tone: "off" } : { text: "Retirée du salaire", tone: "bad" }], row: item };
  const removeAbsence = async (absence: StaffAbsence) => {
    if (await askConfirm({ title: "Effacer cette absence ?", message: `Le ${dayWords(absence.date)}, ${daysText(Number(absence.jours))}.`, confirmLabel: "Effacer", danger: true })) void run(() => send<Staff>(`/rh/absences/${absence.id}`, "DELETE", undefined, true), "Absence effacée.");
  };
  const awayTail = ({ leave, absence, day }: Away) => !canEdit || ((absence || (leave?.type === "SANS_SOLDE" && leave.statut === "APPROUVE")) && monthPaid(staff, day)) ? null
    : absence ? <button type="button" className="link-button danger row-link" disabled={action.busy} onClick={() => void removeAbsence(absence)}>Effacer</button>
    : leave && ["DEMANDE", "APPROUVE"].includes(leave.statut) ? <button type="button" className="link-button danger row-link" disabled={action.busy} onClick={() => void run(() => cancelLeave(leave), "Congé annulé.")}>Annuler</button> : null;

  const settle = kind !== "ok" && !gone;
  // Un contrat arrêté se refait ; un contrat qui finit se renouvelle.
  const settleLabel = kind === "aucun" ? "Faire son contrat" : "Renouveler";
  return (
    <div className="content-scroll sheet">
      <BackButton to={STAFF_PATH} />
      <header className="sheet-head">
        <span className="sheet-photo sheet-letters" aria-hidden="true">{`${staff.prenom[0] ?? ""}${staff.nom[0] ?? ""}`}</span>
        <div className="sheet-who">
          <h1>{name}</h1>
          <p>{gone ? `A quitté l'école${staff.dateSortie ? ` le ${dayWords(staff.dateSortie)}` : ""}${staff.motifSortie ? `. ${staff.motifSortie}` : ""}` : jobOf(staff)}</p>
          <p className="sheet-ids"><span>Matricule {staff.matricule}</span>{staff.telephone && <a href={`tel:${staff.telephone}`}>{phoneText(staff.telephone)}</a>}</p>
        </div>
        <div className="sheet-actions">{lead}{more.length > 0 && <ActionMenu label="Autres actions" actions={more} />}</div>
      </header>
      <nav className="page-tabs" aria-label={`Fiche ${de(name)}`}>
        <div className="page-tabs-list">
          {tabs.map(([key, label]) => <button key={key} type="button" className={`page-tab${key === tab ? " current" : ""}`} aria-current={key === tab ? "page" : undefined} onClick={() => openTab(key)}>{label}</button>)}
        </div>
      </nav>
      {action.error && <p className="form-error" role="alert">{action.error}</p>}

      {tab === "resume" && (
        <>
          <section className="sheet-part">
            <h2>À faire</h2>
            {settle || requests.length ? (
              <ul className="todo-cards">
                {settle && (
                  <li className={kind === "bientot" ? "warn" : "alert"}>
                    <i aria-hidden="true" />
                    <span><strong>{kind === "aucun" ? "Pas de contrat" : kind === "fini" ? `Contrat fini le ${dayWords(contract?.dateFin ?? "")}` : `Contrat jusqu'au ${dayWords(contract?.dateFin ?? "")}`}</strong><small>{kind === "bientot" ? "Après cette date, plus aucun salaire ne sera calculé." : "Sans contrat, aucun salaire ne peut être calculé."}</small></span>
                    {canEdit && <button type="button" className={kind === "bientot" ? "secondary-button" : "primary-button compact"} onClick={() => setOpen(staff.contrats.length ? "renouveler" : "contrat")}>{settleLabel}</button>}
                  </li>
                )}
                {requests.map((leave) => canEdit
                  ? <LeaveRequest key={leave.id} leave={leave} own={own} busy={action.busy} onDecide={(approuve) => void run(() => decideLeave({ ...leave, employe: { ...staff, conges: undefined } }, approuve), approuve ? "Congé accordé." : "Congé refusé.")} />
                  : <li key={leave.id} className="warn"><i aria-hidden="true" /><span><strong>Congé demandé</strong><small>{leaveText(leave)}</small></span></li>)}
              </ul>
            ) : <p className="todo-done"><Check size={20} aria-hidden="true" /> {gone ? "Rien à faire : cette personne a quitté l'école." : "Tout est en ordre."}</p>}
          </section>
          <section className="sheet-part">
            <h2>Informations</h2>
            <Facts items={[
              ["Paye", contract ? payText(contract) : null],
              ["Contrat", contract ? contractText(contract, staff.contrats) : null],
              ["Congés restants cette année", gone ? null : daysText(Math.max(0, staff.soldeConges.disponible))],
              ["Travaille ici depuis", `le ${fullDay(staff.dateEmbauche)}`],
              ["Ses cours", staff.cours.length ? staff.cours.map((course) => `${course.matiere.nom} (${course.classe.filiere.code} ${course.classe.niveau}${course.classe.groupe === "A" ? "" : ` ${course.classe.groupe}`})`).join(", ") : null],
              ["Payer en", `${paymentModeLabel(staff.modePaiement)}${staff.coordonneesPaiement ? `, ${staff.coordonneesPaiement}` : ""}`],
              ["Naissance", staff.dateNaissance ? formatDate(staff.dateNaissance) : null],
              ["Adresse", staff.adresse],
              ["Adresse email", staff.email],
              ["Numéro CNSS", staff.numeroCnss],
              ["Compte dans le logiciel", staff.utilisateur?.email],
            ]} />
            {canEdit && !gone && <button type="button" className="link-button" onClick={() => setOpen("identite")}><PencilLine size={17} aria-hidden="true" /> Corriger ou compléter</button>}
          </section>
        </>
      )}

      {tab === "contrat" && (
        <>
          <section className="sheet-part">
            <h2>Contrat</h2>
            {contract ? (
              <>
                <p className="big-money"><strong>{payText(contract)}</strong></p>
                <p className="quiet-note">{contractText(contract, staff.contrats)}.{contractStart(contract, staff.contrats) !== localDay(contract.dateDebut) && ` Cette paye depuis le ${fullDay(contract.dateDebut)}.`}</p>
              </>
            ) : <p className="quiet-note">{gone ? "Plus de contrat." : "Pas de contrat en cours."}</p>}
            {canEdit && !gone && (
              <div className="sheet-links">
                {contract && <button type="button" className="secondary-button" onClick={() => setOpen("paye")}>Changer sa paye</button>}
                {settle && <button type="button" className="secondary-button" onClick={() => setOpen(staff.contrats.length ? "renouveler" : "contrat")}>{settleLabel}</button>}
              </div>
            )}
            <PastContracts contracts={staff.contrats.filter((item) => item !== contract)} />
          </section>
          <StaffPay staff={staff} user={user} onSaved={saved} />
        </>
      )}

      {tab === "conges" && (
        <section className="sheet-part">
          <h2>Congés et absences</h2>
          {!gone && <p className="big-money"><strong>{daysText(Math.max(0, staff.soldeConges.disponible))}</strong> de congé {staff.soldeConges.disponible >= 2 ? "restants" : "restant"} cette année{staff.soldeConges.pris ? `, ${daysText(staff.soldeConges.pris)} déjà pris` : ""}</p>}
          {canEdit && !gone && <div className="sheet-links"><button type="button" className="secondary-button" onClick={() => setOpen("conge")}>Noter un congé</button><button type="button" className="secondary-button" onClick={() => setOpen("absence")}>Noter une absence</button></div>}
          <ListRows faces={false} items={away.map(awayRow)} tail={awayTail} empty={<p>Aucun congé, aucune absence.</p>} />
        </section>
      )}

      {tab === "papiers" && (
        <section className="sheet-part">
          <h2>Papiers</h2>
          <DocumentsPanel target="EMPLOYE" id={staff.id} canEdit={canEdit} suggestions={PAPERS} />
        </section>
      )}

      {open === "identite" && <StaffIdentityWindow staff={staff} onClose={() => setOpen(null)} onSaved={saved} />}
      {open === "compte" && <AccountWindow staff={staff} onClose={() => setOpen(null)} onSaved={saved} />}
      {(open === "contrat" || open === "renouveler") && <ContractWindow staff={staff} renew={open === "renouveler"} onClose={() => setOpen(null)} onSaved={saved} />}
      {open === "paye" && contract && <PayWindow staff={staff} contract={contract} onClose={() => setOpen(null)} onSaved={saved} />}
      {(open === "fin" || open === "depart") && <EndWindow staff={staff} contract={open === "fin" ? contract : undefined} onClose={() => setOpen(null)} onSaved={saved} />}
      {open === "conge" && <LeaveWindow staff={staff} user={user} onClose={() => setOpen(null)} onSaved={saved} />}
      {open === "absence" && <AbsenceWindow staff={staff} onClose={() => setOpen(null)} onSaved={saved} />}
    </div>
  );
}

function PastContracts({ contracts }: { contracts: Contract[] }) {
  if (!contracts.length) return null;
  return (
    <details className="sheet-more">
      <summary>Voir ses contrats et payes d&apos;avant</summary>
      <ul className="unit-lines money">
        {contracts.map((item) => <li key={item.id}><span><strong>{payText(item)}</strong><small>{contractText(item)}{endReason(item) ? `. Fin : ${endReason(item)}` : ""}</small></span></li>)}
      </ul>
    </details>
  );
}
