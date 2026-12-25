"use client";

import { personName, send, useAction, useLoad } from "@/components/ui-kit";
import type { TeacherName } from "@/lib/lessons";

/** Les professeurs en poste, à proposer dans une liste. */
export function useTeachers(wanted = true) {
  const teachers = useLoad<{ data: TeacherName[] }>(wanted ? "/rh/employes?categorie=ENSEIGNANT&statut=ACTIF&limit=200" : null);
  return { list: teachers.data?.data ?? null, error: teachers.error, reload: teachers.reload };
}

/** Choisir le professeur d'une matière là où il manque : le choix s'enregistre tout seul. */
export function TeacherSelect({ courseId, label, teachers, onChosen }: { courseId: string; label: string; teachers: TeacherName[] | null; onChosen: (teacher: TeacherName) => void }) {
  const action = useAction();
  const assign = (id: string) => action.run(async () => {
    const teacher = teachers?.find((item) => item.id === id);
    if (!teacher) return;
    await send(`/academique/cours/${courseId}`, "PATCH", { enseignantId: id }, true);
    onChosen(teacher);
  });
  return (
    <>
      <select className="teacher-select" aria-label={label} value="" disabled={action.busy || !teachers} onChange={(event) => void assign(event.target.value)}>
        <option value="">Choisir le professeur</option>
        {(teachers ?? []).map((item) => <option key={item.id} value={item.id}>{personName(item)}</option>)}
      </select>
      {action.error && <span className="form-error" role="alert">{action.error}</span>}
    </>
  );
}
