"use client";

import { LessonsSection, dayPath } from "@/components/lessons-page";
import { TeacherHours } from "@/components/teacher-hours";
import { TimetableSection } from "@/components/timetable-page";
import { LoadingBlock, useLoad, useSection } from "@/components/ui-kit";
import { hasAccess } from "@/lib/access";
import type { LessonDay } from "@/lib/lessons";
import { localDay } from "@/lib/periods";
import { User } from "@/lib/types";

/** L'emploi du temps, les cours donnés avec leur appel, et les heures des professeurs. */
export function AcademicTeachingPage({ user, refreshSignal }: { user: User | null; refreshSignal: number }) {
  const [section] = useSection(["emploi", "cahier", "emargement"] as const);
  // Un professeur sans autre fonction ne voit que ses propres cours : le serveur le dit.
  const school = hasAccess(user, "academics") || hasAccess(user, "deliberations") || hasAccess(user, "hr");
  const today = useLoad<LessonDay>(school ? null : dayPath(localDay()), refreshSignal);
  if (!school && !today.data && !today.error) return <div className="content-scroll"><LoadingBlock lines={7} /></div>;
  const shared = { user, own: Boolean(today.data?.seulementLesSiens), signal: refreshSignal };
  return (
    <div className="content-scroll">
      {section === "emploi" ? <TimetableSection {...shared} /> : section === "cahier" ? <LessonsSection {...shared} /> : <TeacherHours {...shared} />}
    </div>
  );
}
