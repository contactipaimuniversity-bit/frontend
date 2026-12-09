import type { NextConfig } from "next";

// Identifiant de cette version du site, le même dans les pages et dans /version :
// une page restée sur une ancienne version (cache de l'appareil) s'en aperçoit
// et se met à jour (voir lib/app-version.ts).
const BUILD_ID =
  process.env.VERCEL_DEPLOYMENT_ID ?? process.env.VERCEL_GIT_COMMIT_SHA ?? String(Date.now());

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  // Le service worker doit toujours être relu, sinon une ancienne copie garde la main.
  async headers() {
    return [
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      { source: "/etudiant-sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
      { source: "/version", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
