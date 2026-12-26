"use client";

import { ReactNode, useState } from "react";
import { ListChecks, SlidersHorizontal, UserPlus, X } from "lucide-react";
import { toast } from "@/components/feedback";
import { ChosenBar, StudentRows } from "@/components/student-rows";
import { GiveCodesModal, MissingCardsModal, Placed, PlacedModal, placeAll, printCards } from "@/components/student-windows";
import { StudentsListModal } from "@/components/students-list";
import { PageActions, PrintButton, SearchBox, messageOf, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import type { MissingCard } from "@/lib/cards";
import { citiesOf, cityOf } from "@/lib/cities";
import { NEW_STUDENT_PATH, navigateTo, pathForDossier, pathForStudent } from "@/lib/routes";
import { StudentRow, StudentsList, findStudents, left, studentsPath } from "@/lib/students";
import { User } from "@/lib/types";

// Tous les étudiants : on cherche, on touche un nom, on arrive sur sa fiche.
// Ce qui sert moins souvent (filtres, choix multiple) attend derrière un bouton.

type Need = "classe" | "argent" | "pieces" | "carte" | "code" | "photo" | "partis";
const NEEDS: Record<Need, { label: string; one: string; many: string; test: (row: StudentRow) => boolean }> = {
  argent: { label: "Doit de l'argent", one: "étudiant doit de l'argent", many: "étudiants doivent de l'argent", test: (row) => (row.argent?.aujourdhui ?? 0) > 0 },
  classe: { label: "Sans classe", one: "étudiant n'a pas de classe", many: "étudiants n'ont pas de classe", test: (row) => !row.classe },
  pieces: { label: "Pièces à apporter", one: "étudiant doit encore apporter des pièces", many: "étudiants doivent encore apporter des pièces", test: (row) => row.piecesManquantes.length > 0 },
  carte: { label: "Carte pas encore faite", one: "étudiant n'a pas encore sa carte", many: "étudiants n'ont pas encore leur carte", test: (row) => !row.carte && Boolean(row.matricule) },
  code: { label: "Pas de code d'accès", one: "étudiant n'a pas de code d'accès", many: "étudiants n'ont pas de code d'accès", test: (row) => row.acces === "AUCUN" && Boolean(row.matricule) },
  photo: { label: "Sans photo", one: "étudiant n'a pas de photo", many: "étudiants n'ont pas de photo", test: (row) => !row.photo },
  partis: { label: "A quitté l'école", one: "étudiant a quitté l'école", many: "étudiants ont quitté l'école", test: (row) => left(row) },
};
const isNeed = (value: string): value is Need => value in NEEDS;
const NO_CLASS = "aucune";

export function StudentsPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [year, setYear] = useKept<string>("etudiants:annee", "");
  const [query, setQuery] = useKept("etudiants:recherche", "");
  const [classId, setClassId] = useKept("etudiants:classe", "");
  const [program, setProgram] = useKept("etudiants:filiere", "");
  const [grant, setGrant] = useKept("etudiants:bourse", "");
  const [city, setCity] = useKept("etudiants:ville", "");
  const [need, setNeed] = useKept<Need | "">("etudiants:manque", "");
  const [filters, setFilters] = useState(false);
  const [several, setSeveral] = useState(false);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [printing, setPrinting] = useState(false);
  const [codes, setCodes] = useState<StudentRow[] | null>(null);
  const [missing, setMissing] = useState<MissingCard[] | null>(null);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useLoad<StudentsList>(studentsPath(year || null), refreshSignal);
  useAutoOpen("classe", (value) => { setQuery(""); setProgram(""); if (value === NO_CLASS) { setClassId(""); setNeed("classe"); } else { setClassId(value); setNeed(""); } });
  useAutoOpen("manque", (value) => { setQuery(""); setProgram(""); setClassId(""); setNeed(isNeed(value) ? value : ""); });
  useAutoOpen("q", (value) => { setQuery(value); setClassId(""); setProgram(""); setNeed(""); });

  const canEnroll = hasAccess(user, "enrollments", "edit");
  const canPlace = canEnroll || hasAccess(user, "academics", "edit");
  const canCodes = canEnroll || hasAccess(user, "people", "edit");
  const canPrint = hasAccess(user, "enrollments") || hasAccess(user, "certificates") || hasAccess(user, "payments");

  const all = list.data?.etudiants ?? [];
  const present = all.filter((row) => !left(row));
  const classes = [...new Map(present.flatMap((row) => (row.classe ? [[row.classe.id, row.classe.nom] as const] : []))).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const programs = [...new Set(present.map((row) => row.filiere))].sort((a, b) => a.localeCompare(b, "fr"));
  const grants = [...new Set(present.flatMap((row) => (row.bourse ? [row.bourse] : [])))].sort((a, b) => a.localeCompare(b, "fr"));
  const cities = citiesOf(present);
  // Une recherche regarde partout, même chez ceux qui sont partis.
  const base = need === "partis" || query.trim() ? all : present;
  const filtered = base.filter((row) => (!classId || row.classe?.id === classId) && (!program || row.filiere === program) && (!grant || (grant === "aucune" ? !row.bourse : row.bourse === grant)) && (!city || cityOf(row.ville) === city) && (!need || NEEDS[need].test(row)) && (need === "partis" || !need || !left(row)));
  // Ce qui se fait pour toute la liste ne doit jamais toucher un nom voisin.
  const { rows, near } = findStudents(filtered, query, several || Boolean(need));
  const selected = rows.filter((row) => chosen.has(row.inscriptionId));
  const available = (Object.keys(NEEDS) as Need[]).filter((key) => key === need || all.some(NEEDS[key].test));
  const about = [classes.find(([id]) => id === classId)?.[1] ? `Classe ${classes.find(([id]) => id === classId)![1]}` : "", program, grant === "aucune" ? "Sans bourse" : grant, city, need ? NEEDS[need].label : "", query.trim() ? `« ${query.trim()} »` : ""].filter(Boolean).join(" · ");
  const clear = () => { setQuery(""); setClassId(""); setProgram(""); setGrant(""); setCity(""); setNeed(""); };
  const refresh = () => { list.reload(); onChanged(); };
  const openFile = (inscriptionId: string) => navigateTo(pathForDossier({ type: "inscription", id: inscriptionId }));

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await action();
      refresh();
    } catch (failure) {
      toast(messageOf(failure, fallback), "error");
    } finally {
      setBusy(false);
    }
  };
  const cardsFor = (target: StudentRow[]) => void run(async () => { const rest = await printCards(target, about || "etudiants"); if (rest.length) setMissing(rest); }, "Les cartes n'ont pas pu être préparées.");
  const placeFor = (target: StudentRow[]) => void run(async () => setPlaced(await placeAll(target.map((row) => row.inscriptionId))), "La mise en classe n'a pas marché.");
  // Quand la liste montre un manque, un seul bouton le règle pour tout le monde.
  const fixAll: ReactNode = !rows.length || several ? null
    : need === "classe" && canPlace ? <button type="button" className="primary-button compact" disabled={busy} onClick={() => placeFor(rows)}>{busy ? "Un instant…" : rows.length > 1 ? `Les mettre tous en classe` : "Mettre en classe"}</button>
    : need === "carte" && canPlace ? <button type="button" className="primary-button compact" disabled={busy} onClick={() => cardsFor(rows)}>{busy ? "Un instant…" : rows.length > 1 ? `Imprimer les ${rows.length} cartes` : "Imprimer la carte"}</button>
    : need === "code" && canCodes ? <button type="button" className="primary-button compact" onClick={() => setCodes(rows)}>{rows.length > 1 ? `Donner les ${rows.length} codes` : "Donner le code"}</button> : null;
  const count = rows.length;
  return (
    <div className="content-scroll">
      <PageActions>
        {canPrint && <PrintButton what="cette liste" disabled={!count} onClick={() => setPrinting(true)} />}
        {canEnroll && <button type="button" className="primary-button compact" onClick={() => navigateTo(NEW_STUDENT_PATH)}><UserPlus size={18} aria-hidden="true" /> Inscrire un étudiant</button>}
      </PageActions>
      <div className="list-tools">
        <SearchBox value={query} onChange={setQuery} placeholder="Nom, matricule ou téléphone" near={near} />
        {classes.length > 1 && (
          <select aria-label="Classe" value={classId} onChange={(event) => setClassId(event.target.value)}>
            <option value="">Toutes les classes</option>
            {classes.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
        <button type="button" className="secondary-button" aria-expanded={filters} onClick={() => setFilters(!filters)}><SlidersHorizontal size={17} aria-hidden="true" /> {filters ? "Moins de choix" : "Plus de choix"}</button>
      </div>
      {filters && (
        <div className="list-filters">
          <div className="field">
            <span className="field-label">Montrer seulement</span>
            <div className="pill-choices">
              {available.map((key) => <button key={key} type="button" aria-pressed={need === key} onClick={() => setNeed(need === key ? "" : key)}>{NEEDS[key].label}</button>)}
            </div>
          </div>
          <div className="form-grid">
            <label>Filière<select value={program} onChange={(event) => setProgram(event.target.value)}><option value="">Toutes</option>{programs.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
            {grants.length > 0 && <label>Bourse<select value={grant} onChange={(event) => setGrant(event.target.value)}><option value="">Avec ou sans bourse</option>{grants.map((name) => <option key={name} value={name}>{name}</option>)}<option value="aucune">Sans bourse</option></select></label>}
            {(cities.length > 1 || city) && <label>Ville<select value={city} onChange={(event) => setCity(event.target.value)}><option value="">Toutes</option>{cities.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>}
            {(list.data?.annees.length ?? 0) > 1 && <label>Année<select value={year || list.data?.annee || ""} onChange={(event) => { setYear(event.target.value); setClassId(""); }}>{list.data!.annees.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
          </div>
          {(canPlace || canCodes) && <button type="button" className="link-button" aria-pressed={several} onClick={() => { setSeveral(!several); setChosen(new Set()); }}><ListChecks size={18} aria-hidden="true" /> {several ? "Ne plus cocher" : "Cocher plusieurs étudiants"}</button>}
        </div>
      )}
      {list.error && !list.data && <p className="notice warn">{list.error}</p>}
      <div className="list-head">
        {list.data && <p><strong>{count}</strong> {need ? (count > 1 ? NEEDS[need].many : NEEDS[need].one) : count > 1 ? "étudiants" : "étudiant"}{classId && !need ? ` dans ${classes.find(([id]) => id === classId)?.[1] ?? "cette classe"}` : ""}</p>}
        {(need || program || grant || city || (query && classId)) && <button type="button" className="link-button" onClick={clear}><X size={16} aria-hidden="true" /> Tout revoir</button>}
        {fixAll}
      </div>
      <StudentRows
        key={`${classId}|${program}|${grant}|${city}|${need}|${query}|${year}`}
        rows={list.data ? rows : list.error ? [] : null}
        {...(need === "pieces" ? { detail: (row: StudentRow) => `Il manque : ${row.piecesManquantes.join(", ")}`, marks: () => [] } : {})}
        choice={several ? { chosen, onChange: setChosen } : undefined}
        onOpen={(row) => navigateTo(row._offline ? pathForDossier({ type: "inscription", id: row.inscriptionId }) : pathForStudent(row.personneId))}
        empty={all.length ? <><p>Personne ne correspond.</p><button type="button" className="secondary-button" onClick={clear}>Revoir tous les étudiants</button></>
          : <><p>Il n&apos;y a pas encore d&apos;étudiant.</p>{canEnroll && <button type="button" className="primary-button compact" onClick={() => navigateTo(NEW_STUDENT_PATH)}>Ajouter le premier</button>}</>}
      />
      <ChosenBar count={selected.length} noun={["étudiant coché", "étudiants cochés"]} onClear={() => setChosen(new Set())}>
        {canPlace && <button type="button" className="secondary-button" disabled={busy} onClick={() => cardsFor(selected)}>Imprimer les cartes</button>}
        {canCodes && <button type="button" className="secondary-button" onClick={() => setCodes(selected)}>Donner les codes</button>}
        {canPlace && selected.some((row) => !row.classe) && <button type="button" className="secondary-button" disabled={busy} onClick={() => placeFor(selected.filter((row) => !row.classe))}>Mettre en classe</button>}
      </ChosenBar>
      {printing && <StudentsListModal rows={selected.length ? selected : rows} year={list.data?.annee ?? null} about={about || "Tous les étudiants"} start={need === "pieces" ? "pieces" : undefined} onClose={() => setPrinting(false)} />}
      {codes && <GiveCodesModal rows={codes} name={about || "etudiants"} onClose={() => setCodes(null)} onDone={refresh} />}
      {missing && <MissingCardsModal missing={missing} onOpen={openFile} onClose={() => setMissing(null)} />}
      {placed && <PlacedModal result={placed} onOpen={openFile} onClose={() => setPlaced(null)} />}
    </div>
  );
}
