import type { Metadata, Viewport } from "next";
import "../etudiant/etudiant.css";
import "./enseignant.css";

// L'espace du professeur : installable sur son téléphone.
export const metadata: Metadata = {
  title: "IPAIM Professeur",
  description: "Vos cours du jour et l'appel.",
  manifest: "/enseignant.webmanifest",
  applicationName: "IPAIM Professeur",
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
