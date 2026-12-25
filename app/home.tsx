"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Clock } from "lucide-react";
import { DashboardHome } from "@/components/dashboard-home";
import { OfflinePage } from "@/components/offline-page";
import { CertificatesPage } from "@/components/certificates-page";
import { DashboardLayout } from "@/components/dashboard-layout";
import { MyAccountPage } from "@/components/my-account-page";
import { SettingsPage } from "@/components/settings-page";
import { LoginScreen } from "@/components/login-screen";
import { watchAppVersion } from "@/lib/app-version";
import { BootScreen } from "@/components/entry-screen";
import { InstallAppModal } from "@/components/install-app";
import { ApplicationsPage, InterestedPage, LeaversPage, PeopleListPage } from "@/components/candidates-pages";
import { CollectHost } from "@/components/collect-modal";
import { GuidedEntryPage } from "@/components/guided-entry";
import { JobApplicationsPage } from "@/components/job-applications-page";
import { PaymentsPage } from "@/components/payments-page";
import { StudentSheetPage } from "@/components/student-sheet";
import { StudentsPage } from "@/components/students-page";
import { TrashPage } from "@/components/trash-page";
import { SuggestionsPage } from "@/components/suggestions-page";
import { AuditPage } from "@/components/audit-page";
import { PrintsPage } from "@/components/prints-page";
import { AcademicStructurePage } from "@/components/academic-structure-page";
import { TodoPage } from "@/components/todo-page";
import { AcademicClassesPage } from "@/components/academic-classes-page";
import { AcademicTeachingPage } from "@/components/academic-teaching-page";
import { AcademicGradesPage } from "@/components/grades-pages";
import { ResultsPage } from "@/components/results-page";
import { StudyStatsPage } from "@/components/study-stats-page";
import { HrPage } from "@/components/hr-page";
import { StaffSheetPage } from "@/components/staff-sheet";
import { PayrollPage } from "@/components/payroll-page";
import { AccountingPage } from "@/components/accounting-page";
import { BackupsPage } from "@/components/backups-page";
import { flushPrintLog } from "@/lib/print-log";
import { usePageTimeTracker } from "@/lib/page-tracker";
import { useClickTracker } from "@/lib/click-tracker";
import { AboutSgiPage } from "@/components/about-sgi-page";
import { BudgetPage } from "@/components/budget-page";
import { ExpenseApprovalPage, ExpenseExecutionPage, ExpensesPage } from "@/components/expenses-pages";
import { FinanceSettingsPage } from "@/components/finance-settings-page";
import { RequirementsPage } from "@/components/requirements-page";
import { DayPage, ReportsPage } from "@/components/reports-page";
import { apiFetch, notifySessionChanged } from "@/lib/api";
import { applyColorMode, applyColorPreset, applyTextSize, applyUiStyle, readColorMode, readColorPreset, readTextSize, readUiStyle } from "@/lib/theme";
import { OfflineAccount, sentAddress } from "@/lib/offline";
import { forgetDataKey } from "@/lib/local-crypto";
import { canAccessView, canOpenSheet } from "@/lib/access";
import { navigateTo, parsePath, pathForView, replaceAddress } from "@/lib/routes";
import { UserManualPage } from "@/components/user-manual-page";
import { CardCheckPage } from "@/components/card-check-page";
import { PaymentHandoverPage } from "@/components/payment-handover-page";
import { TuitionPage } from "@/components/tuition-page";
import { AnnouncementsPage } from "@/components/announcements-page";
import { CardsPage } from "@/components/cards-page";
import { StaffEvaluationPage } from "@/components/staff-evaluation-page";
import { MyEvaluationPage } from "@/components/my-evaluation-page";
import { AssistantPage } from "@/components/assistant-page";
import { MoneyJournalPage } from "@/components/money-journal-page";
import { TrainingsPage } from "@/components/trainings-page";
import { WebsitePage } from "@/components/website-page";
import { useWork } from "@/lib/work";
import { forgetLoaded } from "@/components/ui-kit";
import { FeedbackHost } from "@/components/feedback";
import { PrintProgressHost } from "@/components/print-progress";
import { User, ViewName } from "@/lib/types";

