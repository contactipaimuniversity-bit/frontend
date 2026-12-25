"use client";

import { FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { MessageSquarePlus, Plus, Trash2 } from "lucide-react";
import { toast } from "@/components/feedback";
import { FormActions, Modal, messageOf, useAction, useKept } from "@/components/ui-kit";
import { BLOCKS, Marks, SOURCES, Section, SheetKind, questionsOf, withoutMark } from "@/lib/evaluations";

// Donner ses notes : une question ouverte à la fois, la suivante s'ouvre toute
// seule. Rien à enregistrer : chaque note l'est dès qu'elle est donnée.

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `n${Math.random().toString(36).slice(2)}`);
const GRADES = Array.from({ length: 10 }, (_, index) => index + 1);
const partTitle = (section: Section) => {
  const source = section.source ? SOURCES[section.source] : "";
  return !source || section.titre.toLowerCase().startsWith(source.toLowerCase()) ? section.titre : `${source} : ${section.titre}`;
};
const count = (total: number, one: string) => `${total} ${one}${total > 1 ? "s" : ""}`;

type Side = { label: string; marks: Marks };
/** Les notes déjà données, à lire : une ou deux par question. */
function Values({ id, sides }: { id: string; sides: Side[] }) {
  return sides.map((side) => <span key={side.label} className="mark-value"><small>{side.label}</small><b>{side.marks[id]?.note ?? "—"}</b></span>);
}
function Remarks({ id, sides }: { id: string; sides: Side[] }) {
  return sides.flatMap((side) => (side.marks[id]?.commentaire ? [<small key={side.label} className="mark-remark">{side.label.replace(/note$/, "remarque")} : {side.marks[id].commentaire}</small>] : []));
}

