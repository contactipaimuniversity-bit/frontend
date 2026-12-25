"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { toast } from "@/components/feedback";
import { DocumentsPanel } from "@/components/documents-panel";
import { LoadingBlock, messageOf, send } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import { apiFetch } from "@/lib/api";
import { SheetApplication, SheetEnrollment } from "@/lib/students";
import { RequiredElement, User } from "@/lib/types";

// Les pièces et fournitures à apporter : on touche celle qu'on vient de recevoir.

const RECEIVED = ["FOURNI", "SUBSTITUE"];

export function PiecesTab({ enrollment, applications, user, onChanged }: { enrollment?: SheetEnrollment; applications: SheetApplication[]; user: User | null; onChanged: () => void }) {
  const files = [
    ...(enrollment ? [{ type: "inscription" as const, id: enrollment.inscriptionId, title: `Pour l'inscription ${enrollment.annee}` }] : []),
    ...applications.map((item) => ({ type: "demande-bourse" as const, id: item.id, title: "Pour la demande de bourse" })),
  ];
  return <>{files.map((file) => <PiecesOf key={file.id} {...file} title={files.length > 1 ? file.title : "Pièces à apporter"} user={user} onChanged={onChanged} />)}</>;
}

function PiecesOf({ type, id, title, user, onChanged }: { type: "inscription" | "demande-bourse"; id: string; title: string; user: User | null; onChanged: () => void }) {
  const [elements, setElements] = useState<RequiredElement[] | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState("");
  const enrollment = type === "inscription";
  const resource = enrollment ? "inscriptions" : "demandes-bourse";
  const area = enrollment ? "enrollments" : "scholarships";
  const canEdit = hasAccess(user, area, "edit");
  const seesDocuments = hasAccess(user, area) || hasAccess(user, "certificates") || hasAccess(user, "academics");
  useEffect(() => {
    let active = true;
    void apiFetch<RequiredElement[]>(`/${resource}/${id}/elements`)
      .then((list) => { if (active) setElements(list); })
      .catch((failure) => { if (active) setError(messageOf(failure, "Les pièces n'ont pas pu être lues.")); });
    return () => { active = false; };
  }, [id, resource]);
  // Ce qui se paie est dans l'onglet Paiements : ici, seulement ce qui s'apporte.
  const pieces = (elements ?? []).filter((item) => item.montantAttendu === null || item.montantAttendu === undefined);
  const set = async (piece: RequiredElement, statut: string) => {
    const previous = piece.statut;
    const show = (value: string) => setElements((current) => current?.map((item) => (item.id === piece.id ? { ...item, statut: value } : item)) ?? null);
    show(statut);
    setSaving(piece.id);
    try {
      await send(`/${resource}/${id}/elements/${piece.elementRequis.id}`, "PATCH", statut === "SUBSTITUE" ? { statut, elementSubstitutUtiliseId: piece.elementRequis.elementSubstitutId } : { statut }, true);
      onChanged();
    } catch (failure) {
      show(previous);
      toast(messageOf(failure, "La pièce n'a pas pu être enregistrée."), "error");
    } finally {
      setSaving("");
    }
  };
  const received = pieces.filter((item) => RECEIVED.includes(item.statut)).length;
  return (
    <section className="sheet-part">
      <h2>{title}</h2>
      {error && <p className="form-error">{error}</p>}
      {!elements && !error && <LoadingBlock lines={5} />}
      {elements && !pieces.length && <p className="quiet-note">Aucune pièce n&apos;est demandée.</p>}
      {pieces.length > 0 && <p className="quiet-note">{received === pieces.length ? "Tout a été apporté." : `${received} sur ${pieces.length} apportées.`}{canEdit ? " Touchez une pièce quand vous la recevez." : ""}</p>}
      <ul className="piece-list">
        {pieces.map((piece) => {
          const done = RECEIVED.includes(piece.statut);
          const spare = (piece.elementRequis as { elementSubstitut?: { nom: string } | null }).elementSubstitut?.nom;
          return (
            <li key={piece.id}>
              <button type="button" role="checkbox" aria-checked={done} disabled={!canEdit || saving === piece.id} onClick={() => void set(piece, done ? "ATTENDU" : "FOURNI")}>
                <i aria-hidden="true">{done && <Check size={17} strokeWidth={3} />}</i>
                <span><strong>{piece.elementRequis.nom}</strong>{piece.statut === "SUBSTITUE" ? <small>Remplacée par : {spare ?? "une autre pièce"}</small> : !done && piece.elementRequis.obligatoire === false && <small>Pas obligatoire</small>}</span>
              </button>
              {canEdit && !done && spare && <button type="button" className="link-button" disabled={saving === piece.id} onClick={() => void set(piece, "SUBSTITUE")}>A apporté : {spare}</button>}
            </li>
          );
        })}
      </ul>
      {seesDocuments && (
        <details className="sheet-more">
          <summary>Copies scannées</summary>
          <DocumentsPanel target={enrollment ? "INSCRIPTION" : "DEMANDE_BOURSE"} id={id} canEdit={canEdit || (enrollment && hasAccess(user, "academics", "edit"))} suggestions={pieces.map((item) => item.elementRequis.nom)} />
        </details>
      )}
    </section>
  );
}
