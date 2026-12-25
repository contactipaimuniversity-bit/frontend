"use client";

import { FormEvent, ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { HowButton, HowSteps } from "@/components/how-to";
import { LoadingBlock, Modal, PageActions, SearchBox, messageOf, useAutoOpen, useLoad } from "@/components/ui-kit";
import { canAccessView } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { HowTo, asQuestion, asksForData, findHow, gesturesFor, howToFor, searchHow } from "@/lib/how-to";
import { navigateTo, parsePath } from "@/lib/routes";
import { bestAnswers, rankAnswers } from "@/lib/search-match";
import { User } from "@/lib/types";
import { phoneText } from "@/lib/words";

// Demander à l'assistant : on écrit sa question. « Comment faire… ? » : il
// l'explique, avec le bouton pour y aller. « Combien », « qui » : il répond avec
// les données de l'école, et seulement ce que le poste de la personne permet.

type Parameter = { type: "classe" | "mois" | "filiere" | "nom"; libelle: string; facultatif?: boolean };
type Question = { id: string; domaine: string; question: string; parametre: Parameter | null; ecran: { libelle: string; chemin: string } | null };
type Catalogue = { total: number; modele: boolean; questions: Question[] };
/** Les personnes entre lesquelles choisir ; une liste vide quand personne ne porte ce nom. */
type Pick = { valeur: string; libelle: string; detail: string };
type Answer = { texte: string; chiffres?: Array<{ libelle: string; valeur: string }>; liste?: { colonnes: string[]; lignes: string[][]; autres?: number }; choix?: Pick[] };
type Result = { question: Question; parametre: string | null; periode?: string | null; reponse: Answer; formulation: string | null; comprise?: string };
/** Ce que l'assistant a compris, renvoyé avec la demande suivante (« et en L2 ? »). */
type Thread = { demande: string; traitement: string };
type Reply = { trouve: boolean; source?: string; refus?: boolean; message?: string; besoinParametre?: boolean; question?: Question; suggestions: Question[]; suite?: Thread } & Partial<Result>;
type Option = { valeur: string; libelle: string };

type Message =
  | { id: string; kind: "moi"; text: string }
  | { id: string; kind: "reponse"; result: Result; close: Question[]; thread?: Thread }
  | { id: string; kind: "precision"; question: Question; note?: string; chosen?: string }
  /** Comment faire : les explications sont gardées par leur nom, et relues dans ce que le poste permet. */
  | { id: string; kind: "faire"; how: string; others: string[] }
  /** `asked` : la demande écrite, reprise quand on touche une des questions proposées. */
  | { id: string; kind: "refus" | "perdu" | "erreur"; text: string; close: Question[]; asked?: string; others?: string[] };
/** Une ligne à toucher : une question, ou une chose à faire. */
type Line = { key: string; text: string; run: () => void };

// Une question libre peut prendre du temps, et une réponse gardée serait vite fausse.
const READING = { timeoutMs: 40_000, skipCache: true };
const HELP = "que-puis-je-demander";
// Les questions du quotidien, proposées pour commencer : les premières que le poste permet.
const EVERYDAY = ["points-attention", "encaisse-aujourdhui", "retards-scolarite", "mon-emploi-du-temps", "mes-heures-du-mois", "notes-manquantes", "inscrits-sans-classe", "demandes-incompletes", "depenses-a-valider", "pointage-aujourdhui", "conges-en-cours", "prospects-relances-dues", "cours-aujourdhui", "inscrits-annee"];

let count = 0;
const newId = () => `${Date.now().toString(36)}-${(count += 1)}`;

/** La conversation reste le temps de l'onglet, pour la personne connectée seulement. */
const keptKey = (user: User | null) => `ipaim-assistant-2:${user?.id ?? user?.email ?? "anonyme"}`;
function keptMessages(user: User | null): Message[] {
  if (typeof window === "undefined") return [];
  try {
    return (JSON.parse(window.sessionStorage.getItem(keptKey(user)) ?? "[]") as Message[]).filter((message) => message.kind !== "precision" || message.chosen);
  } catch {
    return [];
  }
}

const nobody = ({ reponse }: { reponse?: Answer }) => reponse?.choix?.length === 0;
const matching = (questions: Question[], text: string) => (text.trim().length < 3 ? [] : bestAnswers(questions, text, (item) => [item.question, item.domaine]));

export function AssistantPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const catalogue = useLoad<Catalogue>("/assistant", refreshSignal);
  const questions = useMemo(() => (catalogue.data?.questions ?? []).filter((item) => item.id !== HELP), [catalogue.data]);
  const [messages, setMessages] = useState<Message[]>(() => keptMessages(user));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const last = useRef<HTMLParagraphElement>(null);
  const lastMine = messages.findLast((message) => message.kind === "moi")?.id;
  const field = useRef<HTMLInputElement>(null);
  // Les propositions suivent la frappe sans la ralentir.
  const typed = useDeferredValue(text);
  const near = useMemo(() => {
    const found = findHow(user, typed, 2);
    return { hows: found && "item" in found ? [found.item, ...found.others] : [], questions: matching(questions, typed).slice(0, 4) };
  }, [user, questions, typed]);

  // Pour commencer : ce qu'on demande tous les jours, sans rien à préciser.
  const first = useMemo(() => {
    const daily = EVERYDAY.map((id) => questions.find((item) => item.id === id)).filter((item): item is Question => Boolean(item));
    return daily.length > 2 ? daily.slice(0, 5) : [...daily, ...questions.filter((item) => !item.parametre && !daily.includes(item))].slice(0, 4);
  }, [questions]);

  useEffect(() => {
    window.sessionStorage.setItem(keptKey(user), JSON.stringify(messages.slice(-40)));
    // La dernière question en haut de l'écran, sa réponse juste en dessous.
    if (messages.length) last.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [messages, user]);

  // Une précision laissée sans réponse disparaît dès qu'on demande autre chose.
  const add = (...more: Message[]) => setMessages((current) => [...current.filter((message) => message.kind !== "precision" || message.chosen), ...more]);

  const work = async (task: () => Promise<Message>) => {
    setBusy(true);
    try {
      add(await task());
    } catch (failure) {
      const slow = failure instanceof DOMException && (failure.name === "TimeoutError" || failure.name === "AbortError");
      add({ id: newId(), kind: "erreur", text: slow ? "La réponse a mis trop de temps. Redemandez dans un instant." : messageOf(failure, "La réponse n'a pas pu être calculée."), close: [] });
    } finally {
      setBusy(false);
      field.current?.focus();
    }
  };

  const answer = async (question: Question, value: string | null): Promise<Message> => {
    const result = await apiFetch<Result>(`/assistant/questions/${encodeURIComponent(question.id)}/reponse${value ? `?parametre=${encodeURIComponent(value)}` : ""}`, READING);
    if (nobody(result)) return { id: newId(), kind: "precision", question, note: result.reponse.texte };
    return { id: newId(), kind: "reponse", result, close: questions.filter((item) => item.domaine === question.domaine && item.id !== question.id && !item.parametre).slice(0, 2) };
  };

  /** Comment faire quelque chose : la réponse est déjà ici, même sans internet. */
  const explain = (item: HowTo, others: HowTo[] = []) => {
    if (busy) return;
    setAll(false);
    setText("");
    add({ id: newId(), kind: "moi", text: asQuestion(item) }, { id: newId(), kind: "faire", how: item.key, others: others.map((other) => other.key) });
  };
  useAutoOpen("faire", (key) => { const item = howToFor(user, key); if (item) explain(item); });

  /** « Comment faire… ? », avec ses mots ; null quand c'est une question sur les données de l'école. */
  const howReply = (asked: string): Message | null => {
    const found = findHow(user, asked);
    if (!found) return null;
    // « Comment le personnel est-il payé ? » est une question du catalogue, pas un geste.
    const known = rankAnswers(questions.filter((item) => /^(Comment|Où) /.test(item.question)), asked, (item) => [item.question])[0];
    if (known && known.score > found.score) return null;
    if ("closed" in found) return { id: newId(), kind: "refus", text: `« ${found.closed.title} » n'est pas ouvert à votre poste. Demandez à un administrateur.`, close: [] };
    return { id: newId(), kind: "faire", how: found.item.key, others: found.others.map((item) => item.key) };
  };

  /** Une question touchée dans une liste ; ce qu'on avait écrit (un mois, un nom) est repris. */
  const choose = (question: Question, asked?: string) => {
    if (busy) return;
    setAll(false);
    setText("");
    add({ id: newId(), kind: "moi", text: question.question });
    if (asked) {
      void work(async () => {
        const reply = await apiFetch<Result & { besoinParametre?: boolean }>(`/assistant/questions/${encodeURIComponent(question.id)}/reponse?demande=${encodeURIComponent(asked)}`, READING);
        return reply.besoinParametre || nobody(reply) ? { id: newId(), kind: "precision", question } : { id: newId(), kind: "reponse", result: reply, close: [] };
      });
    } else if (question.parametre) add({ id: newId(), kind: "precision", question });
    else void work(() => answer(question, null));
  };

  const precise = (message: Extract<Message, { kind: "precision" }>, value: string | null, label: string) => {
    setMessages((current) => current.map((item) => (item.id === message.id ? { ...message, chosen: label } : item)));
    add({ id: newId(), kind: "moi", text: label });
    void work(() => answer(message.question, value));
  };

  /** La bonne personne, touchée parmi celles qui portent ce nom. */
  const pick = (question: Question, person: Pick) => {
    if (busy) return;
    add({ id: newId(), kind: "moi", text: person.libelle });
    void work(() => answer(question, person.valeur));
  };

  /** Une question écrite avec ses mots. */
  const ask = (event: FormEvent) => {
    event.preventDefault();
    const asked = text.trim();
    if (asked.length < 2 || busy) return;
    setText("");
    const how = howReply(asked);
    add({ id: newId(), kind: "moi", text: asked }, ...(how ? [how] : []));
    if (how) return;
    void work(async () => {
      const before = [...messages].reverse().find((message): message is Extract<Message, { kind: "reponse" }> => message.kind === "reponse")?.thread;
      const reply = await apiFetch<Reply>(`/assistant/demander?texte=${encodeURIComponent(asked)}${before ? `&suite=${encodeURIComponent(JSON.stringify(before))}` : ""}`, READING);
      if (reply.besoinParametre && reply.question) return { id: newId(), kind: "precision", question: reply.question };
      if (reply.reponse && reply.question && nobody({ reponse: reply.reponse })) return { id: newId(), kind: "precision", question: reply.question, note: reply.reponse.texte };
      if (reply.reponse && reply.question) return { id: newId(), kind: "reponse", result: { ...(reply as Result), comprise: reply.comprise === asked ? undefined : reply.comprise }, close: reply.suggestions.slice(0, 2), thread: reply.suite };
      // Pas de réponse dans les données : c'est peut-être quelque chose à faire.
      const others = reply.refus || asksForData(asked) ? [] : searchHow(user, asked, 3).map((item) => item.key);
      return { id: newId(), kind: reply.refus ? "refus" : "perdu", text: reply.message ?? "", close: reply.suggestions.slice(0, 4 - others.length), asked, others };
    });
  };

  if (!catalogue.data && !catalogue.error) return <div className="content-scroll"><LoadingBlock lines={6} /></div>;

  const questionLine = (question: Question, asked?: string): Line => ({ key: question.id, text: question.question, run: () => choose(question, asked) });
  const howLine = (item: HowTo): Line => ({ key: `faire-${item.key}`, text: asQuestion(item), run: () => explain(item) });
  const howLines = (keys: string[]) => keys.map((key) => howToFor(user, key)).filter((item): item is HowTo => Boolean(item)).map(howLine);
  const close = busy ? [] : [...near.hows.map(howLine), ...near.questions.map((question) => questionLine(question))].slice(0, 4);

  const form = (
    <form className="ask-form" onSubmit={ask}>
      {close.length > 0 && <Lines lines={close} />}
      <div>
        <input ref={field} type="text" autoFocus maxLength={400} placeholder="Écrivez votre question, avec vos mots" aria-label="Votre question" value={text} onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="primary-button" disabled={busy || text.trim().length < 2}>Demander</button>
      </div>
    </form>
  );
  const everything = <button type="button" className="link-button" onClick={() => setAll(true)}>Voir toutes les questions possibles</button>;

  return (
    <div className="content-scroll ask">
      {catalogue.error && !catalogue.data && <p className="notice warn">{catalogue.error}</p>}
      {!messages.length ? (
        <section className="ask-start">
          <h2>Que voulez-vous savoir ?</h2>
          {form}
          {!close.length && <><p>Par exemple :</p><Lines lines={[...gesturesFor(user).slice(0, 2).map(howLine), ...first.slice(0, 3).map((question) => questionLine(question))]} />{everything}</>}
        </section>
      ) : (
        <>
          <PageActions><button type="button" className="secondary-button" disabled={busy} onClick={() => { setMessages([]); setText(""); }}><RotateCcw size={18} aria-hidden="true" /> Tout effacer</button></PageActions>
          <div className="ask-thread" aria-live="polite">
            {messages.map((message) => {
              if (message.kind === "moi") return <p key={message.id} ref={message.id === lastMine ? last : undefined} className="ask-me">{message.text}</p>;
              if (message.kind === "reponse") return <AnswerCard key={message.id} user={user} message={message} close={message.close.map((question) => questionLine(question))} onPick={pick} />;
              if (message.kind === "faire") {
                const item = howToFor(user, message.how);
                return item && <HowCard key={message.id} item={item} others={howLines(message.others)} />;
              }
              if (message.kind === "precision") return <Precision key={message.id} message={message} busy={busy} onSubmit={(value, label) => precise(message, value, label)} />;
              const other = [...howLines(message.others ?? []), ...message.close.map((question) => questionLine(question, message.asked))];
              return (
                <Card key={message.id} warn={message.kind !== "perdu"}>
                  <p>{message.text}</p>
                  {other.length > 0 && <>{message.kind === "refus" && <small>Vous pouvez demander :</small>}<Lines lines={other} /></>}
                </Card>
              );
            })}
            {busy && <Card><p className="ask-wait">Je cherche…</p></Card>}
          </div>
          <div className="ask-foot">{form}{everything}</div>
        </>
      )}
      {all && <AllQuestions questions={questions} hows={gesturesFor(user)} questionLine={questionLine} howLine={howLine} onClose={() => setAll(false)} />}
    </div>
  );
}

const Lines = ({ lines }: { lines: Line[] }) => (
  <ul className="ask-lines">
    {lines.map((line) => <li key={line.key}><button type="button" onClick={line.run}>{line.text}<ChevronRight size={18} aria-hidden="true" /></button></li>)}
  </ul>
);

const Card = ({ children, warn }: { children: ReactNode; warn?: boolean }) => <div className={`ask-card${warn ? " warn" : ""}`}>{children}</div>;

/** Comment faire : ce qu'on a compris, quoi toucher, et le bouton pour y aller. */
function HowCard({ item, others }: { item: HowTo; others: Line[] }) {
  return (
    <Card>
      <h3>{item.title}</h3>
      <HowSteps steps={item.steps} />
      <HowButton item={item} main />
      {others.length > 0 && <><small>Ou bien :</small><Lines lines={others} /></>}
    </Card>
  );
}

function AnswerCard({ user, message, close, onPick }: { user: User | null; message: Extract<Message, { kind: "reponse" }>; close: Line[]; onPick: (question: Question, person: Pick) => void }) {
  const { result } = message;
  const { reponse } = result;
  if (reponse.choix) {
    return (
      <Card>
        <p>{reponse.texte}</p>
        <ul className="ask-lines">
          {reponse.choix.map((person) => <li key={person.valeur}><button type="button" onClick={() => onPick(result.question, person)}><span>{person.libelle}<small>{person.detail}</small></span><ChevronRight size={18} aria-hidden="true" /></button></li>)}
        </ul>
      </Card>
    );
  }
  const screen = result.question.ecran;
  const reachable = screen && screen.chemin !== "/" && canAccessView(user, parsePath(screen.chemin.split("?")[0]).view);
  const more = reponse.liste?.autres ?? 0;
  const said = result.formulation || reponse.texte;
  // Ce que l'assistant a compris, quand la réponse ne le dit pas déjà.
  const understood = [result.comprise && `J'ai compris : ${result.comprise}`, result.periode && !said.toLowerCase().includes(result.periode.toLowerCase()) && result.periode].filter(Boolean).join(" · ");
  return (
    <Card>
      {understood && <small>{understood}</small>}
      <p>{said}</p>
      {Boolean(reponse.chiffres?.length) && <dl className="facts">{reponse.chiffres!.map((item) => <div key={item.libelle}><dt>{item.libelle}</dt><dd>{item.valeur}</dd></div>)}</dl>}
      {reponse.liste && (
        <div className="table-wrap">
          <table className="plain-table">
            <thead><tr>{reponse.liste.colonnes.map((column) => <th key={column}>{column}</th>)}</tr></thead>
            <tbody>
              {reponse.liste.lignes.map((line, index) => <tr key={index}>{line.map((cell, column) => <td key={column} data-label={reponse.liste!.colonnes[column]}>{reponse.liste!.colonnes[column]?.startsWith("Téléphone") ? phoneText(cell) : cell}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
      {more > 0 && <small>{more > 1 ? `Et ${more} autres.` : "Et une autre."}</small>}
      {reachable && <button type="button" className="secondary-button" onClick={() => navigateTo(screen.chemin)}>Ouvrir « {screen.libelle} »</button>}
      {close.length > 0 && <><small>Vous pouvez aussi demander :</small><Lines lines={close} /></>}
    </Card>
  );
}

/** Ce qu'il faut préciser avant de répondre : une classe, un mois ou un nom. */
function Precision({ message, busy, onSubmit }: { message: Extract<Message, { kind: "precision" }>; busy: boolean; onSubmit: (value: string | null, label: string) => void }) {
  const parameter = message.question.parametre!;
  const wanted = { classe: "Quelle classe ?", mois: "Quel mois ?", filiere: "Quelle filière ?", nom: `${parameter.libelle} ?` }[parameter.type];
  const open = !message.chosen;
  const options = useLoad<Option[]>(open && parameter.type !== "nom" ? `/assistant/questions/${encodeURIComponent(message.question.id)}/options` : null);
  const [value, setValue] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const chosen = value.trim();
    onSubmit(chosen || null, parameter.type === "nom" ? chosen : options.data?.find((option) => option.valeur === chosen)?.libelle ?? "Ce mois-ci");
  };
  return (
    <Card>
      <p>{message.note ?? wanted}</p>
      {open && (
        <form className="ask-precise" onSubmit={submit}>
          {parameter.type === "nom"
            ? <input autoFocus required minLength={2} maxLength={80} aria-label={parameter.libelle} value={value} onChange={(event) => setValue(event.target.value)} />
            : (
              <select autoFocus aria-label={parameter.libelle} required={!parameter.facultatif} value={value} onChange={(event) => setValue(event.target.value)}>
                <option value="">{!options.data ? "Chargement…" : parameter.facultatif ? "Ce mois-ci" : "Choisir"}</option>
                {options.data?.map((option) => <option key={option.valeur} value={option.valeur}>{option.libelle}</option>)}
              </select>
            )}
          <button type="submit" className="primary-button" disabled={busy}>Continuer</button>
        </form>
      )}
      {options.error && <p className="form-error">{options.error}</p>}
    </Card>
  );
}

/** Tout ce qu'on peut demander, sujet par sujet. */
function AllQuestions({ questions, hows, questionLine, howLine, onClose }: { questions: Question[]; hows: HowTo[]; questionLine: (question: Question) => Line; howLine: (item: HowTo) => Line; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const found = [
    ...(query.trim().length > 2 ? bestAnswers(hows, query, (item) => [item.title, item.words]).slice(0, 6).map(howLine) : []),
    ...matching(questions, query).slice(0, 30).map(questionLine),
  ];
  const topics = [...new Set(questions.map((item) => item.domaine))];
  return (
    <Modal title="Toutes les questions possibles" onClose={onClose}>
      <SearchBox value={query} onChange={setQuery} placeholder="Chercher une question" />
      {query.trim().length > 2
        ? found.length ? <Lines lines={found} /> : <p className="quiet-note">Rien avec ces mots. Posez quand même votre question : l&apos;assistant comprend d&apos;autres façons de dire.</p>
        : (
          <>
            <details className="sheet-more"><summary>Comment faire ?</summary><Lines lines={hows.map(howLine)} /></details>
            {topics.map((topic) => <details key={topic} className="sheet-more"><summary>{topic}</summary><Lines lines={questions.filter((item) => item.domaine === topic).map(questionLine)} /></details>)}
          </>
        )}
    </Modal>
  );
}
