"use client";

import { ReactNode, useEffect, useEffectEvent, useState } from "react";
import { BadgeCheck, Camera, Check, ChevronRight, DoorOpen, FileBadge, GraduationCap, IdCard, KeyRound, PencilLine, Repeat, School, Trash2, UserPlus, Wallet } from "lucide-react";
import { IdentityModal } from "@/components/person-fields";
import { DecisionModal, InterviewModal, ScholarshipTab } from "@/components/scholarship-tab";
import { CollectModal } from "@/components/collect-modal";
import { makeFree } from "@/components/free-fee";
import { OwedWindow } from "@/components/owed-window";
import { MoneyTab } from "@/components/student-money";
import { PiecesTab } from "@/components/student-pieces";
import { SchoolTab } from "@/components/student-school";
import { CallHistory, CallModal, ProspectModal, callResult } from "@/components/prospect-windows";
import { PhotoFrame } from "@/components/student-photo";
import { AccessCodeModal, CertificatesModal, PhotoModal, PlaceModal, StudiesModal, markLeft, printCards, removeRecord } from "@/components/student-windows";
import { ActionMenu, BackButton, Facts, LoadingBlock, MenuAction, messageOf, useLoad, useSection } from "@/components/ui-kit";
import { toast } from "@/components/feedback";
import { hasAccess } from "@/lib/access";
import { owedNames, owedToday } from "@/lib/dues";
import { NEW_APPLICATION_PATH, NEW_STUDENT_PATH, navigateTo, pathForView } from "@/lib/routes";
import { PersonSheet, SheetApplication, SheetEnrollment, left, requestedLevel, sheetPath } from "@/lib/students";
import { TuitionPlan, User, ViewName, formatDate, formatMoney, fullName } from "@/lib/types";
import { de, momentText, phoneText } from "@/lib/words";

// La fiche d'une personne, une seule pour tout : on y voit ce qui reste à
// faire, et chaque chose à faire a son bouton, qui la termine sur place.

type Tab = "resume" | "paiements" | "pieces" | "scolarite" | "bourse" | "appels";
type Window = "appel" | "interet" | "encaisser" | "addition" | "code" | "certificats" | "classe" | "etudes" | "photo" | "identite" | "entretien" | "decision";
type Todo = { key: string; text: string; detail?: string; tone: "alert" | "warn"; label?: string; run?: () => void; /** Toucher le texte montre le détail. */ look?: () => void; /** Ce qu'on fait plus rarement, à côté du bouton. */ other?: { label: string; run: () => void } };

export function useRights(user: User | null) {
  const edit = (...areas: Parameters<typeof hasAccess>[1][]) => areas.some((area) => hasAccess(user, area, "edit"));
  return {
    collect: edit("payments"),
    money: hasAccess(user, "payments"),
    offer: edit("tuition-adjustments"),
    enroll: edit("enrollments"),
    scholarships: edit("scholarships"),
    people: edit("people"),
    classes: edit("enrollments", "academics"),
    photo: edit("people", "scholarships", "enrollments"),
    codes: edit("people", "enrollments"),
    school: hasAccess(user, "deliberations") || hasAccess(user, "academics"),
    certificates: hasAccess(user, "certificates") || hasAccess(user, "enrollments") || hasAccess(user, "academics"),
  };
}

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;
/** Une demande qui attend encore quelque chose : un entretien, une décision ou une inscription. */
const openApplication = (item: SheetApplication) => ["EN_ATTENTE", "ENTRETIEN_PROGRAMME", "EN_DELIBERATION"].includes(item.statut) || (item.statut === "ACCEPTEE" && !item.inscriptions.length);