const RIGHTS_REFRESH_MS = 60 * 1000;

const subscribeToSession = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  window.addEventListener("ipaim-session", onChange);
  window.addEventListener("ipaim-session-expired", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener("ipaim-session", onChange);
    window.removeEventListener("ipaim-session-expired", onChange);
  };
};

const useStoredValue = (key: string) =>
  useSyncExternalStore(
    subscribeToSession,
    () => window.sessionStorage.getItem(key),
    () => null,
  );

// Faux côté serveur et au tout premier rendu, vrai dès que le navigateur a la main :
// la session (sessionStorage) n'est lisible qu'à ce moment-là.
const noSubscription = () => () => undefined;
const useHydrated = () => useSyncExternalStore(noSubscription, () => true, () => false);

export default function Home() {
  const hydrated = useHydrated();
  const storedToken = useStoredValue("ipaim-token");
  const storedUser = useStoredValue("ipaim-user");
  const storedOfflineSession = useStoredValue("ipaim-offline-session");
  const [temporaryToken, setTemporaryToken] = useState<string | null>(null);
  const [temporaryUser, setTemporaryUser] = useState<User | null>(null);
  const pathname = usePathname();
  const route = parsePath(pathname);
  const view = route.view;
  const setView = (next: ViewName) => navigateTo(pathForView(next));
  const [refreshKey, setRefreshKey] = useState(0);
  const [workKey, setWorkKey] = useState(0);
  const [sheetView, setSheetView] = useState<ViewName>("Étudiants");
  const [offlineAccessWarning, setOfflineAccessWarning] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const token = temporaryToken ?? storedToken;
  const user =
    temporaryUser ?? (storedUser ? (JSON.parse(storedUser) as User) : null) ??
    (storedOfflineSession ? (JSON.parse(storedOfflineSession) as OfflineAccount).user : null);
  const offlineAccount = storedOfflineSession
    ? JSON.parse(storedOfflineSession) as OfflineAccount
    : null;
  const adminOnlyView = view === "Audit" || view === "Suggestions" || view === "Corbeille" || view === "Impressions" || view === "Sauvegardes";
  // Une fiche s'ouvre par la personne, par son inscription ou par sa demande : c'est la même.
  const sheetId = route.personId ?? route.studentId ?? route.dossier?.id ?? null;
  const allowed = sheetId ? canOpenSheet(user) : canAccessView(user, view);
  const activeView = !allowed || (adminOnlyView && user?.role !== "admin") ? "Vue d'ensemble" : view;
  // Le travail en attente est recompté à chaque changement d'écran : les pastilles du menu suivent.
  const work = useWork(user, `${refreshKey}|${workKey}`, activeView);
  usePageTimeTracker(pathname ?? "/", activeView, token);
  // Impressions faites hors ligne ou session expirée : on les déclare dès la connexion.
  useEffect(() => {
    if (!token) return;
    const declare = () => void flushPrintLog();
    declare();
    // Retour du réseau ou du serveur en cours de session : même déclaration.
    window.addEventListener("online", declare);
    window.addEventListener("ipaim-server-online", declare);
    return () => {
      window.removeEventListener("online", declare);
      window.removeEventListener("ipaim-server-online", declare);
    };
  }, [token]);
  useClickTracker(pathname ?? "/", activeView, token);

  useEffect(() => {
    const syncColorPreset = () => applyColorPreset(readColorPreset(), false);
    const syncColorMode = () => applyColorMode(readColorMode(), false);
    const syncUiStyle = () => applyUiStyle(readUiStyle(), false);
    syncColorPreset();
    syncColorMode();
    syncUiStyle();
    applyTextSize(readTextSize(), false);
    window.addEventListener("storage", syncColorPreset);
    window.addEventListener("storage", syncColorMode);
    window.addEventListener("storage", syncUiStyle);
    return () => {
      window.removeEventListener("storage", syncColorPreset);
      window.removeEventListener("storage", syncColorMode);
      window.removeEventListener("storage", syncUiStyle);
    };
  }, []);

  useEffect(() => {
    // Un 401 signifie que le jeton n'est plus accepté. On l'explique dans une
    // fenêtre avant de renvoyer vers la connexion, plutôt que de faire
    // disparaître l'écran sans un mot.
    const announceExpiredSession = () => {
      if (window.sessionStorage.getItem("ipaim-token")) setSessionExpired(true);
    };
    window.addEventListener("ipaim-session-expired", announceExpiredSession);
    return () => window.removeEventListener("ipaim-session-expired", announceExpiredSession);
  }, []);

  // Ferme la session expirée (les enregistrements hors ligne en attente restent
  // sur l'appareil) ; l'adresse de la page est conservée pour y revenir.
  const reconnect = () => {
    forgetLoaded();
    window.sessionStorage.removeItem("ipaim-token");
    window.sessionStorage.removeItem("ipaim-user");
    setTemporaryToken(null);
    setTemporaryUser(null);
    setSessionExpired(false);
    notifySessionChanged();
  };

  useEffect(() => {
    // La fiche ouverte a pu être créée sans internet : elle continue sous son vrai numéro.
    const refreshAfterSync = () => {
      void sentAddress(window.location.pathname + window.location.search)
        .then((address) => { if (address) replaceAddress(address); }, () => undefined)
        .finally(() => setRefreshKey((value) => value + 1));
    };
    window.addEventListener("ipaim-sync-complete", refreshAfterSync);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").then(async () => {
        // Les fichiers chargés avant l'installation n'ont pas été vus par le service
        // worker : on les lui confie pour que l'application s'ouvre sans réseau dès la première visite.
        const registration = await navigator.serviceWorker.ready;
        const urls = performance.getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((url) => url.startsWith(`${window.location.origin}/_next/static/`));
        registration.active?.postMessage({ type: "cache-urls", urls: [...new Set(urls)] });
        // Version de cette page : le service worker retire les pages gardées d'une version précédente.
        registration.active?.postMessage({ type: "build", id: process.env.NEXT_PUBLIC_BUILD_ID ?? "", path: window.location.pathname + window.location.search });
      }).catch(() => undefined);
    // Une page restée sur une ancienne version se met à jour dès qu'il y a du réseau.
    const stopVersionWatch = watchAppVersion();
    return () => {
      window.removeEventListener("ipaim-sync-complete", refreshAfterSync);
      stopVersionWatch();
    };
  }, []);

  // Un administrateur peut changer les droits à tout moment : le menu et les
  // écrans les suivent sans nouvelle connexion.
  useEffect(() => {
    if (!token) return;
    const reload = () => {
      void apiFetch<User>("/auth/me", { skipCache: true })
        .then((fresh) => {
          const serialized = JSON.stringify(fresh);
          if (!window.sessionStorage.getItem("ipaim-token") || window.sessionStorage.getItem("ipaim-user") === serialized) return;
          window.sessionStorage.setItem("ipaim-user", serialized);
          setTemporaryUser((current) => (current ? fresh : current));
          notifySessionChanged();
        })
        .catch(() => undefined);
    };
    const onVisible = () => { if (document.visibilityState === "visible") reload(); };
    reload();
    const intervalId = window.setInterval(reload, RIGHTS_REFRESH_MS);
    window.addEventListener("focus", reload);
    window.addEventListener("ipaim-server-online", reload);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", reload);
      window.removeEventListener("ipaim-server-online", reload);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, refreshKey]);

  const logout = () => {
    forgetLoaded();
    window.sessionStorage.removeItem("ipaim-token");
    window.sessionStorage.removeItem("ipaim-user");
    window.sessionStorage.removeItem("ipaim-offline-session");
    forgetDataKey();
    setTemporaryToken(null);
    setTemporaryUser(null);
    notifySessionChanged();
    // Le suivant commence à l'accueil, pas sur l'écran de celui qui s'en va.
    replaceAddress("/");
  };
  const refresh = () => setRefreshKey((value) => value + 1);
  // Après une action, l'écran recharge lui-même ses données : il ne reste qu'à recompter le travail en attente.
  const refreshWork = () => setWorkKey((value) => value + 1);
  // Tant que la session n'est pas lue, un écran neutre : sinon un rechargement
  // montrerait un instant la page de connexion avant de revenir à l'écran courant.
  if (!hydrated) return <BootScreen />;
  if (!token && !offlineAccount)
    return (
      <LoginScreen
        onLoggedIn={(newToken, newUser, offlineReady) => {
          forgetLoaded();
          setTemporaryToken(newToken);
          setTemporaryUser(newUser);
          setOfflineAccessWarning(offlineReady === false);
        }}
      />
    );

  // Une fiche porte elle-même son titre ; une liste a son nom, ses boutons et ses onglets en haut.
  const detail = Boolean(sheetId || route.newStudent || route.newApplication || route.classId || route.gradeCourseId || route.resultsClassId || route.employeeId || route.evaluatedId || route.auditUserId);
  const layoutView: ViewName = activeView === "Vue d'ensemble" ? activeView : sheetId ? sheetView : activeView === "Fiche dossier" ? "Demandes de bourse" : activeView;
  return (
    <DashboardLayout user={user} view={layoutView} path={pathname ?? "/"} detail={detail} work={work} onRefresh={refresh} onOpenSync={() => setView("Synchronisation")}>
      {offlineAccessWarning && (
        <div className="api-error">
          Sans internet, le logiciel ne pourra pas s’ouvrir sur cet appareil. Tant que vous avez internet, tout marche.
          <button onClick={() => setOfflineAccessWarning(false)}>Fermer</button>
        </div>
      )}
      {activeView === "Vue d'ensemble" ? (
        <DashboardHome user={user} work={work} />
      ) : sheetId ? (
        <StudentSheetPage key={sheetId} id={sheetId} user={user} refreshSignal={refreshKey} onChanged={refreshWork} onKind={setSheetView} />
      ) : route.newStudent || route.newApplication ? (
        <GuidedEntryPage key={route.newStudent ? "inscription" : "demande"} kind={route.newStudent ? "inscription" : "demande"} user={user} onChanged={refreshWork} />
      ) : activeView === "Étudiants" || activeView === "Inscriptions" ? (
        <StudentsPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Demandes de bourse" || activeView === "Fiche dossier" ? (
        <ApplicationsPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Prospects" ? (
        <InterestedPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Paiements" ? (
        <PaymentsPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Profil" ? (
        <MyAccountPage user={user} onLogout={logout} onUpdated={(updated) => { setTemporaryUser(updated); window.sessionStorage.setItem("ipaim-user", JSON.stringify(updated)); }} />
      ) : activeView === "Paramètres" ? (
        <SettingsPage user={user} section={route.settingsSection ?? null} refreshSignal={refreshKey} />
      ) : activeView === "À propos du SGI" ? (
        <AboutSgiPage />
      ) : activeView === "Résumé de la journée" ? (
        <DayPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Personnes" ? (
        <PeopleListPage refreshSignal={refreshKey} />
      ) : activeView === "Recrutement" ? (
        <JobApplicationsPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Référentiels" ? (
        <RequirementsPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Audit" ? (
        <AuditPage user={user} refreshSignal={refreshKey} personId={route.auditUserId} />
      ) : activeView === "Futurs étudiants" ? (
        <LeaversPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Tableau de bord académique" ? (
        <TodoPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Structure académique" ? (
        <AcademicStructurePage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Classes et étudiants" ? (
        <AcademicClassesPage user={user} refreshSignal={refreshKey} classId={route.classId ?? null} classSection={route.classSection ?? null} />
      ) : activeView === "Enseignement" ? (
        <AcademicTeachingPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Évaluations et notes" ? (
        <AcademicGradesPage user={user} refreshSignal={refreshKey} courseId={route.gradeCourseId ?? null} evaluationId={route.gradeEvaluationId ?? null} />
      ) : activeView === "Délibérations" ? (
        <ResultsPage user={user} refreshSignal={refreshKey} classId={route.resultsClassId ?? null} />
      ) : activeView === "Statistiques académiques" ? (
        <StudyStatsPage user={user} refreshSignal={refreshKey} />
      ) : route.employeeId && activeView === "Personnel" ? (
        <StaffSheetPage key={route.employeeId} id={route.employeeId} user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Personnel" ? (
        <HrPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Paie" ? (
        <PayrollPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Évaluation du personnel" ? (
        <StaffEvaluationPage user={user} refreshSignal={refreshKey} personId={route.evaluatedId ?? null} onChanged={refreshWork} />
      ) : activeView === "Assistant" ? (
        <AssistantPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Mon évaluation" ? (
        <MyEvaluationPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Journal des entrées et dépenses" ? (
        <MoneyJournalPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Comptabilité" ? (
        <AccountingPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Sauvegardes" ? (
        <BackupsPage refreshSignal={refreshKey} />
      ) : activeView === "Impressions" ? (
        <PrintsPage refreshSignal={refreshKey} />
      ) : activeView === "Corbeille" ? (
        <TrashPage refreshSignal={refreshKey} />
      ) : activeView === "Suggestions" ? (
        <SuggestionsPage refreshSignal={refreshKey} />
      ) : activeView === "Synchronisation" ? (
        <OfflinePage user={user}
          needsOnlineAuthentication={!token && Boolean(offlineAccount)}
          onReconnect={() => {
            forgetLoaded();
            window.sessionStorage.removeItem("ipaim-offline-session");
            window.sessionStorage.removeItem("ipaim-user");
            setTemporaryToken(null);
            setTemporaryUser(null);
            notifySessionChanged();
          }}
        />
      ) : activeView === "États de besoin" ? (
        <ExpensesPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Validation des dépenses" ? (
        <ExpenseApprovalPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Exécution des dépenses" ? (
        <ExpenseExecutionPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Budget" ? (
        <BudgetPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Fiches d'accès" ? (
        <CardsPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Annonces" ? (
        <AnnouncementsPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Site vitrine" ? (
        <WebsitePage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Formations des étudiants" ? (
        <TrainingsPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Frais de scolarité" ? (
        <TuitionPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Paramètres finances" ? (
        <FinanceSettingsPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Rapports" ? (
        <ReportsPage user={user} refreshSignal={refreshKey} onChanged={refreshWork} />
      ) : activeView === "Certificats" ? (
        <CertificatesPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Validation des encaissements" ? (
        <PaymentHandoverPage user={user} refreshSignal={refreshKey} />
      ) : activeView === "Contrôle des cartes" ? (
        <CardCheckPage user={user} />
      ) : activeView === "Manuel d'utilisation" ? (
        <UserManualPage user={user} />
      ) : (
        <DashboardHome user={user} work={work} />
      )}
      <CollectHost user={user} onSaved={refresh} />
      <InstallAppModal />
      <FeedbackHost />
      <PrintProgressHost />
      {sessionExpired && (
        <div className="modal-backdrop session-expired-backdrop">
          <section className="modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="session-expired-title" aria-describedby="session-expired-text">
            <div className="confirm-icon" aria-hidden="true"><Clock /></div>
            <h3 id="session-expired-title">Entrez de nouveau votre mot de passe</h3>
            <p id="session-expired-text">Par sécurité, la connexion se ferme après un certain temps. Vous retrouverez l&apos;écran où vous étiez. Ce qui n&apos;était pas encore enregistré est à refaire.</p>
            <div className="form-actions">
              <button autoFocus className="primary-button compact" onClick={reconnect}>Continuer</button>
            </div>
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}
