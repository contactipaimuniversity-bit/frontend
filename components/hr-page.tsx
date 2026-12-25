"use client";

import { useEffect } from "react";
import { StaffAttendance } from "@/components/staff-attendance";
import { StaffList } from "@/components/staff-list";
import { TeacherHours } from "@/components/teacher-hours";
import { LoadingBlock, useSection } from "@/components/ui-kit";
import { pathForEmployee, queryParam, replaceAddress } from "@/lib/routes";
import { User } from "@/lib/types";

// Le personnel, un onglet à la fois : les employés, les présences du jour, et
// les heures des professeurs.
export function HrPage({ user, refreshSignal, onChanged }: { user: User | null; refreshSignal: number; onChanged: () => void }) {
  const [section] = useSection(["dossiers", "pointage", "scan", "emargement"] as const);
  // Un ancien lien vers quelqu'un (?employe=…) ouvre directement sa fiche.
  const asked = queryParam("employe");
  useEffect(() => { if (asked) replaceAddress(pathForEmployee(asked)); }, [asked]);
  if (asked) return <LoadingBlock lines={7} />;
  return (
    <div className="content-scroll">
      {section === "dossiers" && <StaffList user={user} signal={refreshSignal} onChanged={onChanged} />}
      {(section === "pointage" || section === "scan") && <StaffAttendance key={section} user={user} signal={refreshSignal} scanning={section === "scan"} />}
      {section === "emargement" && <TeacherHours user={user} own={false} signal={refreshSignal} />}
    </div>
  );
}