export function StudentSheetPage({ id, user, refreshSignal, onChanged, onKind }: { id: string; user: User | null; refreshSignal: number; onChanged: () => void; onKind: (view: ViewName) => void }) {
  const sheet = useLoad<PersonSheet>(sheetPath(id), refreshSignal);
  const can = useRights(user);
  const [open, setOpen] = useState<Window | null>(null);
  const [year, setYear] = useState<string | null>(null);
  const [allTodos, setAllTodos] = useState(false);
  const [calls, setCalls] = useState(0);
  const data = sheet.data;
  const enrollments = data?.inscriptions ?? [];
  const enrollment = enrollments.find((item) => item.inscriptionId === year) ?? enrollments.find((item) => !left(item)) ?? enrollments[0];
  // Le détail de ce que l'étudiant doit : lu seulement s'il doit quelque chose.
  const owes = enrollment && !left(enrollment) && enrollment.argent && enrollment.argent.aujourdhui > 0 ? enrollment.argent : null;
  const plan = useLoad<TuitionPlan>(owes ? `/frais-scolarite/inscriptions/${enrollment.inscriptionId}` : null, refreshSignal);
  const owed = owes ? owedToday(owes, plan.data?.inscriptionId === enrollment.inscriptionId ? plan.data : null) : [];
  const applications = data?.demandes ?? [];
  const application = applications.find(openApplication);
  const seesPieces = Boolean(enrollment || applications.length);
  const tabs: Array<[Tab, string]> = [
    ["resume", "Résumé"],
    ...(can.money && (enrollment || applications.length) ? [["paiements", "Paiements"] as [Tab, string]] : []),
    ...(seesPieces ? [["pieces", "Pièces"] as [Tab, string]] : []),
    ...(can.school && enrollment ? [["scolarite", "Classe et notes"] as [Tab, string]] : []),
    ...(applications.length ? [["bourse", "Bourse"] as [Tab, string]] : []),
    ...(data?.prospect && hasAccess(user, "prospects") ? [["appels", "Appels"] as [Tab, string]] : []),
  ];
  const [tab, openTab] = useSection(tabs.map(([key]) => key), true);
  // Le menu montre la bonne rubrique : un étudiant n'est pas un candidat.
  const kind: ViewName = !data || enrollment ? "Étudiants" : applications.length ? "Demandes de bourse" : data.prospect ? "Prospects" : "Personnes";
  const tellKind = useEffectEvent(onKind);
  useEffect(() => tellKind(kind), [kind]);
  const listPath = enrollment ? pathForView("Étudiants") : applications.length ? pathForView("Demandes de bourse") : pathForView("Personnes");
  if (!data || !data.personne)
    return (
      <div className="content-scroll sheet">
        <BackButton to={pathForView("Étudiants")} />
        {sheet.error ? <p className="notice warn">{sheet.error}</p> : <LoadingBlock lines={7} />}
      </div>
    );

  const person = data.personne;
  const changed = () => { sheet.reload(); plan.reload(); onChanged(); };
  const gone = enrollment ? left(enrollment) : false;
  const enrollPath = `${NEW_STUDENT_PATH}?${application?.statut === "ACCEPTEE" ? `demande=${application.id}` : `personne=${person.id}`}`;
  const card = async (renew = false) => {
    if (!enrollment) return;
    try {
      const missing = await printCards([enrollment], person.matricule ?? person.nom, renew);
      if (missing[0]) toast(`Pas de carte : ${missing[0].raison}.`, "error");
      changed();
    } catch (failure) {
      toast(messageOf(failure, "La carte n'a pas pu être préparée."), "error");
    }
  };

  // Ce qui reste à faire, le plus pressant d'abord.
  const todos: Todo[] = [];
  if (application) {
    if (application.statut === "ACCEPTEE") todos.push({ key: "inscrire", tone: "alert", text: `Bourse accordée : ${application.typeBourse?.nom ?? "à préciser"}`, detail: "Il reste à faire son inscription.", ...(can.enroll ? { label: "Inscrire", run: () => navigateTo(enrollPath) } : {}) });
    else if (application.statut === "EN_ATTENTE") todos.push({ key: "entretien", tone: "warn", text: "Entretien pas encore fixé", detail: "Pour sa demande de bourse.", ...(can.scholarships ? { label: "Fixer l'entretien", run: () => setOpen("entretien") } : {}) });
    else todos.push({ key: "decision", tone: "warn", text: application.dateEntretien ? `Entretien le ${momentText(application.dateEntretien)}` : "Décision à prendre", detail: application.equipeEntretien ? `Avec ${application.equipeEntretien}.` : "Pour sa demande de bourse.", ...(can.scholarships ? { label: "Décider", run: () => setOpen("decision") } : {}) });
    if ((application.frais ?? 0) > 0) todos.push({
      key: "depot", tone: "alert", text: `Frais de dépôt : ${formatMoney(application.frais ?? 0)} à payer`,
      ...(can.collect ? { label: "Encaisser", run: () => setOpen("encaisser") } : {}),
      ...(can.offer ? { other: { label: "Rendre gratuit", run: () => void makeFree(person, application.id, { left: application.frais ?? 0 }).then((done) => { if (done) changed(); }) } } : {}),
    });
  }
  if (enrollment && !gone) {
    const money = enrollment.argent;
    if (owes) todos.push({ key: "argent", tone: "alert", text: `Doit ${formatMoney(owes.aujourdhui)}`, detail: owedNames(owed), look: () => setOpen("addition"), ...(can.collect ? { label: "Encaisser", run: () => setOpen("encaisser") } : {}) });
    if (money?.enTrop && can.collect) todos.push({ key: "trop", tone: "warn", text: `${formatMoney(money.enTrop)} payés en trop`, detail: "À rendre, ou à garder pour payer autre chose.", label: "Régler", run: () => openTab("paiements") });
    if (!enrollment.filiereConnue) todos.push({ key: "filiere", tone: "alert", text: "Filière à choisir", detail: `« ${enrollment.filiere} » n'est pas dans la liste de l'école.`, ...(can.enroll ? { label: "Choisir la filière", run: () => setOpen("etudes") } : {}) });
    else if (!enrollment.classe) todos.push({ key: "classe", tone: "alert", text: "Pas encore de classe", detail: "Son nom n'est dans aucune liste d'appel.", ...(can.classes ? { label: "Mettre en classe", run: () => setOpen("classe") } : {}) });
  }
  // Une personne seulement intéressée : la suite dépend de l'appel.
  const interest = !enrollment && !applications.length ? data.prospect : null;
  const canCall = hasAccess(user, "prospects", "edit");
  if (interest && interest.statutRelance === "A_RELANCER") todos.push({ key: "appel", tone: "warn", text: "À appeler", detail: interest.intention ?? undefined, ...(canCall ? { label: "Noter l'appel", run: () => setOpen("appel") } : {}) });
  if (interest && interest.statutRelance === "CONVERTI") todos.push({ key: "inscription", tone: "alert", text: "Veut s'inscrire", ...(can.enroll ? { label: "Inscrire", run: () => navigateTo(enrollPath) } : can.scholarships ? { label: "Demander une bourse", run: () => navigateTo(`${NEW_APPLICATION_PATH}?personne=${person.id}`) } : {}) });
  const missingPieces = (enrollment && !gone ? enrollment.piecesManquantes : application?.piecesManquantes) ?? [];
  if (missingPieces.length) todos.push({ key: "pieces", tone: "warn", text: plural(missingPieces.length, "pièce à apporter", "pièces à apporter"), detail: missingPieces.join(", "), label: can.enroll || can.scholarships ? "Cocher les pièces" : "Voir les pièces", run: () => openTab("pieces") });
  if (enrollment && !gone) {
    // La carte, le code et la photo : seulement pour qui peut s'en occuper.
    if (!enrollment.carte && person.matricule) { if (can.classes) todos.push({ key: "carte", tone: "warn", text: "Carte d'étudiant à imprimer", label: "Imprimer la carte", run: () => void card() }); }
    else if (!person.matricule && !(enrollment.argent && enrollment.argent.inscription > 0) && enrollment.filiereConnue) todos.push({ key: "matricule", tone: "warn", text: "Pas encore de matricule", detail: enrollment.manqueMatricule[0] });
    if (can.codes && data.acces === "AUCUN" && person.matricule) todos.push({ key: "code", tone: "warn", text: "Code de l'application à donner", detail: "Pour voir ses notes et ses paiements sur son téléphone.", label: "Donner le code", run: () => setOpen("code") });
    if (can.photo && !person.photoUrl) todos.push({ key: "photo", tone: "warn", text: "Photo à ajouter", detail: "Elle est imprimée sur sa carte.", label: "Ajouter la photo", run: () => setOpen("photo") });
  }
  const shownTodos = allTodos ? todos : todos.slice(0, 4);

  const more: MenuAction[] = [
    ...(enrollment && !gone && can.classes && person.matricule ? [{ label: enrollment.carte ? "Réimprimer la carte" : "Imprimer la carte", hint: "Recto verso, sur du papier épais", icon: IdCard, onClick: () => void card() }] : []),
    ...(enrollment && !gone && enrollment.carte && can.classes ? [{ label: "Remplacer une carte perdue", hint: "L'ancienne carte ne marchera plus", icon: Repeat, onClick: () => void card(true) }] : []),
    ...(person.matricule && can.codes ? [{ label: "Donner un code d'accès", hint: "Pour l'application étudiant", icon: KeyRound, onClick: () => setOpen("code") }] : []),
    ...((enrollment || applications.some((item) => item.statut === "ACCEPTEE")) && can.certificates ? [{ label: "Imprimer un certificat", hint: "Scolarité, inscription ou bourse", icon: FileBadge, onClick: () => setOpen("certificats") }] : []),
    ...(can.photo ? [{ label: "Changer la photo", icon: Camera, onClick: () => setOpen("photo") }] : []),
    ...(can.people ? [{ label: "Corriger ses informations", hint: "Nom, téléphone, naissance, tuteur", icon: PencilLine, onClick: () => setOpen("identite") }] : []),
    ...(enrollment && !gone && can.enroll ? [{ label: "Changer de filière ou de niveau", hint: "La classe suit toute seule", icon: GraduationCap, onClick: () => setOpen("etudes") }] : []),
    ...(enrollment && !gone && enrollment.classe && hasAccess(user, "academics", "edit") ? [{ label: "Changer de classe", hint: "Même filière, autre classe", icon: School, onClick: () => setOpen("classe") }] : []),
    ...(!application && can.enroll && enrollment ? [{ label: "Inscrire pour une autre année", icon: UserPlus, onClick: () => navigateTo(`${NEW_STUDENT_PATH}?personne=${person.id}`) }] : []),
    ...(!application && !enrollment && can.scholarships ? [{ label: "Demander une bourse", icon: BadgeCheck, onClick: () => navigateTo(`${NEW_APPLICATION_PATH}?personne=${person.id}`) }] : []),
    ...(enrollment && can.enroll ? [{ label: gone ? "Retour à l'école" : "Départ de l'école", hint: gone ? "Son nom revient dans les listes" : "Son nom sort des listes, rien n'est effacé", icon: DoorOpen, onClick: () => void markLeft(person, enrollment).then((ok) => ok && changed()) }] : []),
    ...(enrollment && can.enroll ? [{ label: "Supprimer cette inscription", hint: "Seulement si elle a été faite par erreur", icon: Trash2, danger: true, onClick: () => void removeRecord({ kind: "inscription", id: enrollment.inscriptionId, name: `${fullName(person)}, ${enrollment.annee}` }).then((ok) => ok && (enrollments.length > 1 || applications.length ? changed() : navigateTo(listPath))) }] : []),
    ...(!enrollment && !applications.length && can.people ? [{ label: "Supprimer cette personne", hint: "Seulement si elle a été ajoutée par erreur", icon: Trash2, danger: true, onClick: () => void removeRecord({ kind: "personne", id: person.id, name: fullName(person) }).then((ok) => ok && navigateTo(listPath)) }] : []),
  ];

  const status = enrollment
    ? [gone ? "A quitté l'école" : enrollment.classe?.nom ?? `${enrollment.niveau}, sans classe`, enrollment.filiere, enrollment.annee].join(" · ")
    : application ? `Candidat à une bourse · ${application.filiereSouhaitee}, ${requestedLevel(application.niveauDemande)}`
    : applications[0]?.statut === "REFUSEE" ? "Demande de bourse refusée"
    : data.prospect ? `Personne intéressée${data.prospect.filiereSouhaitee ? ` · ${data.prospect.filiereSouhaitee}` : ""}` : "Pas encore inscrit à l'école";
  const primary: ReactNode = enrollment && !gone && can.collect ? <button type="button" className="primary-button compact" onClick={() => setOpen("encaisser")}><Wallet size={18} aria-hidden="true" /> Encaisser</button>
    : !enrollment && can.enroll && (!application || application.statut === "ACCEPTEE") ? <button type="button" className="primary-button compact" onClick={() => navigateTo(enrollPath)}><UserPlus size={18} aria-hidden="true" /> Inscrire</button> : null;

  return (
    <div className="content-scroll sheet">
      <BackButton to={listPath} />
      <header className="sheet-head">
        {can.photo
          ? <button type="button" className="sheet-photo" onClick={() => setOpen("photo")} aria-label={person.photoUrl ? "Changer la photo" : "Ajouter une photo"}><PhotoFrame owner={person} alt="" /><span aria-hidden="true"><Camera size={16} /></span></button>
          : <span className="sheet-photo"><PhotoFrame owner={person} alt={`Photo ${de(fullName(person))}`} /></span>}
        <div className="sheet-who">
          <h1>{fullName(person)}</h1>
          <p>{status}</p>
          <p className="sheet-ids">{enrollment && <span>{person.matricule ? `Matricule ${person.matricule}` : "Pas encore de matricule"}</span>}{person.telephone && <a href={`tel:${person.telephone}`}>{phoneText(person.telephone)}</a>}</p>
        </div>
        <div className="sheet-actions">{primary}<ActionMenu label="Autres actions" actions={more} /></div>
      </header>
      {enrollments.length > 1 && (
        <div className="pill-choices sheet-years" role="radiogroup" aria-label="Année">
          {enrollments.map((item) => <button key={item.inscriptionId} type="button" role="radio" aria-checked={item.inscriptionId === enrollment?.inscriptionId} onClick={() => setYear(item.inscriptionId)}>{item.annee}<small>{item.niveau}</small></button>)}
        </div>
      )}
      {tabs.length > 1 && (
        <nav className="page-tabs" aria-label={`Fiche ${de(fullName(person))}`}>
          <div className="page-tabs-list">
            {tabs.map(([key, label]) => <button key={key} type="button" className={`page-tab${key === tab ? " current" : ""}`} aria-current={key === tab ? "page" : undefined} onClick={() => openTab(key)}>{label}</button>)}
          </div>
        </nav>
      )}

      {tab === "resume" && (
        <>
          <section className="sheet-part">
            <h2>À faire</h2>
            {shownTodos.length ? (
              <ul className="todo-cards">
                {shownTodos.map((item) => (
                  <li key={item.key} className={item.tone}>
                    <i aria-hidden="true" />
                    {item.look
                      ? <button type="button" className="todo-look" onClick={item.look} title="Voir le détail"><span><strong>{item.text}</strong>{item.detail && <small>{item.detail}</small>}</span><ChevronRight size={20} aria-hidden="true" /></button>
                      : <span><strong>{item.text}</strong>{item.detail && <small>{item.detail}</small>}</span>}
                    {item.other && <button type="button" className="link-button" onClick={item.other.run}>{item.other.label}</button>}
                    {item.run && <button type="button" className={item.tone === "alert" ? "primary-button compact" : "secondary-button"} onClick={item.run}>{item.label}</button>}
                  </li>
                ))}
              </ul>
            ) : <p className="todo-done"><Check size={20} aria-hidden="true" /> {gone ? "Rien à faire : cette personne a quitté l'école." : enrollment || applications.length ? "Tout est en ordre." : "Rien pour l'instant."}</p>}
            {todos.length > shownTodos.length && <button type="button" className="link-button" onClick={() => setAllTodos(true)}>Voir {plural(todos.length - shownTodos.length, "autre chose", "autres choses")} à faire</button>}
          </section>
          <section className="sheet-part">
            <h2>Informations</h2>
            <Facts items={[
              ["Naissance", person.dateNaissance ? `${formatDate(person.dateNaissance)}${person.lieuNaissance ? ` à ${person.lieuNaissance}` : ""}` : null],
              ["Sexe", person.sexe === "F" ? "Féminin" : person.sexe === "M" ? "Masculin" : null],
              ["Adresse", [person.quartier, person.ville].filter(Boolean).join(", ")],
              ["Parent ou tuteur", [person.tuteurPrenom, person.tuteurNom].filter(Boolean).join(" ")],
              ["Téléphone du tuteur", person.tuteurTelephone ? <a href={`tel:${person.tuteurTelephone}`}>{phoneText(person.tuteurTelephone)}</a> : null],
              ["Bourse", enrollment?.bourse],
              ["Application étudiant", enrollment ? (data.acces === "ACTIF" ? "Utilisée" : data.acces === "CODE_REMIS" ? "Code donné, pas encore utilisé" : data.acces === "FERME" ? "Accès fermé" : null) : null],
              [enrollment ? "Inscription" : "Connu depuis", enrollment ? formatDate(enrollment.dateInscription) : formatDate(person.dateEnregistrement)],
            ]} />
            {can.people && <button type="button" className="link-button" onClick={() => setOpen("identite")}><PencilLine size={17} aria-hidden="true" /> Corriger ou compléter</button>}
          </section>
        </>
      )}
      {tab === "paiements" && <MoneyTab key={enrollment?.inscriptionId ?? person.id} person={person} enrollment={enrollment} applications={applications} user={user} signal={refreshSignal} onChanged={changed} />}
      {tab === "pieces" && <PiecesTab key={enrollment?.inscriptionId ?? person.id} enrollment={enrollment} applications={applications} user={user} onChanged={changed} />}
      {tab === "scolarite" && enrollment && <SchoolTab person={person} enrollment={enrollment} user={user} signal={refreshSignal} onPlace={() => setOpen("classe")} onCertificate={() => setOpen("certificats")} />}
      {tab === "appels" && data.prospect && (
        <section className="sheet-part">
          <h2>Appels</h2>
          <Facts items={[["Où on en est", callResult(data.prospect.statutRelance)], ["Filière qui l'intéresse", data.prospect.filiereSouhaitee], ["Ce que la personne veut", data.prospect.intention], ["A connu l'école par", data.prospect.sourceConnaissance]]} />
          {canCall && <div className="sheet-links"><button type="button" className="primary-button compact" onClick={() => setOpen("appel")}>Noter un appel</button><button type="button" className="link-button" onClick={() => setOpen("interet")}><PencilLine size={17} aria-hidden="true" /> Corriger</button></div>}
          <CallHistory prospectId={data.prospect.id} signal={calls} />
        </section>
      )}
      {tab === "bourse" && <ScholarshipTab person={person} applications={applications} user={user} onChanged={changed} />}

      {open === "appel" && data.prospect && <CallModal prospect={{ ...data.prospect, personne: person }} onClose={() => setOpen(null)} onSaved={() => { setCalls(calls + 1); changed(); }} />}
      {open === "interet" && data.prospect && <ProspectModal prospect={{ ...data.prospect, personne: person }} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "addition" && owes && <OwedWindow name={fullName(person)} lines={owed} total={owes.aujourdhui} onCollect={can.collect ? () => setOpen("encaisser") : undefined} onClose={() => setOpen(null)} />}
      {open === "encaisser" && <CollectModal user={user} personId={person.id} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "code" && <AccessCodeModal person={person} onClose={() => setOpen(null)} onChanged={changed} />}
      {open === "certificats" && <CertificatesModal person={person} enrollment={gone ? undefined : enrollment} applications={applications} user={user} onCollect={can.collect ? () => setOpen("encaisser") : undefined} onPlace={can.classes ? () => setOpen("classe") : undefined} onChanged={changed} onClose={() => setOpen(null)} />}
      {open === "classe" && enrollment && <PlaceModal person={person} enrollment={enrollment as SheetEnrollment} user={user} onChangeStudies={() => setOpen("etudes")} onLeave={can.enroll ? () => { setOpen(null); void markLeft(person, enrollment as SheetEnrollment).then((ok) => ok && changed()); } : undefined} onClose={() => setOpen(null)} onDone={changed} />}
      {open === "etudes" && enrollment && <StudiesModal person={person} enrollment={enrollment} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "photo" && <PhotoModal person={person} onClose={() => setOpen(null)} onChanged={changed} />}
      {open === "identite" && <IdentityModal person={person} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "entretien" && application && <InterviewModal person={person} application={application} onClose={() => setOpen(null)} onSaved={changed} />}
      {open === "decision" && application && <DecisionModal person={person} application={application} user={user} onClose={() => setOpen(null)} onSaved={changed} />}
    </div>
  );
}

