"use client";

import Image from "next/image";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Camera, Check, ChevronLeft, Clock, Eye, EyeOff, LogOut, MapPin, RefreshCw, ScanLine, Send, X } from "lucide-react";
import { Avatar } from "@/components/etudiant/student-ui";
import { RollCall, RollStudent, TeacherCourse, TeacherDay, cardFingerprint, setTeacherToken, teacherFetch, teacherPhoto, useTeacherToken } from "@/lib/teacher-api";

// Seul le QR code d'une carte d'étudiant IPAIM est retenu par la caméra.
const studentCode = (raw: string) => raw.trim().toUpperCase().match(/IPAIM:C1:[A-Z2-7]{24}/)?.[0] ?? null;
const toMinutes = (time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};
const clock = (date = new Date()) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

export function TeacherApp() {
  const token = useTeacherToken();
  if (token === undefined) return <div className="stu-root" />;
  return <div className="stu-root">{token ? <TeacherShell /> : <TeacherLogin />}</div>;
}

// ---------- Connexion : le compte de l'enseignant dans le SGI ----------

function TeacherLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await teacherFetch<{ access_token: string }>("/auth/login", { method: "POST", body: { email: email.trim(), motDePasse: password }, auth: false });
      setTeacherToken(result.access_token);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Connexion impossible.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="stu-login">
      <div className="stu-login-top">
        <Image src="/etudiant/icon-192.png" alt="IPAIM University" width={56} height={56} priority unoptimized />
      </div>
      <div className="stu-login-body">
        <h1>Espace <em>enseignant</em></h1>
        <p className="stu-lead">Connectez-vous avec votre compte IPAIM pour faire l&apos;appel de vos cours.</p>
        <form className="stu-form" onSubmit={(event) => void submit(event)} style={{ marginTop: 22 }}>
          <div className="stu-box">
            <label className="stu-field">
              <span>Adresse e-mail</span>
              <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" spellCheck={false} required />
            </label>
            <label className="stu-field">
              <span>Mot de passe</span>
              <div className="stu-input-with-button">
                <input type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
                <button type="button" className="stu-icon-button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
                  {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                </button>
              </div>
            </label>
          </div>
          {error && <p className="stu-form-error" role="alert">{error}</p>}
          <div className="stu-form-actions">
            <button type="submit" className="stu-button stu-button-primary" disabled={busy}>{busy ? "Un instant…" : "Se connecter"}</button>
          </div>
        </form>
        <p className="stu-login-help">Pas de compte ? Demandez à la RH de vous en créer un et de le rattacher à votre fiche.</p>
      </div>
      <p className="stu-login-foot">IPAIM University · {new Date().getFullYear()}</p>
    </main>
  );
}

// ---------- Cours du jour ----------

