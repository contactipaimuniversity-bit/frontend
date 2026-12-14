import type { Metadata, Viewport } from "next";
import "../etudiant/etudiant.css";
import "./enseignant.css";

// Application des enseignants : installable, séparée de l'espace de gestion.
export const metadata: Metadata = {
  title: "IPAIM Enseignant",
  description: "Cours du jour et appel par scan des cartes d'étudiant.",
  manifest: "/enseignant.webmanifest",
  applicationName: "IPAIM Enseignant",
  appleWebApp: { capable: true, title: "IPAIM Prof", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/etudiant/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/etudiant/apple-touch-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function EnseignantLayout({ children }: { children: React.ReactNode }) {
  return children;
}
