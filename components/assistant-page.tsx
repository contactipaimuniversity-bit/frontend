"use client";

import { FormEvent, useMemo, useState } from "react";
import { ArrowRight, BotMessageSquare, Search } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { canAccessView } from "@/lib/access";
import { navigateTo, parsePath } from "@/lib/routes";
import { Badge, Empty, LoadingBlock, PageIntro, Panel, messageOf, useLoad } from "@/components/ui-kit";
import { User } from "@/lib/types";

// Assistant : une question en langage courant, une réponse chiffrée tirée des
// données. Le serveur ne propose et ne répond qu'aux questions permises au poste.

type Parametre = { type: "classe" | "mois" | "filiere" | "nom"; libelle: string; facultatif?: boolean };
type Fiche = { id: string; domaine: string; question: string; parametre: Parametre | null; ecran: { libelle: string; chemin: string } | null };
type Catalogue = { total: number; modele: boolean; questions: Fiche[] };
type Reponse = { texte: string; chiffres?: Array<{ libelle: string; valeur: string }>; liste?: { colonnes: string[]; lignes: string[][]; autres?: number } };
type Resultat = { question: Fiche; parametre: string | null; reponse: Reponse; formulation: string | null };
type Demande = { trouve: boolean; source?: string; refus?: boolean; message?: string; besoinParametre?: boolean; question?: Fiche; suggestions: Fiche[] } & Partial<Resultat>;
type Option = { valeur: string; libelle: string };

const normaliser = (texte: string) => texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Les questions dont le libellé contient tous les mots tapés (suggestions immédiates).
function filtrer(questions: Fiche[], texte: string) {
  const mots = normaliser(texte).split(/[^a-z0-9]+/).filter((mot) => mot.length > 2);
  if (!mots.length) return [];
  return questions.filter((question) => {
    const libelle = normaliser(`${question.question} ${question.domaine}`);
    return mots.every((mot) => libelle.includes(mot.slice(0, Math.max(4, mot.length - 1))));
  }).slice(0, 6);
}

function Ecran({ user, ecran }: { user: User | null; ecran: Fiche["ecran"] }) {
  if (!ecran || !canAccessView(user, parsePath(ecran.chemin.split("?")[0]).view)) return null;
  return (
    <button className="outline-button small" onClick={() => navigateTo(ecran.chemin)}>
      Ouvrir « {ecran.libelle} » <ArrowRight size={14} aria-hidden="true" />
    </button>
  );
}

function Resultats({ user, resultat }: { user: User | null; resultat: Resultat }) {
  const { reponse } = resultat;
  const reformulee = resultat.formulation && resultat.formulation !== reponse.texte ? resultat.formulation : null;
  return (
    <Panel eyebrow={resultat.question.domaine} title={resultat.question.question} subtitle={resultat.parametre && resultat.question.parametre?.type === "nom" ? `Pour : ${resultat.parametre}` : undefined} actions={<Ecran user={user} ecran={resultat.question.ecran} />}>
      <p className="assistant-answer">{reformulee ?? reponse.texte}</p>
      {reformulee && <p className="assistant-note">Phrase reformulée par l&apos;assistant à partir des chiffres calculés. Réponse exacte : {reponse.texte}</p>}
      {Boolean(reponse.chiffres?.length) && (
        <div className="assistant-figures">
          {reponse.chiffres!.map((chiffre) => (
            <div key={chiffre.libelle}><span>{chiffre.libelle}</span><strong>{chiffre.valeur}</strong></div>
          ))}
        </div>
      )}
      {reponse.liste && (
        <div className="table-wrap">
          <table>
            <thead><tr>{reponse.liste.colonnes.map((colonne) => <th key={colonne}>{colonne}</th>)}</tr></thead>
            <tbody>
              {reponse.liste.lignes.map((ligne, index) => (
                <tr key={index}>{ligne.map((cellule, colonne) => <td key={colonne} className={colonne === 0 ? "strong-cell" : undefined}>{cellule}</td>)}</tr>
              ))}
              {!reponse.liste.lignes.length && <Empty columns={reponse.liste.colonnes.length}>Rien à afficher.</Empty>}
            </tbody>
          </table>
        </div>
      )}
      {reponse.liste?.autres ? <p className="assistant-note">… et {reponse.liste.autres} ligne(s) de plus : le détail complet est sur l&apos;écran concerné.</p> : null}
    </Panel>
  );
}

