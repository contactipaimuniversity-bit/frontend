"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui-kit";
import { SOURCE_TITLES, type Campaign, type Marks, type Section } from "@/lib/evaluation-pdf";

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `n${Math.random().toString(36).slice(2)}`);

export function CampaignBadge({ campaign }: { campaign: Campaign }) {
  const states = { A_VENIR: ["wait", "À venir"], EN_COURS: ["ok", "En cours"], TERMINEE: ["run", "Auto-évaluation terminée"], CLOTUREE: ["off", "Clôturée"] } as const;
  const [tone, label] = states[campaign.etat];
  return <Badge tone={tone}>{label}</Badge>;
}

// Rubriques et lignes d'une fiche : ajouter, modifier, ordonner, retirer.
export function SectionsEditor({ sections, onChange, lineLabel, detailLabel }: { sections: Section[]; onChange: (sections: Section[]) => void; lineLabel: string; detailLabel?: string }) {
  const update = (index: number, change: Partial<Section>) => onChange(sections.map((section, position) => (position === index ? { ...section, ...change } : section)));
  const move = <T,>(list: T[], index: number, step: number) => {
    const next = [...list];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    return next;
  };
  return (
    <div className="sections-editor">
      {sections.map((section, index) => (
        <fieldset className="sections-editor-block" key={section.id}>
          <div className="sections-editor-head">
            <label>
              Rubrique{section.source && SOURCE_TITLES[section.source] ? ` · ${SOURCE_TITLES[section.source]}` : ""}
              <input required maxLength={160} value={section.titre} placeholder="Titre de la rubrique" onChange={(event) => update(index, { titre: event.target.value })} />
            </label>
            <div className="action-group">
              <button type="button" className="row-action icon-action" aria-label="Monter la rubrique" title="Monter" disabled={index === 0} onClick={() => onChange(move(sections, index, -1))}><ArrowUp size={15} aria-hidden="true" /></button>
              <button type="button" className="row-action icon-action" aria-label="Descendre la rubrique" title="Descendre" disabled={index === sections.length - 1} onClick={() => onChange(move(sections, index, 1))}><ArrowDown size={15} aria-hidden="true" /></button>
              <button type="button" className="row-action icon-action danger-row-action" aria-label="Retirer la rubrique" title="Retirer la rubrique" onClick={() => onChange(sections.filter((_, position) => position !== index))}><Trash2 size={15} aria-hidden="true" /></button>
            </div>
          </div>
          {section.lignes.map((line, lineIndex) => {
            const setLine = (change: Partial<typeof line>) => update(index, { lignes: section.lignes.map((item, position) => (position === lineIndex ? { ...item, ...change } : item)) });
            return (
              <div className="sections-editor-line" key={line.id}>
                <textarea required rows={1} maxLength={500} aria-label={lineLabel} placeholder={lineLabel} value={line.texte} onChange={(event) => setLine({ texte: event.target.value })} />
                {detailLabel && <textarea rows={1} maxLength={500} aria-label={detailLabel} placeholder={detailLabel} value={line.detail ?? ""} onChange={(event) => setLine({ detail: event.target.value })} />}
                <div className="action-group">
                  <button type="button" className="row-action icon-action" aria-label="Monter la ligne" title="Monter" disabled={lineIndex === 0} onClick={() => update(index, { lignes: move(section.lignes, lineIndex, -1) })}><ArrowUp size={14} aria-hidden="true" /></button>
                  <button type="button" className="row-action icon-action danger-row-action" aria-label="Retirer la ligne" title="Retirer" onClick={() => update(index, { lignes: section.lignes.filter((_, position) => position !== lineIndex) })}><Trash2 size={14} aria-hidden="true" /></button>
                </div>
              </div>
            );
          })}
          <button type="button" className="outline-button small" onClick={() => update(index, { lignes: [...section.lignes, { id: newId(), texte: "", detail: null }] })}><Plus size={14} aria-hidden="true" /> Ajouter : {lineLabel.toLowerCase()}</button>
        </fieldset>
      ))}
      <button type="button" className="secondary-button" onClick={() => onChange([...sections, { id: newId(), titre: "", lignes: [{ id: newId(), texte: "", detail: null }] }])}><Plus size={15} aria-hidden="true" /> Ajouter une rubrique</button>
    </div>
  );
}

// Fiche affichée en lecture.
export function SectionsView({ sections, empty = "Aucune rubrique pour l'instant." }: { sections: Section[]; empty?: string }) {
  if (!sections.length) return <p className="empty-state">{empty}</p>;
  return (
    <div className="sections-view">
      {sections.map((section) => (
        <div key={section.id}>
          <h4>{section.titre}</h4>
          <ul>{section.lignes.map((line) => <li key={line.id}>{line.texte}{line.detail && <small className="cell-detail">{line.detail}</small>}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

const GRADES = Array.from({ length: 10 }, (_, index) => index + 1);

// Grille de notes de 1 à 10 : on modifie les siennes, l'autre colonne se lit.
export function MarksGrid({ sections, marks, onChange, other, otherLabel }: { sections: Section[]; marks: Marks; onChange?: (update: (current: Marks) => Marks) => void; other?: Marks; otherLabel?: string }) {
  const set = (id: string, change: Partial<Marks[string]>) => onChange?.((current) => ({ ...current, [id]: { note: current[id]?.note ?? null, commentaire: current[id]?.commentaire ?? null, ...change } }));
  return (
    <div className="marks-grid">
      {sections.map((section) => (
        <section key={section.id}>
          <h4>{section.titre}{section.source && SOURCE_TITLES[section.source] && <small>{SOURCE_TITLES[section.source]}</small>}</h4>
          {section.lignes.map((line) => {
            const own = marks[line.id];
            const theirs = other?.[line.id];
            return (
              <div className="marks-line" key={line.id}>
                <div className="marks-question">
                  <strong>{line.texte}</strong>
                  {line.detail && <small className="cell-detail">{line.detail}</small>}
                  {other && <p className="marks-other">{otherLabel} : <b>{theirs?.note ?? "—"}</b>{theirs?.note ? " / 10" : ""}{theirs?.commentaire ? ` · ${theirs.commentaire}` : ""}</p>}
                </div>
                {onChange ? (
                  <div className="marks-answer">
                    <div className="marks-scale" role="radiogroup" aria-label={`Note pour : ${line.texte}`}>
                      {GRADES.map((grade) => (
                        <button type="button" key={grade} role="radio" aria-checked={own?.note === grade} className={own?.note === grade ? "is-chosen" : ""} onClick={() => set(line.id, { note: grade })}>{grade}</button>
                      ))}
                    </div>
                    <input maxLength={1000} aria-label={`Commentaire pour : ${line.texte}`} placeholder="Commentaire (facultatif)" value={own?.commentaire ?? ""} onChange={(event) => set(line.id, { commentaire: event.target.value })} />
                  </div>
                ) : (
                  <div className="marks-answer"><strong>{own?.note ? `${own.note} / 10` : "—"}</strong>{own?.commentaire && <small className="cell-detail">{own.commentaire}</small>}</div>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}

export const missingMarks = (marks: Marks, sections: Section[]) => sections.flatMap((section) => section.lignes).filter((line) => !marks[line.id]?.note).length;