/** Toutes les questions avec leurs notes, sans rien à toucher. */
export function MarkTable({ sections, sides }: { sections: Section[]; sides: Side[] }) {
  return sections.map((section) => (
    <section key={section.id} className="mark-part">
      <h3>{partTitle(section)}</h3>
      <ul className="mark-lines">
        {section.lignes.map((line) => (
          <li key={line.id}>
            <div className="mark-line">
              <span><strong>{line.texte}</strong>{line.detail && <small>{line.detail}</small>}<Remarks id={line.id} sides={sides} /></span>
              <Values id={line.id} sides={sides} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  ));
}

export type MarksBody = { notes: Marks; commentaire: string; terminer: boolean };
type Draft = Omit<MarksBody, "terminer">;

/** La feuille à remplir : les questions, une remarque, et un seul bouton en bas. */
export function MarkForm({ id, sections, notes, comment, label, other, commentLabel, finishLabel, beforeFinish, onWrite }: {
  /** Reconnaît cette feuille : ce qui n'est pas parti est retrouvé en revenant. */
  id: string;
  sections: Section[];
  notes: Marks;
  comment: string | null;
  /** Le nom de la note qu'on donne : « Votre note », « Sa note ». */
  label: string;
  other?: Side;
  commentLabel: string;
  finishLabel: string;
  /** Une dernière question avant d'envoyer ; « non » laisse tout en place. */
  beforeFinish?: () => Promise<boolean>;
  /** Écrit les notes et met l'écran à jour. */
  onWrite: (body: MarksBody) => Promise<void>;
}) {
  const [draft, setDraft] = useKept<Draft | null>(`evaluation:${id}`, null);
  const value: Draft = draft ?? { notes, commentaire: comment ?? "" };
  const missing = withoutMark(value.notes, sections);
  const all = questionsOf(sections);
  const [open, setOpen] = useState<string | null>(() => missing[0]?.id ?? null);
  const [remark, setRemark] = useState<string | null>(null);
  const [failure, setFailure] = useState("");
  const action = useAction();
  const list = useRef<HTMLDivElement>(null);
  const sending = useRef<Promise<void>>(Promise.resolve());
  // Ce qui reste à enregistrer ; vidé avant l'envoi final, pour que rien ne reparte après lui.
  const waiting = useRef<Draft | null>(draft);
  const edit = (next: Draft) => { waiting.current = next; setDraft(next); return next; };

  // Chaque changement part tout seul un instant après ; ce qui change pendant l'envoi repart ensuite.
  const store = (content: Draft) => {
    sending.current = sending.current.then(async () => {
      if (!waiting.current) return;
      try {
        await onWrite({ ...content, terminer: false });
        if (waiting.current === content) waiting.current = null;
        setDraft((current) => (current === content ? null : current));
        setFailure("");
      } catch (problem) {
        setFailure(messageOf(problem, "Vos notes ne sont pas encore enregistrées."));
      }
    });
    return sending.current;
  };
  const push = useEffectEvent(() => { if (waiting.current) void store(waiting.current); });
  useEffect(() => {
    if (!draft) return;
    const timer = window.setTimeout(push, 700);
    return () => window.clearTimeout(timer);
  }, [draft]);
  // Partir juste après une note ne la perd pas.
  useEffect(() => () => push(), []);

  const show = (question: string | null) => {
    setOpen(question);
    setRemark(null);
    if (!question) return;
    requestAnimationFrame(() => list.current?.querySelector(`[data-question="${CSS.escape(question)}"]`)?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  };
  const change = (question: string, part: Partial<Marks[string]>) => {
    const before = value.notes[question] ?? { note: null, commentaire: null };
    return edit({ ...value, notes: { ...value.notes, [question]: { ...before, ...part } } });
  };
  const choose = (question: string, note: number) => {
    const left = withoutMark(change(question, { note }).notes, sections);
    const place = all.findIndex((line) => line.id === question);
    show((left.find((line) => all.indexOf(line) > place) ?? left[0])?.id ?? null);
  };
  const finish = () =>
    action.run(async () => {
      if (beforeFinish && !(await beforeFinish())) return;
      await sending.current;
      waiting.current = null;
      try {
        await onWrite({ ...value, terminer: true });
        setDraft(null);
        // La suite se lit en haut de la page.
        document.querySelector(".content-area")?.scrollTo({ top: 0 });
        window.scrollTo({ top: 0 });
      } catch (problem) {
        waiting.current = value;
        throw problem;
      }
    });

  const done = all.length - missing.length;
  const status = failure ? "Pas encore enregistré" : draft ? "Enregistrement…" : done ? "C'est enregistré" : "";
  return (
    <div ref={list}>
      {sections.map((section) => (
        <section key={section.id} className="mark-part">
          <h3>{partTitle(section)}</h3>
          <ul className="mark-lines">
            {section.lignes.map((line) => {
              const own = value.notes[line.id];
              const opened = open === line.id;
              const writing = remark === line.id || Boolean(own?.commentaire);
              return (
                <li key={line.id} data-question={line.id} data-open={opened || undefined}>
                  <button type="button" className="mark-line" aria-expanded={opened} onClick={() => show(opened ? null : line.id)}>
                    <span>
                      <strong>{line.texte}</strong>
                      {line.detail && <small>{line.detail}</small>}
                      {other && <Remarks id={line.id} sides={[other]} />}
                      {!opened && own?.commentaire && <small className="mark-remark">{own.commentaire}</small>}
                    </span>
                    {other && <Values id={line.id} sides={[other]} />}
                    <span className="mark-value own"><small>{label}</small><b>{own?.note ?? "—"}</b></span>
                  </button>
                  {opened && (
                    <div className="mark-choice">
                      <div className="mark-scale" role="radiogroup" aria-label={`${label} : ${line.texte}`}>
                        {GRADES.map((grade) => <button key={grade} type="button" role="radio" aria-checked={own?.note === grade} onClick={() => choose(line.id, grade)}>{grade}</button>)}
                      </div>
                      <p className="mark-ends"><span>1 : insuffisant</span><span>10 : excellent</span></p>
                      {writing
                        ? <input maxLength={1000} autoFocus={remark === line.id} aria-label={`Remarque : ${line.texte}`} placeholder="Votre remarque" value={own?.commentaire ?? ""} onChange={(event) => { setRemark(line.id); change(line.id, { commentaire: event.target.value }); }} />
                        : <button type="button" className="link-button" onClick={() => setRemark(line.id)}><MessageSquarePlus size={17} aria-hidden="true" /> Ajouter une remarque</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <label className="field mark-comment">
        <span className="field-label">{commentLabel}</span>
        <textarea rows={3} maxLength={2000} value={value.commentaire} onChange={(event) => edit({ ...value, commentaire: event.target.value })} />
      </label>
      {(failure || action.error) && <p className="notice warn grade-problem" role="alert"><span>{action.error || failure}</span>{failure && !action.error && <button type="button" className="link-button" onClick={() => void store(edit(value))}>Réessayer</button>}</p>}
      <div className="save-bar" role="region" aria-label="Terminer">
        <p><strong>{count(done, "note")} sur {all.length}</strong>{status && <span>{status}</span>}</p>
        {missing.length
          ? <button type="button" className="primary-button compact" onClick={() => show(missing.find((line) => line.id !== open)?.id ?? missing[0].id)}>Question suivante</button>
          : <button type="button" className="primary-button compact" disabled={action.busy} onClick={() => void finish()}>{action.busy ? "Un instant…" : finishLabel}</button>}
      </div>
    </div>
  );
}

// ---------- Les missions, les objectifs et les questions ----------

/** Une partie de la fiche, à lire. */
export function BlockView({ sections, empty }: { sections: Section[]; empty: string }) {
  const filled = sections.filter((section) => section.lignes.length);
  if (!filled.length) return <p className="quiet-note">{empty}</p>;
  return (
    <div className="block-view">
      {filled.map((section) => (
        <div key={section.id}>
          <h3>{section.titre}</h3>
          <ul>{section.lignes.map((line) => <li key={line.id}>{line.texte}{line.detail && <small>{line.detail}</small>}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

/** Écrire ou corriger une partie : une ligne par mission, objectif ou question. */
export function BlockWindow({ kind, sections, superior, people, note, onClose, onSave }: {
  kind: SheetKind;
  sections: Section[];
  superior: string | null;
  /** Les noms proposés pour « Son responsable ». */
  people: string[];
  note?: string;
  onClose: () => void;
  onSave: (body: Record<string, unknown>) => Promise<void>;
}) {
  const words = BLOCKS[kind];
  const empty = (): Section => ({ id: newId(), titre: "", lignes: [{ id: newId(), texte: "", detail: null }] });
  const [draft, setDraft] = useState<Section[]>(() => (sections.length ? sections : [empty()]));
  const [boss, setBoss] = useState(superior ?? "");
  const action = useAction();
  const update = (id: string, change: Partial<Section>) => setDraft((current) => current.map((section) => (section.id === id ? { ...section, ...change } : section)));
  // Une ligne de plus, juste sous celle qu'on vient d'écrire : Entrée suffit.
  const addLine = (section: Section, after = section.lignes.length - 1) => {
    const line = { id: newId(), texte: "", detail: null };
    update(section.id, { lignes: [...section.lignes.slice(0, after + 1), line, ...section.lignes.slice(after + 1)] });
    requestAnimationFrame(() => document.getElementById(`ligne-${line.id}`)?.focus());
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void action.run(async () => {
      // Une ligne laissée vide ne compte pas ; une partie sans titre prend celui de la fiche.
      const kept = draft
        .map((section) => ({ ...section, titre: section.titre.trim() || words.part, lignes: section.lignes.filter((line) => line.texte.trim()) }))
        .filter((section) => section.lignes.length);
      await onSave({ [kind]: kept, ...(kind === "poste" ? { superieur: boss } : {}) });
      toast("C'est enregistré.");
      onClose();
    });
  };
  return (
    <Modal title={words.title} wide onClose={onClose}>
      <form className="entity-form" onSubmit={submit}>
        {note && <p className="quiet-note">{note}</p>}
        {kind === "poste" && (
          <label>Son responsable (facultatif)
            <input maxLength={120} list="responsables" value={boss} placeholder="Nom de la personne" onChange={(event) => setBoss(event.target.value)} />
            <datalist id="responsables">{people.map((name) => <option key={name} value={name} />)}</datalist>
          </label>
        )}
        {draft.map((section) => (
          <fieldset key={section.id} className="write-part">
            <label>Titre
              <input maxLength={160} value={section.titre} placeholder={words.part} onChange={(event) => update(section.id, { titre: event.target.value })} />
            </label>
            {kind === "objectifs" && <p className="write-heads" aria-hidden="true"><span>L&apos;objectif</span><span>À quoi voir que c&apos;est réussi</span></p>}
            <ul className="write-lines">
              {section.lignes.map((line, index) => {
                const setLine = (change: Partial<typeof line>) => update(section.id, { lignes: section.lignes.map((item) => (item.id === line.id ? { ...item, ...change } : item)) });
                return (
                  <li key={line.id}>
                    <textarea id={`ligne-${line.id}`} rows={1} maxLength={500} aria-label={`${words.line}, ligne ${index + 1}`} placeholder={`Exemple : ${words.example}`} value={line.texte} onChange={(event) => setLine({ texte: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); addLine(section, index); } }} />
                    {kind === "objectifs" && <textarea rows={1} maxLength={500} aria-label={`À quoi voir que c'est réussi, ligne ${index + 1}`} placeholder="À quoi voir que c'est réussi ?" value={line.detail ?? ""} onChange={(event) => setLine({ detail: event.target.value })} />}
                    <button type="button" aria-label={`Enlever la ligne ${index + 1}`} onClick={() => update(section.id, { lignes: section.lignes.filter((item) => item.id !== line.id) })}><Trash2 size={18} aria-hidden="true" /></button>
                  </li>
                );
              })}
            </ul>
            <div className="write-actions">
              <button type="button" className="link-button" onClick={() => addLine(section)}><Plus size={17} aria-hidden="true" /> {words.add}</button>
              {draft.length > 1 && <button type="button" className="link-button danger" onClick={() => setDraft(draft.filter((item) => item.id !== section.id))}>Enlever cette partie</button>}
            </div>
          </fieldset>
        ))}
        <button type="button" className="secondary-button" onClick={() => setDraft([...draft, empty()])}><Plus size={18} aria-hidden="true" /> Ajouter une partie</button>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        <FormActions busy={action.busy} onCancel={onClose} />
      </form>
    </Modal>
  );
}
