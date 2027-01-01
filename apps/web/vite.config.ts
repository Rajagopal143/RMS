import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

/** Settings a live site needs. Without them the site still works, but says less. */
const NEEDED = ["VITE_SITE_URL", "VITE_APP_URL", "VITE_CONTACT_EMAIL"];

// https://vite.dev/config/
export default defineConfig(({ command, mode, isSsrBuild }) => {
  const env = loadEnv(mode, __dirname);
  const missing = NEEDED.filter((k) => !env[k]);
  if (command === "build" && !isSsrBuild && missing.length) console.warn(`\nNot set before going live: ${missing.join(", ")} (see .env.example)\n`);
  // index.html uses this in its social sharing tags; empty gives a root-relative address.
  process.env.VITE_SITE_URL ??= env.VITE_SITE_URL ?? "";
  return {
    plugins: [react()],
    define: { __YEAR__: JSON.stringify(new Date().getFullYear()) },
    resolve: { alias: { "@workspace/ui": path.resolve(__dirname, "../../packages/ui/src") } },
    css: { postcss: path.resolve(__dirname, "./postcss.config.mjs") },
    build: isSsrBuild ? { copyPublicDir: false, emptyOutDir: true } : { rollupOptions: { input: ["index.html", "privacy.html", "terms.html"].map((f) => path.resolve(__dirname, f)) } },
    // Bundled so the prerender script needs nothing but Node.
    ssr: { noExternal: true },
    server: { port: 5175, strictPort: true },
    preview: { port: 4175, strictPort: true },
  };
});
