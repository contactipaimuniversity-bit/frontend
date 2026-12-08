"use client";

import {
  Summary,
  ScholarshipType,
  User,
  formatDate,
  fullName,
  statusLabels,
} from "@/lib/types";
import { WorklistPanel } from "@/components/worklist";
import { navigateTo, pathForView } from "@/lib/routes";
import { MyWorkPanel } from "@/components/my-work";
import { AccessArea, DASHBOARD_WORKLIST_AREAS, canAccessView, hasAccess } from "@/lib/access";
import { Work } from "@/lib/work";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Award, ChartColumn, FileWarning, GraduationCap, HandCoins, Hourglass, type LucideIcon, Plus, UserPlus, Users, Wallet } from "lucide-react";

const KPI_ICONS: Partial<Record<AccessArea, LucideIcon>> = {
  "dashboard-prospects": UserPlus,
  "dashboard-applications": Award,
  "dashboard-applications-open": Hourglass,
  "dashboard-people": Users,
  "dashboard-enrollments": GraduationCap,
  "dashboard-collected": Wallet,
  "dashboard-receivables": HandCoins,
};

// Tâches des admissions détaillées, avec les noms, par la liste de travail.
const ADMISSIONS_WORK: Array<[string, AccessArea]> = [
  ["prospects-a-relancer", "dashboard-followups"],
  ["entretiens", "dashboard-interviews"],
  ["dossiers-incomplets", "dashboard-incomplete"],
];