// Ce qu'il faut préciser avant de répondre : une classe, un mois ou un nom.
function Precision({ question, busy, onSubmit }: { question: Fiche; busy: boolean; onSubmit: (valeur: string | null) => void }) {
  const parametre = question.parametre!;
  const options = useLoad<Option[]>(parametre.type === "nom" ? null : `/assistant/questions/${encodeURIComponent(question.id)}/options`);
  const [valeur, setValeur] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(valeur.trim() || null);
  };
  return (
    <Panel eyebrow={question.domaine} title={question.question} subtitle={parametre.facultatif ? `${parametre.libelle} (facultatif : sans choix, le mois en cours)` : `Précisez : ${parametre.libelle.toLowerCase()}`}>
      <form className="assistant-precision" onSubmit={submit}>
        {parametre.type === "nom" ? (
          <input autoFocus required minLength={2} maxLength={80} placeholder={parametre.libelle} aria-label={parametre.libelle} value={valeur} onChange={(event) => setValeur(event.target.value)} />
        ) : (
          <select aria-label={parametre.libelle} required={!parametre.facultatif} value={valeur} onChange={(event) => setValeur(event.target.value)}>
            <option value="">{options.data ? (parametre.facultatif ? "Mois en cours" : `Choisir : ${parametre.libelle.toLowerCase()}`) : "Chargement…"}</option>
            {(options.data ?? []).map((option) => <option key={option.valeur} value={option.valeur}>{option.libelle}</option>)}
          </select>
        )}
        <button className="primary-button" disabled={busy}>{busy ? "Recherche…" : "Répondre"}</button>
      </form>
      {options.error && <p className="form-error">{options.error}</p>}
    </Panel>
  );
}

