"use client";

import { useState } from "react";
import { ListItem, ListRows } from "@/components/student-rows";
import { CertificatesModal } from "@/components/student-windows";
import { LoadingBlock, Modal, SearchBox, useAllPages, useAutoOpen, useKept, useLoad } from "@/components/ui-kit";
import { navigateTo, pathForPerson } from "@/lib/routes";
import { searchIn } from "@/lib/search-match";
import { PersonSheet, StudentsList, left, sheetPath, studentsPath } from "@/lib/students";
import { openCollect } from "@/lib/tasks";
import { Application, User } from "@/lib/types";

// Un certificat : on cherche la personne, le système propose ceux qu'elle peut
// avoir et dit, pour les autres, ce qui manque.

type Line = { personId: string; nom: string; prenom: string; matricule: string | null; telephone: string | null; about: string };

export function CertificatesPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const students = useLoad<StudentsList>(studentsPath(), refreshSignal);
  const accepted = useAllPages<Application>("/demandes-bourse", refreshSignal);
  const [query, setQuery] = useKept("certificats:recherche", "");
  const [open, setOpen] = useState<string | null>(null);
  useAutoOpen("q", setQuery);
  const lines: Line[] | null = students.data ? students.data.etudiants.filter((row) => !left(row)).map((row) => ({ personId: row.personneId, nom: row.nom, prenom: row.prenom, matricule: row.matricule, telephone: row.telephone, about: row.classe?.nom ?? `${row.niveau} · ${row.filiere}` })) : null;
  const known = new Set(lines?.map((line) => line.personId));
  // Un candidat dont la bourse est accordée peut déjà avoir son certificat de bourse.
  const candidates = (accepted.rows ?? []).flatMap((item) => (item.statut === "ACCEPTEE" && item.personne && item.typeBourse && !known.has(item.personne.id) ? [{ personId: item.personne.id, nom: item.personne.nom, prenom: item.personne.prenom, matricule: item.personne.matricule ?? null, telephone: item.personne.telephone ?? null, about: "Bourse accordée" }] : []));
  const all = lines ? [...lines, ...candidates].sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, "fr")) : null;
  const { rows, near } = searchIn(all, query, (line) => [`${line.prenom} ${line.nom}`, line.matricule, line.telephone, line.about]);
  return (
    <div className="content-scroll">
      <p className="quiet-note">Cherchez la personne : ses certificats prêts à imprimer s&apos;affichent.</p>
      <div className="list-tools"><SearchBox autoFocus value={query} onChange={setQuery} placeholder="Nom, matricule ou téléphone" near={near} /></div>
      {students.error && !students.data && <p className="notice warn">{students.error}</p>}
      <ListRows key={query} items={rows ? rows.map((line): ListItem<Line> => ({ key: line.personId, name: `${line.nom} ${line.prenom}`, detail: line.matricule ?? "Pas encore de matricule", side: line.about, row: line })) : students.error ? [] : null}
        onOpen={(line) => setOpen(line.personId)}
        empty={<p>{query ? `Personne ne correspond à « ${query} ».` : "Aucun étudiant pour l'instant."}</p>} />
      {open && <PersonCertificates personId={open} user={user} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PersonCertificates({ personId, user, onClose }: { personId: string; user: User | null; onClose: () => void }) {
  const sheet = useLoad<PersonSheet>(sheetPath(personId));
  if (!sheet.data) return <Modal title="Certificats" onClose={onClose}>{sheet.error ? <p className="form-error">{sheet.error}</p> : <LoadingBlock lines={3} />}</Modal>;
  const { personne, inscriptions, demandes } = sheet.data;
  return <CertificatesModal person={personne} user={user} enrollment={inscriptions.find((item) => !left(item))} applications={demandes} onClose={onClose} onCollect={() => { onClose(); openCollect(personId); }} onPlace={() => navigateTo(pathForPerson(personId))} />;
}