export function DashboardHome({
  summary,
  user,
  loading,
  onOpen,
  onOpenDaily,
  scholarshipTypes,
  onOpenScholarship,
  refreshSignal,
  work,
}: {
  summary: Summary | null;
  user: User | null;
  loading: boolean;
  onOpen: (view: "Demandes de bourse" | "Inscriptions" | "Paiements") => void;
  onOpenDaily: () => void;
  scholarshipTypes: ScholarshipType[];
  onOpenScholarship: (typeBourseId: string) => void;
  refreshSignal: number;
  work: Work | null;
}) {
  const sees = (area: AccessArea) => hasAccess(user, area);
  const canOpenEnrollments = canAccessView(user, "Inscriptions");
  const cards = ([
    {
      area: "dashboard-prospects",
      label: "Prospects actifs",
      value: summary?.prospectsActifs ?? "--",
      detail: "À relancer ou déjà relancés",
      tone: "sand",
    },
    {
      area: "dashboard-applications",
      label: "Demandes de bourse",
      value: summary?.demandesTotal ?? "--",
      detail: "Total des dossiers déposés",
      tone: "blue",
    },
    {
      area: "dashboard-applications-open",
      label: "Demandes en cours",
      value: summary?.demandesEnCours ?? "--",
      detail: "À traiter ou en délibération",
      tone: "orange",
    },
    {
      area: "dashboard-people",
      label: "Effectif total",
      value: summary?.effectifsTotal ?? "--",
      detail: "Personnes ayant une demande ou une inscription",
      tone: "violet",
    },
    {
      area: "dashboard-enrollments",
      label: "Inscriptions",
      value: summary?.inscriptionsTotal ?? "--",
      detail: "Dossiers enregistrés",
      tone: "mint",
    },
    {
      area: "dashboard-collected",
      label: "Total encaissé",
      value: summary
        ? `${Number(summary.totalEncaisse).toLocaleString("fr-FR")} F`
        : "--",
      detail: "Tous paiements confondus",
      tone: "violet",
    },
    {
      area: "dashboard-receivables",
      label: "Reste à recouvrer",
      value: summary ? `${Number(summary.totalResteARecouvrer).toLocaleString("fr-FR")} F` : "--",
      detail: "Bourses, inscriptions et scolarité",
      tone: "orange",
    },
  ] satisfies Array<{ area: AccessArea; label: string; value: string | number; detail: string; tone: string }>).filter((card) => sees(card.area));
  const scholarshipCounts = summary?.inscriptionsParType ?? [];
  const recentApplications = summary?.dernieresDemandes ?? [];
  const recentEnrollments = summary?.dernieresInscriptions ?? [];
  // Rien d'attribué : on le dit plutôt que d'afficher une page vide.
  const nothingAssigned = !sees("dashboard-my-work") && !sees("dashboard-trend") && !cards.length && !sees("dashboard-scholarship-types") && !sees("dashboard-recent-applications") && !sees("dashboard-recent-enrollments") && !sees("dashboard-incomplete-note") && !DASHBOARD_WORKLIST_AREAS.some(sees);
    const displayedScholarshipTypes = scholarshipTypes.length
      ? scholarshipTypes
      : scholarshipCounts.flatMap((item) => item.typeBourseId ? [{ id: item.typeBourseId, nom: item.typeBourse }] : []);
  const trend = summary?.tendance ?? [];
  const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;
  // Histogramme groupé : un pas rond et quatre intervalles réguliers.
  const tickStep = Math.max(1, Math.ceil(Math.max(...trend.flatMap((item) => [item.demandes, item.inscriptions]), 1) / 4));
  const maxTrend = tickStep * 4;
  const CHART_LEFT = 40;
  const CHART_RIGHT = 750;
  const CHART_TOP = 16;
  const CHART_BOTTOM = 176;
  const chartY = (value: number) => CHART_BOTTOM - (value / maxTrend) * (CHART_BOTTOM - CHART_TOP);
  const slot = trend.length ? (CHART_RIGHT - CHART_LEFT) / trend.length : 0;
  const barWidth = Math.min(30, slot / 3.2);
  const chartTicks = [0, 1, 2, 3, 4].map((index) => index * tickStep);
  const firstName = user ? (user.prenom || user.nom) : "";
  const todayLabel = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());
  const pending = loading && !summary;
  const showRail = sees("dashboard-recent-enrollments") || sees("dashboard-incomplete-note");
  return (
    <div className="content-scroll home-studio">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="home-hero-date">{todayLabel}</p>
          <h2>Bonjour{firstName ? ` ${firstName}` : ""}, voici votre établissement aujourd&apos;hui.</h2>
          <p>Le travail qui vous attend, les chiffres clés des admissions et des finances, et les derniers dossiers enregistrés.</p>
          <div className="home-hero-actions">
            {sees("daily-summary") && <button type="button" className="hero-button light" onClick={onOpenDaily}>Récapitulatif de la journée <ArrowRight size={16} aria-hidden="true" /></button>}
            {hasAccess(user, "scholarships", "edit") && <button type="button" className="hero-button" onClick={() => onOpen("Demandes de bourse")}><Plus size={16} aria-hidden="true" /> Nouvelle demande</button>}
          </div>
        </div>
        {/* Photo d'illustration à droite, fondue dans le bandeau sous un voile sombre. */}
        <div className="home-hero-photo" aria-hidden="true">
          <Image src="/accueil/etudiante.webp" alt="" fill sizes="(max-width: 1100px) 40vw, 560px" priority />
        </div>
      </section>

      {nothingAssigned && <p className="empty-state">Aucun élément de la vue d&apos;ensemble n&apos;est attribué à votre poste. Utilisez le menu pour accéder à vos rubriques.</p>}

      {cards.length > 0 && <section className="kpi-grid" aria-label="Chiffres clés">
        {cards.map((card) => {
          const Icon = KPI_ICONS[card.area] ?? ChartColumn;
          const series = card.area === "dashboard-applications" ? trend.map((item) => item.demandes) : card.area === "dashboard-enrollments" ? trend.map((item) => item.inscriptions) : null;
          const peak = series ? Math.max(...series, 1) : 1;
          return (
            <article className={`kpi-card tone-${card.tone}`} key={card.label}>
              <div className="kpi-top">
                <span className="kpi-icon"><Icon size={18} aria-hidden="true" /></span>
                <span className="kpi-label">{card.label}</span>
              </div>
              <strong className="kpi-value">{pending ? <span className="skeleton-bar skeleton-value" aria-label="Chargement" /> : card.value}</strong>
              {series && series.length > 0 ? (
                <div className="kpi-spark" role="img" aria-label={`${card.label} par mois : ${trend.map((item, index) => `${item.label} ${series[index]}`).join(", ")}`}>
                  {series.map((value, index) => <i key={trend[index].label} className={index === series.length - 1 ? "current" : ""} style={{ height: `${Math.max(6, (value / peak) * 100)}%` }} title={`${trend[index].label} : ${value}`} />)}
                </div>
              ) : null}
              <p className="kpi-detail">{series && series.length > 0 ? <><span className="kpi-dot" />{card.detail} · barres : 6 derniers mois</> : card.detail}</p>
            </article>
          );
        })}
      </section>}

      <div className={`home-columns ${showRail ? "" : "no-rail"}`}>
        <div className="home-main">
          {/* Les tâches des admissions sont détaillées, avec les noms, juste en dessous. */}
          {sees("dashboard-my-work") && <MyWorkPanel work={work} hidden={ADMISSIONS_WORK.filter(([, area]) => sees(area)).map(([key]) => key)} />}
          {DASHBOARD_WORKLIST_AREAS.some(sees) && <WorklistPanel refreshSignal={refreshSignal} />}

          {sees("dashboard-trend") && <section className="panel trend-panel">
            <div className="panel-heading">
              <div><p className="eyebrow">Évolution · 6 derniers mois</p><h3>Nouveaux dossiers par mois</h3><p className="trend-caption">Demandes de bourse et inscriptions enregistrées chaque mois.</p></div>
              <div className="trend-legend"><span className="trend-key applications-key">Demandes de bourse</span><span className="trend-key enrollments-key">Inscriptions</span></div>
            </div>
            {trend.length ? (
              <div className="trend-chart bars">
                <svg viewBox="0 0 760 206" role="img" aria-label={`Nouveaux dossiers par mois : ${trend.map((item) => `${item.label}, ${plural(item.demandes, "demande")} de bourse et ${plural(item.inscriptions, "inscription")}`).join(" ; ")}`}>
                  {chartTicks.map((tick) => (
                    <g key={tick}>
                      <line className="trend-grid" x1={CHART_LEFT} y1={chartY(tick)} x2={CHART_RIGHT} y2={chartY(tick)} />
                      <text className="trend-tick" x={CHART_LEFT - 10} y={chartY(tick) + 4} textAnchor="end">{tick}</text>
                    </g>
                  ))}
                  {trend.map((item, index) => {
                    const center = CHART_LEFT + slot * index + slot / 2;
                    const bars: Array<[number, string, string]> = [[item.demandes, "applications-bar", `${plural(item.demandes, "demande")} de bourse`], [item.inscriptions, "enrollments-bar", plural(item.inscriptions, "inscription")]];
                    return (
                      <g key={item.label} className={index === trend.length - 1 ? "current-month" : ""}>
                        {bars.map(([value, css, text], barIndex) => {
                          const x = center + (barIndex === 0 ? -barWidth - 3 : 3);
                          const y = chartY(value);
                          return (
                            <g key={css}>
                              <rect className={`trend-bar ${css}`} x={x} y={value ? y : CHART_BOTTOM - 2} width={barWidth} height={value ? CHART_BOTTOM - y : 2} rx="6"><title>{`${item.label} : ${text}`}</title></rect>
                              {value > 0 && <text className="trend-bar-value" x={x + barWidth / 2} y={y - 6} textAnchor="middle">{value}</text>}
                            </g>
                          );
                        })}
                        <text className="trend-month" x={center} y="198" textAnchor="middle">{item.label}</text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            ) : <p className="empty-state">Aucune tendance disponible.</p>}
          </section>}

          {sees("dashboard-scholarship-types") && <section className="panel scholarship-type-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Répartition des étudiants</p>
                <h3>Effectifs par type de bourse</h3>
              </div>
            </div>
            {displayedScholarshipTypes.length ? (
              <div className="scholarship-type-grid">
                {displayedScholarshipTypes.map((type) => {
                  const count = scholarshipCounts.find((item) => item.typeBourseId === type.id);
                  const inscrits = count?.inscrits ?? count?.total ?? 0;
                  const acceptesEnAttente = count?.acceptesEnAttente ?? 0;
                  return (
                    <button
                      className="scholarship-type-card"
                      key={type.id}
                      disabled={!canOpenEnrollments}
                      onClick={() => onOpenScholarship(type.id)}
                      aria-label={`${type.nom} : ${inscrits} inscrit(s), ${acceptesEnAttente} accepté(s) en attente d'inscription`}
                    >
                      <span>{type.nom}</span>
                      <div className="scholarship-type-metrics">
                        <div><strong>{pending ? <span className="skeleton-bar skeleton-value" aria-label="Chargement" /> : inscrits}</strong><small>{inscrits === 1 ? "inscrit" : "inscrits"}</small></div>
                        <div><strong>{pending ? <span className="skeleton-bar skeleton-value" aria-label="Chargement" /> : acceptesEnAttente}</strong><small>acceptés · en attente d’inscription</small></div>
                      </div>
                      <span className="scholarship-card-arrow" aria-hidden="true"><ArrowUpRight size={16} /></span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="empty-state">Aucun type de bourse n&apos;est configuré dans les référentiels.</p>
            )}
          </section>}

          {sees("dashboard-recent-applications") && <section className="panel applications-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Derniers dossiers</p>
                <h3>Demandes de bourse</h3>
              </div>
              {canAccessView(user, "Demandes de bourse") && <button className="text-button" onClick={() => onOpen("Demandes de bourse")}>Voir tout <ArrowRight size={15} aria-hidden="true" /></button>}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Candidat</th>
                    <th>Filière</th>
                    <th>Statut</th>
                    <th>Date de dépôt</th>
                  </tr>
                </thead>
                <tbody>
                  {recentApplications.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="person-cell">
                          <span className="person-avatar">{fullName(item.personne).slice(0, 1)}</span>
                          {fullName(item.personne)}
                        </div>
                      </td>
                      <td>{item.filiereSouhaitee}</td>
                      <td><span className={`status status-${item.statut.toLowerCase()}`}>{statusLabels[item.statut]}</span></td>
                      <td>{formatDate(item.dateDepot)}</td>
                    </tr>
                  ))}
                  {!recentApplications.length && (
                    <tr><td colSpan={4} className="empty-state">Aucune demande à afficher.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>}
        </div>

        {showRail && <aside className="home-rail">
          {sees("dashboard-recent-enrollments") && <section className="panel rail-panel">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">Suivi rapide</p>
                <h3>Inscriptions récentes</h3>
              </div>
            </div>
            <ol className="rail-timeline">
              {recentEnrollments.map((item, index) => (
                <li key={item.id} className={`stripe-${index % 4}`}>
                  <small>{formatDate(item.dateInscription)}</small>
                  <strong>{fullName(item.personne)}</strong>
                  <span>{item.filiere} · {item.anneeScolaire}</span>
                </li>
              ))}
            </ol>
            {!recentEnrollments.length && <p className="empty-state">Aucune inscription à afficher.</p>}
            {canOpenEnrollments && <button className="outline-button" onClick={() => onOpen("Inscriptions")}>Gérer les inscriptions <ArrowRight size={15} aria-hidden="true" /></button>}
          </section>}
          {sees("dashboard-incomplete-note") && <section className="rail-note">
            <span className="rail-note-icon"><FileWarning size={18} aria-hidden="true" /></span>
            <strong>Gardez un œil sur les dossiers incomplets</strong>
            <p>Le rapport des pièces manquantes vous aide à prioriser les relances.</p>
            {canAccessView(user, "Rapports") && <button className="text-button" onClick={() => navigateTo(`${pathForView("Rapports")}?vue=pieces`)}>Ouvrir le rapport <ArrowRight size={15} aria-hidden="true" /></button>}
          </section>}
        </aside>}
      </div>
    </div>
  );
}
