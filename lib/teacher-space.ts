"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { TeacherCourse, TeacherDay } from "@/lib/teacher-api";

// Les écrans de l'espace du professeur. Chacun a son adresse : la flèche en haut
// et le bouton « retour » du téléphone ramènent donc au même endroit.

const PLACE_EVENT = "ipaim-enseignant-ecran";
/** L'adresse que le professeur ouvre sur son téléphone. */
export const TEACHER_SPACE = "/enseignant";
type State = { depth?: number } | null;
const depth = () => (window.history.state as State)?.depth ?? 0;

/** L'écran demandé : un cours, son jour s'il est passé, et l'étape de l'appel. */
export function usePlace() {
  const search = useSyncExternalStore(
    (notify) => {
      window.addEventListener("popstate", notify);
      window.addEventListener(PLACE_EVENT, notify);
      return () => {
        window.removeEventListener("popstate", notify);
        window.removeEventListener(PLACE_EVENT, notify);
      };
    },
    () => window.location.search,
    () => "",
  );
  const query = new URLSearchParams(search);
  return { course: query.get("cours"), date: query.get("jour"), step: query.get("etape") };
}

export function goTo(search: string) {
  window.history.pushState({ depth: depth() + 1 }, "", `${TEACHER_SPACE}${search}`);
  window.dispatchEvent(new Event(PLACE_EVENT));
}

/** L'appel d'un cours, ouvert depuis l'espace de gestion : la flèche y ramène. */
export const scanAddress = (slotId: string) => `${TEACHER_SPACE}?cours=${slotId}&depuis=gestion`;

/** Revient d'un ou plusieurs écrans ; ouvert directement, à « parent ». */
export function goBack(parent: string, screens = 1) {
  if (depth() >= screens) window.history.go(-screens);
  else if (new URLSearchParams(window.location.search).has("depuis")) window.history.back();
  else {
    window.history.replaceState(null, "", `${TEACHER_SPACE}${parent}`);
    window.dispatchEvent(new Event(PLACE_EVENT));
  }
}

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const phoneMinutes = (now = new Date()) => now.getHours() * 60 + now.getMinutes();

/** L'heure de l'école en minutes, même si le téléphone est mal réglé. Avance toute seule. */
export function useSchoolTime(day: TeacherDay | null) {
  const [time, setTime] = useState(phoneMinutes);
  useEffect(() => {
    const timer = window.setInterval(() => setTime(phoneMinutes()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  return time + (day?.shift ?? 0);
}

/** « GL L1 et GC L1 ». */
export const classesOf = (course: TeacherCourse) => new Intl.ListFormat("fr").format(course.classe.split(" · "));
export const some = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;
