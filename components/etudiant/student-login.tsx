"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { useInstallHelp } from "@/components/etudiant/student-setup";
import { PasswordField } from "@/components/etudiant/student-ui";
import { setStudentToken, studentPost } from "@/lib/student-api";

type Mode = "connexion" | "activation";

// Ce que porte le lien de la fiche papier : le matricule dans l'adresse, le code
// après le « # » (il ne part donc pas sur le réseau).
function fromSlip() {
  if (typeof window === "undefined") return { first: false, matricule: "", code: "" };
  const query = new URLSearchParams(window.location.search);
  const code = new URLSearchParams(window.location.hash.slice(1)).get("code") ?? "";
  return { first: query.get("activation") === "1", matricule: (query.get("matricule") ?? "").slice(0, 40), code: code.slice(0, 20) };
}

/** Entrer avec son mot de passe, ou avec le code donné par l'école (première fois, mot de passe oublié). */
export function StudentLogin() {
  const [slip] = useState(fromSlip);
  const [mode, setMode] = useState<Mode>(slip.first ? "activation" : "connexion");
  const [matricule, setMatricule] = useState(slip.matricule);
  const [code, setCode] = useState(slip.code);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const install = useInstallHelp();
  const first = mode === "activation";

  const switchMode = (next: Mode) => {
    setMode(next);
    setError("");
    setPassword("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (first && password.length < 8) return setError("Ce mot de passe est trop court : 8 lettres ou chiffres au moins.");
    setError("");
    setBusy(true);
    try {
      const result = await studentPost<{ access_token: string }>(`/etudiant/auth/${mode}`, first ? { matricule, code, motDePasse: password } : { matricule, motDePasse: password }, false);
      if (window.location.search || window.location.hash) window.history.replaceState(null, "", "/etudiant");
      setStudentToken(result.access_token);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Ça n'a pas marché. Réessaie dans un instant.");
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
        <h1>Espace <em>étudiant</em></h1>
        <div className="stu-segmented">
          <button type="button" aria-pressed={!first} className={first ? "" : "on"} onClick={() => switchMode("connexion")}>Mot de passe</button>
          <button type="button" aria-pressed={first} className={first ? "on" : ""} onClick={() => switchMode("activation")}>J&apos;ai un code</button>
        </div>

        <form key={mode} className="stu-form" onSubmit={(event) => void submit(event)}>
          <div className="stu-box">
            <label className="stu-field">
              <span>Ton matricule</span>
              <input value={matricule} onChange={(event) => setMatricule(event.target.value.toUpperCase())} autoComplete="username" autoCapitalize="characters" spellCheck={false} placeholder="Exemple : 26INF0012" required />
            </label>
            {first && (
              <label className="stu-field">
                <span>Le code donné par l&apos;école</span>
                <input value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="Exemple : AB2C-D3EF" required />
              </label>
            )}
            {first ? (
              <PasswordField label="Choisis ton mot de passe" value={password} onChange={setPassword} clear hint="8 lettres ou chiffres au moins. Retiens-le bien." autoComplete="new-password" />
            ) : (
              <PasswordField label="Ton mot de passe" value={password} onChange={setPassword} autoComplete="current-password" />
            )}
          </div>
          {error && <p className="stu-form-error" role="alert">{error}</p>}
          <div className="stu-form-actions">
            <button type="submit" className="stu-button stu-button-primary" disabled={busy}>{busy ? "Un instant…" : "Entrer"}</button>
          </div>
        </form>

        <p className="stu-login-help">
          {first ? "Pas de code ? Demande-le à l'administration de l'école." : <>Première fois, ou mot de passe oublié ? Demande un code à l&apos;administration, puis touche « J&apos;ai un code ».</>}
        </p>
      </div>

      {install.available && <button type="button" className="stu-link stu-login-install" onClick={install.start}>Installer l&apos;application sur ce téléphone</button>}
      {install.sheet}
      <p className="stu-login-foot">IPAIM University, par PEJOSOFT CORPORATION</p>
    </main>
  );
}
