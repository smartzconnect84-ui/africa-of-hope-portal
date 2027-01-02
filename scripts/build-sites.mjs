// Build the Freebuff Sites artifact for this app.
//
//   node scripts/build-sites.mjs
//
// 1. `vite build` → dist/client (hashed JS/CSS, public/ files) plus dist/server.
//    The Vite build runs without its in-process prerender; this script then
//    fetches "/" from a fresh preview server and writes dist/client/index.html.
//    Keeping those two memory-heavy phases in separate processes keeps the
//    hosted builder's memory use below its limit.
// 2. write dist/client/aoh-config.js from the deploy environment, so a host
//    that sets SUPABASE_URL + SUPABASE_ANON_KEY is connected automatically
//    without anyone pasting a config object into the deployment.
// 3. write deploy.json — the Sites manifest the Publish button and
//    sites_deploy both read. The Worker (sites/worker.js) serves
//    dist/client through env.ASSETS and falls back to index.html.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveSupabaseConfig, writeRuntimeConfig } from "./aoh-config.mjs";
import { registerDeployOrigin } from "./register-auth-origin.mjs";

const root = process.cwd();
const assetsDir = path.join(root, "sites/assets");
const clientDir = path.join(root, "dist/client");

// A new folder for every build. Asset filenames can stay the same when only
// the worker changes, so a browser that cached a 404 during a rollout would
// keep a blank page. A fresh folder path makes every browser fetch new files.
const assetDir = process.env.AOH_ASSET_DIR || `assets-${Date.now().toString(36)}`;

if (!process.argv.includes("--skip-vite")) {
  // Remove old hashed files so stale chunks from earlier builds never deploy.
  await rm(clientDir, { recursive: true, force: true });
  // Run Vite directly (no npx/npm parent process), with a bounded V8 heap so
  // garbage is collected sooner instead of pushing the builder over its limit.
  const viteBin = path.join(root, "node_modules/vite/bin/vite.js");
  const buildEnv = {
    ...process.env,
    AOH_ASSET_DIR: assetDir,
    AOH_PRERENDER: "0",
    MALLOC_ARENA_MAX: "2",
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ""}--max-old-space-size=512`,
  };
  const command = existsSync(viteBin) ? process.execPath : "npx";
  const args = existsSync(viteBin) ? [viteBin, "build"] : ["vite", "build"];
  execFileSync(command, args, { stdio: "inherit", cwd: root, env: buildEnv });
}

// Write index.html in a separate pass after the bundler process has exited.
// The TanStack Start SSR preview renders the same document as its built-in
// prerender, without keeping the bundler's module graph in memory at the same
// time. A hosted build with a small memory limit fails in that overlap.
const builtIndex = path.join(clientDir, "index.html");
if (!process.argv.includes("--skip-vite")) {
  process.env.AOH_ASSET_DIR = assetDir;
  process.env.AOH_PRERENDER = "0";
  process.env.TSS_PRERENDERING = "true";
  process.env.TSS_CLIENT_OUTPUT_DIR = clientDir;
  const { preview } = await import("vite");
  const server = await preview({ preview: { port: 0, open: false }, logLevel: "error" });
  try {
    const baseUrl = server.resolvedUrls?.local?.[0];
    if (!baseUrl) throw new Error("[prerender] Vite preview did not report a local URL");
    const response = await fetch(new URL("/", baseUrl));
    if (!response.ok) throw new Error(`[prerender] GET / failed with HTTP ${response.status}`);
    const html = await response.text();
    if (!/^<!DOCTYPE html>/i.test(html.trim())) throw new Error("[prerender] GET / did not return an HTML document");
    await writeFile(builtIndex, html);
  } finally {
    await server.close();
  }
  console.log("[prerender] Wrote index.html");
}

// Speed: preloads emitted with fetchPriority="low" make the app's own script
// wait behind images and fonts on a weak link. Remove that hint and start the
// app and public-site chunks together with the entry script.
let indexSource = await readFile(builtIndex, "utf8");
indexSource = indexSource.replace(/\s(?:fetchPriority|fetchpriority)="low"/g, "");
const builtAssets = await readdir(path.join(clientDir, assetDir)).catch(() => []);
const earlyChunks = builtAssets.filter((name) => /^(entry|PublicMarketingSite)-[^/]+\.js$/.test(name));
for (const name of earlyChunks) {
  const href = `/${assetDir}/${name}`;
  if (!indexSource.includes(href)) {
    indexSource = indexSource.replace("</head>", `<link rel="modulepreload" href="${href}"/></head>`);
  }
}
await writeFile(builtIndex, indexSource);

// Point the build at this deployment's backend. Values from the environment
// win; without them the committed public/aoh-config.js is kept as-is. Vite
// reads .env itself but this script does not, so load it here — the same two
// variables then work locally, in CI and in any host's dashboard.
if (!process.env.SUPABASE_URL && !process.env.VITE_SUPABASE_URL) {
  try {
    process.loadEnvFile(path.join(root, ".env"));
  } catch {
    // no .env in this checkout — environment variables are enough
  }
}
const backend = await resolveSupabaseConfig(root);
if (backend.url) {
  await writeRuntimeConfig(clientDir, backend);
  console.log(`[config] backend ${new URL(backend.url).host} (from ${backend.origin})`);
  if (!backend.fromEnvironment) {
    console.warn(
      "[config] using the committed config; set SUPABASE_URL and SUPABASE_ANON_KEY to deploy against another project",
    );
  }
} else {
  console.warn(
    "[config] no Supabase settings found — set SUPABASE_URL and SUPABASE_ANON_KEY or keep public/aoh-config.js",
  );
}

// Sign-in links only work on origins GoTrue allows. Register the host this
// build is for, so a new domain needs no dashboard edit.
await registerDeployOrigin({ projectUrl: backend.url });

// Sites only accepts public build output: no hidden files/directories, source
// maps, keys or symlinks. Stage dist/client into sites/assets and leave out the
// entries it rejects (public/.well-known/assetlinks.json is the only one).
await rm(assetsDir, { recursive: true, force: true });
await cp(path.join(root, "dist/client"), assetsDir, {
  recursive: true,
  filter: (source) => {
    const name = path.basename(source);
    return !name.startsWith(".") && !name.endsWith(".map");
  },
});

const indexHtml = path.join(assetsDir, "index.html");
const { size } = await stat(indexHtml);

// A deployed app with no /aoh-config.js boots unconnected, so a build that
// cannot produce one is an error rather than a silent broken deploy.
const runtimeConfig = path.join(assetsDir, "aoh-config.js");
await stat(runtimeConfig).catch(() => {
  throw new Error(
    `[config] ${runtimeConfig} is missing: set SUPABASE_URL and SUPABASE_ANON_KEY, or add public/aoh-config.js`,
  );
});

const manifest = {
  entrypoint: "index.js",
  compatibilityDate: new Date().toISOString().slice(0, 10),
  modules: [{ name: "index.js", type: "esm", path: "./sites/worker.js" }],
  assetsDirectory: "./sites/assets",
};
await writeFile(path.join(root, "deploy.json"), JSON.stringify(manifest, null, 2) + "\n");

console.log(`[sites] assets: ${assetDir}`);
console.log(`[sites] index.html ${(size / 1024).toFixed(1)} kB`);
console.log(`[sites] manifest: ${path.join(root, "deploy.json")}`);
