"use client";

import { createElement, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ArrowUp, Award, Bot, Calculator, CalendarDays, CircleHelp, Coins, Database, GraduationCap, IdCard, Info, LayoutDashboard,
  LayoutGrid, Lock, type LucideIcon, NotebookPen, Plus, ReceiptText, School, ShieldCheck, Sparkles, TriangleAlert, UserPlus, Users, Wallet, X,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { canAccessView } from "@/lib/access";
import { navigateTo, parsePath } from "@/lib/routes";
import { Empty, LoadingBlock, messageOf, useLoad } from "@/components/ui-kit";
import { User } from "@/lib/types";

// Assistant : une conversation. Chaque question est reconnue dans le catalogue,
// le serveur vérifie les droits du poste et calcule la réponse à partir des données.

type Parametre = { type: "classe" | "mois" | "filiere" | "nom"; libelle: string; facultatif?: boolean };
type Fiche = { id: string; domaine: string; question: string; parametre: Parametre | null; ecran: { libelle: string; chemin: string } | null };
type Catalogue = { total: number; modele: boolean; questions: Fiche[] };
type Reponse = { texte: string; chiffres?: Array<{ libelle: string; valeur: string }>; liste?: { colonnes: string[]; lignes: string[][]; autres?: number } };
type Resultat = { question: Fiche; parametre: string | null; periode?: string | null; reponse: Reponse; formulation: string | null; comprise?: string };
// Ce que l'assistant a compris : renvoyé avec la demande suivante (« et en L2 ? »).
type Suite = { demande: string; traitement: string };
type Demande = { trouve: boolean; source?: string; refus?: boolean; message?: string; besoinParametre?: boolean; question?: Fiche; suggestions: Fiche[]; suite?: Suite } & Partial<Resultat>;
type Option = { valeur: string; libelle: string };

type Message =
  | { id: string; de: "moi"; texte: string }
  | { id: string; de: "ia"; sorte: "reponse"; resultat: Resultat; source: string; heure: string; suggestions: Fiche[]; suite?: Suite }
  | { id: string; de: "ia"; sorte: "precision"; question: Fiche; choisi?: string }
  | { id: string; de: "ia"; sorte: "refus" | "incertain" | "erreur"; texte: string; suggestions: Fiche[] };

type Fenetre = { type: "aide" } | { type: "catalogue" } | { type: "detail"; message: Extract<Message, { sorte: "reponse" }> } | null;

const ICONES_DOMAINE: Record<string, LucideIcon> = {
  Pilotage: LayoutDashboard,
  Admissions: UserPlus,
  Bourses: Award,
  Inscriptions: IdCard,
  "Caisse et paiements": Wallet,
  Scolarité: GraduationCap,
  "Dépenses et budget": ReceiptText,
  Comptabilité: Calculator,
  Académique: School,
  "Notes et délibérations": NotebookPen,
  "Assiduité et emploi du temps": CalendarDays,
  "Ressources humaines": Users,
  Paie: Coins,
};
function IconeDomaine({ domaine, size }: { domaine: string; size: number }) {
  return createElement(ICONES_DOMAINE[domaine] ?? Sparkles, { size, "aria-hidden": true });
}

// Une question libre peut demander plusieurs échanges avec le modèle : délai
// plus long que les autres lectures, et rien n'est gardé pour le mode hors ligne.
const LECTURE_ASSISTANT = { timeoutMs: 40000, skipCache: true };

let compteur = 0;
const nouvelId = () => `${Date.now().toString(36)}-${(compteur += 1)}`;
const heureActuelle = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const normaliser = (texte: string) => texte.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

// Les questions dont le libellé contient tous les mots tapés (suggestions immédiates).
function filtrer(questions: Fiche[], texte: string) {
  const mots = normaliser(texte).split(/[^a-z0-9]+/).filter((mot) => mot.length > 2);
  if (!mots.length) return [];
  return questions.filter((question) => {
    const libelle = normaliser(`${question.question} ${question.domaine}`);
    return mots.every((mot) => libelle.includes(mot.slice(0, Math.max(4, mot.length - 1))));
  }).slice(0, 5);
}

// La conversation reste le temps de l'onglet, pour la personne connectée seulement.
const cleConversation = (user: User | null) => `ipaim-assistant:${user?.id ?? user?.email ?? "anonyme"}`;
function conversationGardee(user: User | null): Message[] {
  if (typeof window === "undefined") return [];
  try {
    return (JSON.parse(window.sessionStorage.getItem(cleConversation(user)) ?? "[]") as Message[]).filter((message) => !(message.de === "ia" && message.sorte === "precision" && !message.choisi));
  } catch {
    return [];
  }
}

// Une fenêtre d'explication, ouverte depuis une icône.
function FenetreIA({ icone: Icone, titre, sousTitre, large, onClose, children }: { icone: LucideIcon; titre: string; sousTitre?: string; large?: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const touche = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onClose]);
  return (
    <div className="assistant-modal-backdrop" onMouseDown={onClose}>
      <section className={`assistant-modal${large ? " large" : ""}`} role="dialog" aria-modal="true" aria-label={titre} onMouseDown={(event) => event.stopPropagation()}>
        <header>
          <span className="assistant-modal-icon"><Icone size={20} aria-hidden="true" /></span>
          <div>
            <h3>{titre}</h3>
            {sousTitre && <p>{sousTitre}</p>}
          </div>
          <button type="button" className="assistant-icon-button" onClick={onClose} aria-label="Fermer" title="Fermer"><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="assistant-modal-body">{children}</div>
      </section>
    </div>
  );
}