export function AssistantPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const catalogue = useLoad<Catalogue>("/assistant", refreshSignal);
  const questions = useMemo(() => catalogue.data?.questions ?? [], [catalogue.data]);
  const domaines = useMemo(() => [...new Set(questions.map((question) => question.domaine))], [questions]);
  const [texte, setTexte] = useState("");
  const [domaine, setDomaine] = useState("");
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState("");
  const [demande, setDemande] = useState<Demande | null>(null);
  const [aPreciser, setAPreciser] = useState<Fiche | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const suggestions = filtrer(questions, texte);

  const lancer = async (travail: () => Promise<void>) => {
    setBusy(true);
    setErreur("");
    try {
      await travail();
    } catch (failure) {
      setErreur(messageOf(failure, "La réponse n'a pas pu être obtenue."));
    } finally {
      setBusy(false);
    }
  };

  // Une question choisie dans le catalogue : on précise d'abord ce qu'elle demande.
  const choisir = (question: Fiche) => {
    setDemande(null);
    setResultat(null);
    if (question.parametre) {
      setAPreciser(question);
      return;
    }
    setAPreciser(null);
    void lancer(async () => setResultat(await apiFetch<Resultat>(`/assistant/questions/${encodeURIComponent(question.id)}/reponse`)));
  };

  const repondre = (question: Fiche, valeur: string | null) =>
    void lancer(async () => {
      setResultat(await apiFetch<Resultat>(`/assistant/questions/${encodeURIComponent(question.id)}/reponse${valeur ? `?parametre=${encodeURIComponent(valeur)}` : ""}`));
      setAPreciser(null);
    });

  const demander = (event: FormEvent) => {
    event.preventDefault();
    if (texte.trim().length < 3) return;
    setAPreciser(null);
    setResultat(null);
    void lancer(async () => {
      const reponse = await apiFetch<Demande>(`/assistant/demander?texte=${encodeURIComponent(texte.trim())}`);
      setDemande(reponse);
      if (reponse.besoinParametre && reponse.question) setAPreciser(reponse.question);
      else if (reponse.reponse && reponse.question) setResultat(reponse as Resultat);
    });
  };

  const parcourues = questions.filter((question) => question.domaine === (domaine || domaines[0]));

  return (
    <div className="content-scroll">
      <PageIntro eyebrow="Pilotage" title="Assistant" text="Posez une question sur les données de l'établissement. Vous n'obtenez que ce que votre poste permet de voir." />
      {catalogue.error && <p className="form-error">{catalogue.error}</p>}
      {!catalogue.data && !catalogue.error && <LoadingBlock />}
      {catalogue.data && (
        <>
          <form className="assistant-ask" onSubmit={demander}>
            <BotMessageSquare size={22} aria-hidden="true" />
            <input type="search" autoFocus maxLength={300} placeholder="Ex. : combien a-t-on encaissé aujourd'hui ?" aria-label="Votre question" value={texte} onChange={(event) => setTexte(event.target.value)} />
            <button className="primary-button" disabled={busy || texte.trim().length < 3}><Search size={15} aria-hidden="true" /> {busy ? "Recherche…" : "Demander"}</button>
          </form>
          {suggestions.length > 0 && !resultat && !aPreciser && (
            <ul className="assistant-suggestions" aria-label="Questions proches">
              {suggestions.map((question) => (
                <li key={question.id}><button type="button" onClick={() => choisir(question)}>{question.question}<small>{question.domaine}</small></button></li>
              ))}
            </ul>
          )}
          <p className="assistant-note">
            {questions.length} question(s) sur {catalogue.data.total} vous sont ouvertes.{" "}
            {catalogue.data.modele ? "Les questions écrites librement sont comprises par un modèle de langage ; vos droits sont vérifiés et les chiffres calculés par le serveur, à partir des données." : "Les questions écrites librement sont rapprochées du catalogue par leurs mots."}
          </p>

          {erreur && <Panel title="Réponse impossible"><p className="form-error">{erreur}</p></Panel>}
          {demande && !demande.trouve && (
            <Panel title={demande.refus ? "Hors de vos habilitations" : "Question à préciser"} actions={demande.refus ? <Badge tone="off">Non autorisé</Badge> : undefined}>
              <p>{demande.message}</p>
              {demande.suggestions.length > 0 && (
                <ul className="assistant-suggestions">
                  {demande.suggestions.map((question) => (
                    <li key={question.id}><button type="button" onClick={() => choisir(question)}>{question.question}<small>{question.domaine}</small></button></li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          {aPreciser && <Precision key={aPreciser.id} question={aPreciser} busy={busy} onSubmit={(valeur) => repondre(aPreciser, valeur)} />}
          {busy && !resultat && <LoadingBlock lines={3} />}
          {resultat && <Resultats user={user} resultat={resultat} />}

          <Panel eyebrow="Catalogue" title="Parcourir les questions" subtitle="Choisissez un domaine, puis une question.">
            <div className="assistant-domains" role="tablist" aria-label="Domaines">
              {domaines.map((item) => (
                <button key={item} type="button" role="tab" aria-selected={(domaine || domaines[0]) === item} className={(domaine || domaines[0]) === item ? "active" : undefined} onClick={() => setDomaine(item)}>
                  {item} <small>{questions.filter((question) => question.domaine === item).length}</small>
                </button>
              ))}
            </div>
            <ul className="assistant-suggestions assistant-catalogue">
              {parcourues.map((question) => (
                <li key={question.id}><button type="button" onClick={() => choisir(question)}>{question.question}{question.parametre && <small>{question.parametre.libelle}</small>}</button></li>
              ))}
            </ul>
          </Panel>
        </>
      )}
    </div>
  );
}