function TeacherShell() {
  const [day, setDay] = useState<TeacherDay | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<TeacherCourse | null>(null);
  const load = useCallback(async () => {
    setError("");
    try {
      setDay(await teacherFetch<TeacherDay>("/enseignant/cours-du-jour"));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Chargement impossible.");
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- premier chargement depuis le serveur
    void load();
  }, [load]);

  if (open && day) return <RollCallScreen course={open} day={day} onBack={() => { setOpen(null); void load(); }} />;
  const now = toMinutes(clock());
  return (
    <div className="stu-main stu-main-card tch-shell">
      <div className="stu-screen">
        <header className="tch-head">
          <div>
            <p>Bonjour,</p>
            <h1>{day ? `${day.enseignant.prenom} ${day.enseignant.nom}` : "…"}</h1>
          </div>
          <button type="button" className="stu-icon-button" onClick={() => setTeacherToken(null)} aria-label="Se déconnecter"><LogOut aria-hidden="true" /></button>
        </header>
        <section className="tch-today">
          <CalendarDays aria-hidden="true" />
          <div>
            <strong>{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</strong>
            <span>{day ? `${day.cours.length} cours aujourd'hui · retard au-delà de ${day.toleranceRetard} min` : "Chargement…"}</span>
          </div>
          <button type="button" className="stu-icon-button" onClick={() => void load()} aria-label="Actualiser"><RefreshCw aria-hidden="true" /></button>
        </section>
        {error && <p className="stu-form-error" role="alert">{error}</p>}
        {day && !day.cours.length && (
          <div className="tch-empty">
            <CalendarDays aria-hidden="true" />
            <strong>Aucun cours aujourd&apos;hui</strong>
            <p>Vos cours apparaissent ici selon l&apos;emploi du temps.</p>
          </div>
        )}
        <div className="tch-courses">
          {day?.cours.map((course) => {
            const live = now >= toMinutes(course.heureDebut) && now < toMinutes(course.heureFin);
            return (
              <button key={course.creneauId} type="button" className={`tch-course${live ? " live" : ""}`} onClick={() => setOpen(course)}>
                <span className="tch-course-time"><b>{course.heureDebut}</b><small>{course.heureFin}</small></span>
                <span className="tch-course-body">
                  <strong>{course.matiere}</strong>
                  <small>{course.classe}{course.salle ? ` · ${course.salle}` : ""}</small>
                </span>
                <span className={`tch-chip ${course.appelFait ? "ok" : live ? "live" : ""}`}>{course.appelFait ? "Appel fait" : live ? "En cours" : "Appel"}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ---------- Appel ----------

type Mark = { etat: "P" | "R"; minutes?: number; heure: string; scan: boolean };
type Draft = { marks: Record<string, Mark>; contenu: string };
type Flash = { tone: "ok" | "warn" | "bad"; text: string; at: number };

function RollCallScreen({ course, day, onBack }: { course: TeacherCourse; day: TeacherDay; onBack: () => void }) {
  const storageKey = `ipaim-appel:${day.date.slice(0, 10)}:${course.creneauId}`;
  const [roll, setRoll] = useState<RollCall | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      return (JSON.parse(window.localStorage.getItem(storageKey) ?? "null") as Draft | null) ?? { marks: {}, contenu: "" };
    } catch {
      return { marks: {}, contenu: "" };
    }
  });
  const [scanning, setScanning] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [photos, setPhotos] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    teacherFetch<RollCall>(`/enseignant/cours/${course.creneauId}/liste`)
      .then((data) => { if (active) setRoll(data); })
      .catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : "Liste indisponible."); });
    return () => { active = false; };
  }, [course.creneauId]);

  // Photos chargées une à une, pour comparer le visage au porteur de la carte.
  useEffect(() => {
    if (!roll) return;
    let active = true;
    const urls: string[] = [];
    void (async () => {
      for (const student of roll.etudiants.filter((item) => item.photo)) {
        const url = await teacherPhoto(student.personneId);
        if (!active) { if (url) URL.revokeObjectURL(url); return; }
        if (url) { urls.push(url); setPhotos((current) => ({ ...current, [student.personneId]: url })); }
      }
    })();
    return () => { active = false; urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [roll]);

  // Le message du dernier scan s'efface après quelques secondes.
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 2500);
    return () => window.clearTimeout(timer);
  }, [flash]);

  // Le brouillon de l'appel survit à une fermeture de l'application.
  useEffect(() => {
    try { window.localStorage.setItem(storageKey, JSON.stringify(draft)); } catch { /* stockage plein */ }
  }, [draft, storageKey]);

  const sent = roll?.envoye ?? null;
  const late = useCallback((time: string) => {
    const delay = toMinutes(time) - toMinutes(course.heureDebut);
    return delay > day.toleranceRetard ? Math.min(240, delay) : 0;
  }, [course.heureDebut, day.toleranceRetard]);

  const byFingerprint = useMemo(() => {
    const map = new Map<string, RollStudent>();
    roll?.etudiants.forEach((student) => student.cartes.forEach((fingerprint) => map.set(fingerprint, student)));
    return map;
  }, [roll]);

  const onCode = useCallback(async (code: string) => {
    const student = byFingerprint.get(await cardFingerprint(code));
    if (!student) {
      setFlash({ tone: "bad", text: "Carte inconnue, désactivée ou d'une autre classe", at: Date.now() });
      navigator.vibrate?.([60, 60, 60]);
      return;
    }
    const heure = clock();
    const minutes = late(heure);
    setDraft((current) => {
      if (current.marks[student.inscriptionId]) return current;
      return { ...current, marks: { ...current.marks, [student.inscriptionId]: minutes ? { etat: "R", minutes, heure, scan: true } : { etat: "P", heure, scan: true } } };
    });
    setFlash({ tone: minutes ? "warn" : "ok", text: `${student.nom.toUpperCase()} ${student.prenom}${minutes ? ` · retard ${minutes} min` : ""}`, at: Date.now() });
    navigator.vibrate?.(80);
  }, [byFingerprint, late]);

  // Toucher une ligne : absent → présent → en retard → absent.
  const cycle = (student: RollStudent) => {
    if (sent) return;
    setDraft((current) => {
      const mark = current.marks[student.inscriptionId];
      const marks = { ...current.marks };
      const heure = clock();
      if (!mark) marks[student.inscriptionId] = { etat: "P", heure, scan: false };
      else if (mark.etat === "P") marks[student.inscriptionId] = { etat: "R", minutes: mark.minutes || Math.max(1, late(heure) || day.toleranceRetard + 1), heure: mark.heure, scan: mark.scan };
      else delete marks[student.inscriptionId];
      return { ...current, marks };
    });
  };
  const setMinutes = (inscriptionId: string, value: number) =>
    setDraft((current) => ({ ...current, marks: { ...current.marks, [inscriptionId]: { ...current.marks[inscriptionId], minutes: Math.min(240, Math.max(1, value || 1)) } } }));

  const students = roll?.etudiants ?? [];
  const etatOf = (student: RollStudent): Mark | null => {
    if (sent) {
      const retard = sent.retards.find((item) => item.inscriptionId === student.inscriptionId);
      if (retard) return { etat: "R", minutes: retard.minutes, heure: "", scan: false };
      return sent.absents.includes(student.inscriptionId) ? null : { etat: "P", heure: "", scan: false };
    }
    return draft.marks[student.inscriptionId] ?? null;
  };
  const presents = students.filter((student) => etatOf(student)?.etat === "P").length;
  const retards = students.filter((student) => etatOf(student)?.etat === "R").length;
  const absents = students.length - presents - retards;
  const started = toMinutes(clock()) >= toMinutes(course.heureDebut);
  const contenuOk = draft.contenu.trim().length >= 5;

  const send = async () => {
    setSending(true);
    setError("");
    try {
      const marks = Object.entries(draft.marks).filter(([id]) => students.some((student) => student.inscriptionId === id));
      await teacherFetch("/enseignant/appel", {
        method: "POST",
        body: {
          creneauId: course.creneauId,
          contenu: draft.contenu.trim(),
          presents: marks.filter(([, mark]) => mark.etat === "P").map(([id]) => id),
          retards: marks.filter(([, mark]) => mark.etat === "R").map(([id, mark]) => ({ inscriptionId: id, minutes: mark.minutes ?? 1 })),
        },
      });
      try { window.localStorage.removeItem(storageKey); } catch { /* rien */ }
      setConfirming(false);
      setRoll(await teacherFetch<RollCall>(`/enseignant/cours/${course.creneauId}/liste`));
    } catch (failure) {
      setConfirming(false);
      setError(failure instanceof Error ? failure.message : "Envoi impossible.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="stu-main stu-main-card tch-shell">
      <div className="stu-screen">
        <header className="tch-roll-head">
          <button type="button" className="stu-icon-button" onClick={onBack} aria-label="Retour aux cours"><ChevronLeft aria-hidden="true" /></button>
          <div>
            <h1>{course.matiere}</h1>
            <p><Clock aria-hidden="true" /> {course.heureDebut}–{course.heureFin}<span>·</span>{course.classe}{course.salle && <><span>·</span><MapPin aria-hidden="true" /> {course.salle}</>}</p>
          </div>
        </header>

        <section className="tch-counts" aria-label="Bilan de l'appel">
          <div className="ok"><b>{presents}</b><span>Présents</span></div>
          <div className="warn"><b>{retards}</b><span>En retard</span></div>
          <div className="bad"><b>{absents}</b><span>{sent ? "Absents" : "Non pointés"}</span></div>
        </section>

        {sent ? (
          <p className="tch-sent"><Check aria-hidden="true" /> Appel envoyé. Pour le corriger, adressez-vous à la scolarité.</p>
        ) : (
          <button type="button" className="stu-button stu-button-primary tch-scan-button" disabled={!roll} onClick={() => setScanning(true)}>
            <ScanLine aria-hidden="true" /> Scanner les cartes
          </button>
        )}
        {error && <p className="stu-form-error" role="alert">{error}</p>}

        <section className="tch-list" aria-label="Liste de la classe">
          {!roll && !error && <p className="tch-loading">Chargement de la liste…</p>}
          {roll && !students.length && <p className="tch-loading">Aucun étudiant dans cette classe.</p>}
          {students.map((student) => {
            const mark = etatOf(student);
            return (
              <div key={student.inscriptionId} className={`tch-student ${mark?.etat === "P" ? "ok" : mark?.etat === "R" ? "warn" : ""}`}>
                <button type="button" className="tch-student-main" onClick={() => cycle(student)} disabled={Boolean(sent)} aria-label={`${student.prenom} ${student.nom} : ${mark?.etat === "P" ? "présent" : mark?.etat === "R" ? "en retard" : "absent"}. Toucher pour changer.`}>
                  <Avatar photo={photos[student.personneId] ?? null} name={`${student.prenom} ${student.nom}`} size={44} />
                  <span>
                    <strong>{student.nom.toUpperCase()} {student.prenom}</strong>
                    <small>{student.matricule ?? "—"}{student.classe && course.classe.includes("·") ? ` · ${student.classe}` : ""}{mark?.heure ? ` · ${mark.scan ? "scanné" : "pointé"} à ${mark.heure}` : ""}{!student.cartes.length ? " · sans carte" : ""}</small>
                  </span>
                </button>
                {mark?.etat === "R" && !sent ? (
                  <label className="tch-minutes">
                    <input type="number" inputMode="numeric" min={1} max={240} value={mark.minutes ?? 1} onChange={(event) => setMinutes(student.inscriptionId, Number(event.target.value))} aria-label="Minutes de retard" />
                    <span>min</span>
                  </label>
                ) : (
                  <span className={`tch-chip ${mark?.etat === "P" ? "ok" : mark?.etat === "R" ? "warn" : ""}`}>{mark?.etat === "P" ? "Présent" : mark?.etat === "R" ? `${mark.minutes} min` : "Absent"}</span>
                )}
              </div>
            );
          })}
        </section>

        {roll && !sent && (
          <section className="tch-send">
            <label className="stu-field">
              <span>Cahier de textes : ce qui a été fait</span>
              <textarea rows={3} value={draft.contenu} onChange={(event) => setDraft((current) => ({ ...current, contenu: event.target.value }))} maxLength={2000} placeholder="Chapitre 3 : les suites numériques. Exercices 1 à 4." />
            </label>
            {!started && <p className="tch-hint">Le cours commence à {course.heureDebut} : l&apos;appel s&apos;envoie une fois le cours commencé.</p>}
            <button type="button" className="stu-button stu-button-primary" disabled={!contenuOk || !started || sending} onClick={() => setConfirming(true)}>
              <Send aria-hidden="true" /> Envoyer l&apos;appel
            </button>
          </section>
        )}
        {sent && <p className="tch-hint">Cahier de textes : {sent.contenu}</p>}
      </div>

      {confirming && (
        <div className="tch-sheet" role="dialog" aria-modal="true" aria-label="Envoyer l'appel">
          <div>
            <h2>Envoyer l&apos;appel ?</h2>
            <p>{presents} présent(s), {retards} en retard et <strong>{absents} absent(s)</strong>. Les étudiants non pointés sont enregistrés absents.</p>
            <div className="tch-sheet-actions">
              <button type="button" className="stu-button tch-secondary" onClick={() => setConfirming(false)} disabled={sending}>Revenir</button>
              <button type="button" className="stu-button stu-button-primary" onClick={() => void send()} disabled={sending}>{sending ? "Envoi…" : "Envoyer"}</button>
            </div>
          </div>
        </div>
      )}

      {scanning && <ContinuousScanner onCode={(code) => void onCode(code)} onClose={() => setScanning(false)} flash={flash} count={presents + retards} total={students.length} />}
    </div>
  );
}

// ---------- Caméra : scan à la chaîne ----------

function ContinuousScanner({ onCode, onClose, flash, count, total }: { onCode: (code: string) => void; onClose: () => void; flash: Flash | null; count: number; total: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const found = useRef(onCode);
  useEffect(() => { found.current = onCode; });
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let frame = 0;
    // Une même carte présentée plusieurs secondes n'est lue qu'une fois.
    const seen = new Map<string, number>();
    const canvas = document.createElement("canvas");
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("indisponible");
        const jsQR = (await import("jsqr")).default;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (!active || !video.current) { stream.getTracks().forEach((track) => track.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const context = canvas.getContext("2d", { willReadFrequently: true });
        const read = () => {
          const source = video.current;
          if (!active || !source || !context) return;
          if (source.videoWidth) {
            // Image réduite : la lecture reste fluide sur un téléphone modeste.
            const scale = Math.min(1, 640 / source.videoWidth);
            canvas.width = Math.round(source.videoWidth * scale);
            canvas.height = Math.round(source.videoHeight * scale);
            context.drawImage(source, 0, 0, canvas.width, canvas.height);
            const result = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
            const code = result ? studentCode(result.data) : null;
            const now = Date.now();
            if (code && now - (seen.get(code) ?? 0) > 4000) {
              seen.set(code, now);
              found.current(code);
            }
          }
          frame = requestAnimationFrame(read);
        };
        read();
      } catch (failure) {
        if (!active) return;
        const name = failure instanceof DOMException ? failure.name : "";
        setError(name === "NotAllowedError" ? "L'accès à la caméra a été refusé : autorisez-le dans le navigateur." : name === "NotFoundError" ? "Aucune caméra sur cet appareil." : "La caméra n'est pas disponible (connexion sécurisée https requise).");
      }
    })();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);
  const recent = flash;
  return (
    <div className="tch-camera" role="dialog" aria-modal="true" aria-label="Scanner les cartes d'étudiant">
      <video ref={video} muted playsInline aria-hidden="true" />
      <div className="tch-camera-frame" aria-hidden="true" />
      <header>
        <span><Camera aria-hidden="true" /> {count} / {total} pointés</span>
        <button type="button" onClick={onClose} aria-label="Fermer la caméra"><X aria-hidden="true" /></button>
      </header>
      <footer>
        {error ? <p className="tch-flash bad">{error}</p> : recent ? <p key={recent.at} className={`tch-flash ${recent.tone}`}>{recent.tone === "bad" ? <X aria-hidden="true" /> : <Check aria-hidden="true" />} {recent.text}</p> : <p className="tch-flash">Présentez les cartes une à une devant la caméra.</p>}
        <button type="button" className="stu-button stu-button-primary" onClick={onClose}>Terminer</button>
      </footer>
    </div>
  );
}