function Puces({ questions, onChoose, titre }: { questions: Fiche[]; onChoose: (question: Fiche) => void; titre?: string }) {
  if (!questions.length) return null;
  return (
    <div className="assistant-chips" aria-label={titre ?? "Questions proches"}>
      {titre && <span>{titre}</span>}
      {questions.map((question) => (
        <button key={question.id} type="button" onClick={() => onChoose(question)}>{question.question}</button>
      ))}
    </div>
  );
}

function BulleIA({ children, ton }: { children: ReactNode; ton?: "refus" | "erreur" }) {
  return (
    <div className="assistant-row ia">
      <span className={`assistant-avatar${ton ? ` ${ton}` : ""}`}>{ton === "refus" ? <Lock size={16} aria-hidden="true" /> : ton === "erreur" ? <TriangleAlert size={16} aria-hidden="true" /> : <Bot size={17} aria-hidden="true" />}</span>
      <div className={`assistant-bubble ia${ton ? ` ${ton}` : ""}`}>{children}</div>
    </div>
  );
}

function ReponseIA({ user, message, onDetail, onChoose }: { user: User | null; message: Extract<Message, { sorte: "reponse" }>; onDetail: () => void; onChoose: (question: Fiche) => void }) {
  const { resultat } = message;
  const { reponse } = resultat;
  const reformulee = resultat.formulation && resultat.formulation !== reponse.texte ? resultat.formulation : null;
  const ecran = resultat.question.ecran;
  const ecranOuvert = ecran && canAccessView(user, parsePath(ecran.chemin.split("?")[0]).view);
  return (
    <BulleIA>
      <div className="assistant-answer-head">
        <span><IconeDomaine domaine={resultat.question.domaine} size={13} /> {resultat.question.domaine}{resultat.periode ? ` · ${resultat.periode}` : ""}</span>
        <button type="button" className="assistant-icon-button small" onClick={onDetail} aria-label="Détails de la réponse" title="Détails de la réponse"><Info size={15} aria-hidden="true" /></button>
      </div>
      <p className="assistant-answer">{reformulee ?? reponse.texte}</p>
      {Boolean(reponse.chiffres?.length) && (
        <div className="assistant-figures">
          {reponse.chiffres!.map((chiffre) => (
            <div key={chiffre.libelle}><span>{chiffre.libelle}</span><strong>{chiffre.valeur}</strong></div>
          ))}
        </div>
      )}
      {reponse.liste && (
        <div className="table-wrap assistant-table">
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
      {(ecranOuvert || reponse.liste?.autres) && (
        <div className="assistant-answer-foot">
          {reponse.liste?.autres ? <small>+ {reponse.liste.autres} ligne(s) sur l&apos;écran</small> : <span />}
          {ecranOuvert && (
            <button type="button" className="assistant-link" onClick={() => navigateTo(ecran.chemin)}>
              {ecran.libelle} <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      <Puces questions={message.suggestions.slice(0, 3)} onChoose={onChoose} titre="Pour aller plus loin" />
    </BulleIA>
  );
}

// Ce qu'il faut préciser avant de répondre : une classe, un mois ou un nom.
function PrecisionIA({ message, busy, onSubmit }: { message: Extract<Message, { sorte: "precision" }>; busy: boolean; onSubmit: (valeur: string | null, libelle: string) => void }) {
  const parametre = message.question.parametre!;
  const ouverte = !message.choisi;
  const options = useLoad<Option[]>(ouverte && parametre.type !== "nom" ? `/assistant/questions/${encodeURIComponent(message.question.id)}/options` : null);
  const [valeur, setValeur] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const choisie = valeur.trim();
    const libelle = parametre.type === "nom" ? choisie : (options.data?.find((option) => option.valeur === choisie)?.libelle ?? "Mois en cours");
    onSubmit(choisie || null, libelle);
  };
  return (
    <BulleIA>
      <p className="assistant-answer small">« {message.question.question} »<br />Pour répondre, précisez : <strong>{parametre.libelle.toLowerCase()}</strong>.</p>
      {ouverte ? (
        <form className="assistant-precision" onSubmit={submit}>
          {parametre.type === "nom" ? (
            <input autoFocus required minLength={2} maxLength={80} placeholder={parametre.libelle} aria-label={parametre.libelle} value={valeur} onChange={(event) => setValeur(event.target.value)} />
          ) : (
            <select autoFocus aria-label={parametre.libelle} required={!parametre.facultatif} value={valeur} onChange={(event) => setValeur(event.target.value)}>
              <option value="">{options.data ? (parametre.facultatif ? "Mois en cours" : `Choisir : ${parametre.libelle.toLowerCase()}`) : "Chargement…"}</option>
              {(options.data ?? []).map((option) => <option key={option.valeur} value={option.valeur}>{option.libelle}</option>)}
            </select>
          )}
          <button type="submit" className="assistant-send small" disabled={busy} aria-label="Répondre" title="Répondre"><ArrowUp size={16} aria-hidden="true" /></button>
        </form>
      ) : null}
      {options.error && <p className="form-error">{options.error}</p>}
    </BulleIA>
  );
}

export function AssistantPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const catalogue = useLoad<Catalogue>("/assistant", refreshSignal);
  const questions = useMemo(() => catalogue.data?.questions ?? [], [catalogue.data]);
  const domaines = useMemo(() => [...new Set(questions.map((question) => question.domaine))], [questions]);
  const [messages, setMessages] = useState<Message[]>(() => conversationGardee(user));
  const [texte, setTexte] = useState("");
  const [busy, setBusy] = useState(false);
  const [fenetre, setFenetre] = useState<Fenetre>(null);
  const [domaine, setDomaine] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const suggestions = busy ? [] : filtrer(questions, texte);

  // Quelques questions pour commencer : une par domaine, sans précision à donner.
  const depart = useMemo(() => {
    const vus = new Set<string>();
    return questions.filter((question) => {
      if (question.id === "que-puis-je-demander" || question.parametre || vus.has(question.domaine)) return false;
      vus.add(question.domaine);
      return true;
    }).slice(0, 4);
  }, [questions]);

  useEffect(() => {
    window.sessionStorage.setItem(cleConversation(user), JSON.stringify(messages.slice(-40)));
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, user]);

  const ajouter = (...nouveaux: Message[]) => setMessages((actuels) => [...actuels, ...nouveaux]);

  const lancer = async (travail: () => Promise<Message>) => {
    setBusy(true);
    try {
      ajouter(await travail());
    } catch (failure) {
      ajouter({ id: nouvelId(), de: "ia", sorte: "erreur", texte: failure instanceof DOMException && (failure.name === "TimeoutError" || failure.name === "AbortError") ? "La réponse a pris trop de temps. Réessayez dans un instant." : messageOf(failure, "La réponse n'a pas pu être obtenue."), suggestions: [] });
    } finally {
      setBusy(false);
      champ.current?.focus();
    }
  };

  const reponse = async (question: Fiche, valeur: string | null, source = "catalogue", suggestionsServeur: Fiche[] = []): Promise<Message> => {
    const resultat = await apiFetch<Resultat>(`/assistant/questions/${encodeURIComponent(question.id)}/reponse${valeur ? `?parametre=${encodeURIComponent(valeur)}` : ""}`, LECTURE_ASSISTANT);
    const voisines = suggestionsServeur.length ? suggestionsServeur : questions.filter((item) => item.domaine === question.domaine && item.id !== question.id && !item.parametre);
    return { id: nouvelId(), de: "ia", sorte: "reponse", resultat, source, heure: heureActuelle(), suggestions: voisines.slice(0, 3) };
  };

  // Une question choisie dans le catalogue ou les suggestions.
  const choisir = (question: Fiche) => {
    if (busy) return;
    setFenetre(null);
    setTexte("");
    ajouter({ id: nouvelId(), de: "moi", texte: question.question });
    if (question.parametre) {
      ajouter({ id: nouvelId(), de: "ia", sorte: "precision", question });
      return;
    }
    void lancer(() => reponse(question, null));
  };

  const preciser = (message: Extract<Message, { sorte: "precision" }>, valeur: string | null, libelle: string) => {
    setMessages((actuels) => actuels.map((item) => (item.id === message.id ? { ...message, choisi: libelle } : item)));
    ajouter({ id: nouvelId(), de: "moi", texte: libelle });
    void lancer(() => reponse(message.question, valeur));
  };

  const demander = (event: FormEvent) => {
    event.preventDefault();
    const demande = texte.trim();
    if (demande.length < 2 || busy) return;
    setTexte("");
    ajouter({ id: nouvelId(), de: "moi", texte: demande });
    void lancer(async () => {
      const suite = [...messages].reverse().find((message): message is Extract<Message, { sorte: "reponse" }> => message.de === "ia" && message.sorte === "reponse")?.suite;
      const resultat = await apiFetch<Demande>(`/assistant/demander?texte=${encodeURIComponent(demande)}${suite ? `&suite=${encodeURIComponent(JSON.stringify(suite))}` : ""}`, LECTURE_ASSISTANT);
      if (resultat.besoinParametre && resultat.question) return { id: nouvelId(), de: "ia", sorte: "precision", question: resultat.question };
      if (resultat.reponse && resultat.question)
        return { id: nouvelId(), de: "ia", sorte: "reponse", resultat: resultat as Resultat, source: resultat.source ?? "recherche", heure: heureActuelle(), suggestions: resultat.suggestions.slice(0, 3), suite: resultat.suite };
      return { id: nouvelId(), de: "ia", sorte: resultat.refus ? "refus" : "incertain", texte: resultat.message ?? "", suggestions: resultat.suggestions };
    });
  };

  const nouvelleConversation = () => {
    setMessages([]);
    setTexte("");
    champ.current?.focus();
  };

  if (catalogue.error) return <div className="content-scroll"><p className="form-error">{catalogue.error}</p></div>;
  if (!catalogue.data) return <div className="content-scroll"><LoadingBlock /></div>;
  const donnees = catalogue.data;
  const prenom = user?.prenom?.trim() || user?.nom?.trim() || "";
  const parcourues = questions.filter((question) => question.domaine === (domaine || domaines[0]));

  return (
    <div className="content-scroll assistant-page">
      <div className="assistant-chat">
        {!messages.length ? (
          <section className="assistant-welcome">
            <span className="assistant-orb" aria-hidden="true"><Sparkles size={30} /></span>
            <h2>Bonjour{prenom ? ` ${prenom}` : ""}, que voulez-vous savoir ?</h2>
            <p>
              <button type="button" className="assistant-link" onClick={() => setFenetre({ type: "catalogue" })}>
                <LayoutGrid size={15} aria-hidden="true" /> {donnees.questions.length} questions disponibles pour votre poste
              </button>
              <button type="button" className="assistant-icon-button small" onClick={() => setFenetre({ type: "aide" })} aria-label="Comment fonctionne l'assistant ?" title="Comment fonctionne l'assistant ?"><CircleHelp size={15} aria-hidden="true" /></button>
            </p>
            <div className="assistant-starters">
              {depart.map((question) => (
                <button key={question.id} type="button" onClick={() => choisir(question)}>
                  <IconeDomaine domaine={question.domaine} size={18} />
                  <span>{question.question}</span>
                  <small>{question.domaine}</small>
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div className="assistant-thread" aria-live="polite">
            {messages.map((message) =>
              message.de === "moi" ? (
                <div key={message.id} className="assistant-row moi"><div className="assistant-bubble moi">{message.texte}</div></div>
              ) : message.sorte === "reponse" ? (
                <ReponseIA key={message.id} user={user} message={message} onDetail={() => setFenetre({ type: "detail", message })} onChoose={choisir} />
              ) : message.sorte === "precision" ? (
                <PrecisionIA key={message.id} message={message} busy={busy} onSubmit={(valeur, libelle) => preciser(message, valeur, libelle)} />
              ) : (
                <BulleIA key={message.id} ton={message.sorte === "incertain" ? undefined : message.sorte}>
                  {message.sorte === "refus" && <strong className="assistant-refusal-title">Hors de vos habilitations</strong>}
                  <p className="assistant-answer small">{message.texte}</p>
                  <Puces questions={message.suggestions.slice(0, 4)} onChoose={choisir} titre={message.sorte === "refus" ? "Questions ouvertes à votre poste" : undefined} />
                </BulleIA>
              ),
            )}
            {busy && (
              <BulleIA><span className="assistant-typing" aria-label="L'assistant réfléchit"><i /><i /><i /></span></BulleIA>
            )}
            <div ref={fin} className="assistant-end" />
          </div>
        )}

        <form className="assistant-composer" onSubmit={demander}>
          {suggestions.length > 0 && (
            <ul className="assistant-typeahead" aria-label="Questions proches">
              {suggestions.map((question) => (
                <li key={question.id}>
                  <button type="button" onClick={() => choisir(question)}><IconeDomaine domaine={question.domaine} size={15} /><span>{question.question}</span></button>
                </li>
              ))}
            </ul>
          )}
          <div className="assistant-composer-box">
            <button type="button" className="assistant-icon-button" onClick={nouvelleConversation} disabled={!messages.length || busy} aria-label="Nouvelle conversation" title="Nouvelle conversation"><Plus size={19} aria-hidden="true" /></button>
            <input ref={champ} type="text" autoFocus maxLength={400} placeholder="Demandez ce que vous voulez, avec vos mots…" aria-label="Votre question" value={texte} onChange={(event) => setTexte(event.target.value)} />
            <button type="button" className="assistant-icon-button" onClick={() => setFenetre({ type: "catalogue" })} aria-label="Parcourir les questions" title="Parcourir les questions"><LayoutGrid size={18} aria-hidden="true" /></button>
            <button type="button" className="assistant-icon-button" onClick={() => setFenetre({ type: "aide" })} aria-label="Comment fonctionne l'assistant ?" title="Comment fonctionne l'assistant ?"><CircleHelp size={18} aria-hidden="true" /></button>
            <button type="submit" className="assistant-send" disabled={busy || texte.trim().length < 2} aria-label="Demander" title="Demander"><ArrowUp size={18} aria-hidden="true" /></button>
          </div>
        </form>
      </div>

      {fenetre?.type === "aide" && (
        <FenetreIA icone={Sparkles} titre="Comment fonctionne l'assistant ?" onClose={() => setFenetre(null)}>
          <ul className="assistant-explain">
            <li><ShieldCheck size={18} aria-hidden="true" /><div><strong>Selon vos droits</strong><p>Seules les questions des fonctionnalités de votre poste vous sont proposées : {donnees.questions.length} sur {donnees.total}.</p></div></li>
            <li><Database size={18} aria-hidden="true" /><div><strong>Des chiffres calculés, jamais inventés</strong><p>Chaque réponse est calculée à partir des données au moment où vous posez la question. L&apos;assistant ne modifie rien.</p></div></li>
            <li><Sparkles size={18} aria-hidden="true" /><div><strong>{donnees.modele ? "Écrivez comme vous parlez" : "Écrivez avec des mots simples"}</strong><p>{donnees.modele ? "Fautes, abréviations, plusieurs critères à la fois : l'assistant comprend l'intention, et aussi la suite d'un échange (« et en L2 ? », « affiche leurs noms »). Il ne reçoit jamais les données : le serveur fait les calculs." : "Votre question est rapprochée du catalogue par ses mots. Les suggestions apparaissent pendant que vous tapez."}</p></div></li>
            <li><Lock size={18} aria-hidden="true" /><div><strong>Hors de vos habilitations</strong><p>Une question qui relève d&apos;un autre poste est refusée poliment : adressez-vous à la personne qui en a la charge ou à un administrateur.</p></div></li>
          </ul>
        </FenetreIA>
      )}

      {fenetre?.type === "catalogue" && (
        <FenetreIA icone={LayoutGrid} titre="Toutes vos questions" sousTitre={`${donnees.questions.length} questions, rangées par domaine`} large onClose={() => setFenetre(null)}>
          <div className="assistant-catalogue">
            <nav aria-label="Domaines">
              {domaines.map((item) => {
                const actif = (domaine || domaines[0]) === item;
                return (
                  <button key={item} type="button" className={actif ? "active" : undefined} aria-pressed={actif} onClick={() => setDomaine(item)}>
                    <IconeDomaine domaine={item} size={16} /><span>{item}</span><small>{questions.filter((question) => question.domaine === item).length}</small>
                  </button>
                );
              })}
            </nav>
            <ul>
              {parcourues.map((question) => (
                <li key={question.id}>
                  <button type="button" onClick={() => choisir(question)}>
                    <span>{question.question}</span>
                    {question.parametre && <small>{question.parametre.libelle}</small>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </FenetreIA>
      )}

      {fenetre?.type === "detail" && (
        <FenetreIA icone={Info} titre="Détails de la réponse" onClose={() => setFenetre(null)}>
          <dl className="assistant-details">
            {fenetre.message.resultat.comprise && <div><dt>Demande comprise</dt><dd>{fenetre.message.resultat.comprise}</dd></div>}
            <div><dt>Question reconnue</dt><dd>{fenetre.message.resultat.question.question}</dd></div>
            {fenetre.message.resultat.periode && <div><dt>Période</dt><dd>{fenetre.message.resultat.periode}</dd></div>}
            <div><dt>Domaine</dt><dd>{fenetre.message.resultat.question.domaine}</dd></div>
            {fenetre.message.resultat.parametre && <div><dt>Précision</dt><dd>{fenetre.message.resultat.parametre}</dd></div>}
            <div><dt>Calculée à</dt><dd>{fenetre.message.heure}, à partir des données</dd></div>
            <div><dt>Compréhension</dt><dd>{fenetre.message.source === "modele" ? "Modèle de langage" : fenetre.message.source === "sens" ? "Recherche par le sens" : fenetre.message.source === "recherche" ? "Recherche par mots" : "Choisie dans le catalogue"}</dd></div>
            {fenetre.message.resultat.formulation && fenetre.message.resultat.formulation !== fenetre.message.resultat.reponse.texte && (
              <div><dt>Réponse exacte</dt><dd>{fenetre.message.resultat.reponse.texte}<small>La phrase affichée a été reformulée par l&apos;assistant ; ses chiffres sont vérifiés.</small></dd></div>
            )}
          </dl>
        </FenetreIA>
      )}
    </div>
  );
}
