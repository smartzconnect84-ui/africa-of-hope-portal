// Cloudflare Workers entry for the Africa of Hope portal.
//
// The app is a Vite/TanStack Start build whose only route ("/") mounts the
// whole portal in the browser (src/routes/index.tsx → @/aoh/entry). `vite
// build` therefore emits a complete static site in dist/client: index.html,
// hashed JS/CSS chunks and public/ assets. This worker serves those files from
// the Sites asset binding, and answers any navigation request that has no file
// with index.html so in-app URLs and refreshes never 404.
//
// It also owns /api/blob/*, the only place that talks to Cloudflare R2 for the
// portal's private school files (training materials, classwork submissions,
// profile documents, chat attachments, transparency reports). R2 credentials
// stay in Worker secrets; the browser only ever receives short-lived URLs for
// individual objects after the database has approved the caller.
const FILE_EXT = /\.[a-z0-9]{2,5}$/i;
const BLOB_PREFIX = "/api/blob/";
const TRANSLATE_PATH = "/api/translate";
const MB = 1024 * 1024;
const TRANSLATE_TARGETS = new Set([
  "en", "fr", "es", "pt", "ar", "sw", "de", "it", "nl", "pl", "ru", "uk",
  "el", "tr", "fa", "ur", "hi", "bn", "ta", "zh-CN", "zh-TW", "ja", "ko",
  "id", "ms", "vi", "fil", "th", "he", "sv", "no", "da", "fi", "cs", "ro",
  "hu", "af", "sr", "bg", "sk", "hr",
]);

// Canonical public origin and page copy used when sharing or indexing blog pages.
// The SPA cannot set these before JavaScript runs, so preview crawlers need them in the HTML.
const SITE_ORIGIN = "https://www.africaofhopelr.org";
const SITE_NAME = "AFRICA OF HOPE SCHOOL OF PROFESSIONAL STUDIES";
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-card.png`;
const DEFAULT_OG_IMAGE_ALT =
  "AFRICA OF HOPE School of Professional Studies — practical certificate programmes with verifiable certificates in Liberia";
const BLOG_LIST_TITLE = `News and Insights | ${SITE_NAME}`;
const BLOG_LIST_DESCRIPTION =
  "Read news, learner guidance and practical education insights from AFRICA OF HOPE School of Professional Studies in Liberia.";
const BLOG_POST_DESCRIPTION =
  "Read the latest practical education news and guidance from AFRICA OF HOPE School of Professional Studies in Liberia.";

// Old single-form links (shared in chats, posters and search results) go to the
// canonical public page instead of the 404 page.
const LEGACY_REDIRECTS = {
  "/admission": "/admissions",
  "/programme": "/programmes",
};

// Public marketing routes the SPA owns (mirrors src/aoh/lib/publicRoutes.ts).
// Anything else is a genuine 404 instead of a 200 that renders the home page.
const PUBLIC_ROUTE =
  /^\/(?:about(?:-us|-who-we-are)?|programmes?|programmes\/[a-z0-9-]+|programs|programs\/[a-z0-9-]+|admissions|apply|apply-online|impact|our-impact|term-dates|policies|transparency|institutional[-_]profile|cookies|donate|donate\/(?:checkout|success|cancelled|checkout\/)|blog|blog\/.+|team|our-team|campus|campus-life|verify|portal|newsletter\/(?:confirm|unsubscribe))\/?$/i;

// Baseline hardening for every HTML/asset response. The site handles student
// accounts on this origin, so HSTS and a permissive-but-real CSP are better than
// none; img/connect allow any https origin because media and Supabase live off-site.
const SECURITY_HEADERS = {
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(), microphone=(), camera=()",
  "content-security-policy":
    "default-src 'self'; base-uri 'self'; object-src 'none'; " +
    "script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; " +
    "media-src 'self' blob: https:; connect-src 'self' https: wss:; frame-src 'self' https:; " +
    "worker-src 'self' blob:",
};

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Page not found | AFRICA OF HOPE</title>
<style>
  body{margin:0;min-height:100dvh;display:grid;place-items:center;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f6f8f7;color:#022c22}
  main{max-width:34rem;padding:2rem;text-align:center}
  p.eyebrow{margin:0;font-size:12px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#047857}
  h1{margin:.75rem 0 0;font-size:1.75rem;line-height:1.2}
  p.body{margin:.75rem 0 0;color:#475569;font-size:.95rem;line-height:1.6}
  a.cta{display:inline-flex;margin-top:1.5rem;padding:.75rem 1.25rem;border-radius:.75rem;background:#065f46;color:#fff;font-weight:600;text-decoration:none}
</style>
</head>
<body>
<main>
  <p class="eyebrow">404</p>
  <h1>This page could not be found.</h1>
  <p class="body">The link may be old or mistyped. The school’s programmes, admissions and certificate verification pages are all one click away.</p>
  <a class="cta" href="/">Back to the home page</a>
</main>
</body>
</html>`;

/** Adds the security headers (and immutable caching for hashed assets). */
function withHeaders(response, url) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/assets-")) {
    // Never cache a miss. A 404 stored as immutable stays in the browser for a
    // year, so a page that loads while a new build is still propagating keeps
    // failing on files that exist seconds later (blank site after a deploy).
    headers.set(
      "cache-control",
      response.ok ? "public, max-age=31536000, immutable" : "no-store, max-age=0",
    );
    if (!response.ok) headers.set("cdn-cache-control", "no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function setHeadTitle(html, title) {
  const tag = `<title>${escapeHtml(title)}</title>`;
  return /<title>[\s\S]*?<\/title>/i.test(html) ? html.replace(/<title>[\s\S]*?<\/title>/i, tag) : html.replace("</head>", `${tag}</head>`);
}

function setHeadMeta(html, attribute, key, content) {
  const pattern = new RegExp(`<meta\\s+[^>]*${attribute}=["']${escapeRegExp(key)}["'][^>]*>`, "i");
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(content)}"/>`;
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", `${tag}</head>`);
}

function setHeadCanonical(html, href) {
  const pattern = /<link\s+rel="canonical"[^>]*>/i;
  const tag = `<link rel="canonical" href="${escapeHtml(href)}"/>`;
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace("</head>", `${tag}</head>`);
}

function injectBlogHead(html, meta) {
  let out = setHeadTitle(html, meta.title);
  out = setHeadMeta(out, "name", "description", meta.description);
  out = setHeadMeta(out, "property", "og:title", meta.title);
  out = setHeadMeta(out, "property", "og:description", meta.description);
  out = setHeadMeta(out, "property", "og:url", meta.url);
  out = setHeadMeta(out, "property", "og:image", meta.image);
  out = setHeadMeta(out, "property", "og:image:alt", meta.imageAlt);
  out = setHeadMeta(out, "property", "og:type", meta.type);
  out = setHeadMeta(out, "name", "twitter:card", "summary_large_image");
  out = setHeadMeta(out, "name", "twitter:title", meta.title);
  out = setHeadMeta(out, "name", "twitter:description", meta.description);
  out = setHeadMeta(out, "name", "twitter:image", meta.image);
  out = setHeadMeta(out, "name", "twitter:image:alt", meta.imageAlt);
  if (meta.publishedAt) out = setHeadMeta(out, "property", "article:published_time", meta.publishedAt);
  return setHeadCanonical(out, meta.url);
}

function shellHtmlResponse(shell, html, request, url, status = 200, statusText = "OK") {
  const headers = new Headers(shell.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  if (html != null) headers.set("content-length", String(new TextEncoder().encode(html).length));
  return withHeaders(
    new Response(request.method === "HEAD" ? null : html, { status, statusText, headers }),
    url,
  );
}

// Public Supabase config is already shipped in /aoh-config.js (anon key only).
let cachedPublicSupabase = null;

async function publicSupabaseConfig(env, url) {
  if (env.SUPABASE_ANON_KEY) {
    return { url: env.SUPABASE_URL || DEFAULT_SUPABASE_URL, key: env.SUPABASE_ANON_KEY };
  }
  if (cachedPublicSupabase) return cachedPublicSupabase;
  try {
    const asset = await env.ASSETS.fetch(new Request(new URL("/aoh-config.js", url)));
    if (!asset.ok) return null;
    const text = await asset.text();
    const supabaseUrl = text.match(/"supabaseUrl"\s*:\s*"([^"]+)"/)?.[1];
    const supabaseAnonKey = text.match(/"supabaseAnonKey"\s*:\s*"([^"]+)"/)?.[1];
    if (!supabaseUrl || !supabaseAnonKey) return null;
    cachedPublicSupabase = { url: supabaseUrl, key: supabaseAnonKey };
    return cachedPublicSupabase;
  } catch {
    return null;
  }
}

async function lookupPublishedPost(env, url, slug) {
  const config = await publicSupabaseConfig(env, url);
  if (!config) return { checked: false, post: null };
  try {
    const endpoint = new URL(`${config.url.replace(/\/+$/, "")}/rest/v1/blog_posts`);
    endpoint.searchParams.set("select", "title,excerpt,slug,cover_image_url,published_at,author_name,category");
    endpoint.searchParams.set("slug", `eq.${slug}`);
    endpoint.searchParams.set("status", "in.(published,scheduled)");
    endpoint.searchParams.set("published_at", `lte.${new Date().toISOString()}`);
    endpoint.searchParams.set("limit", "1");
    const response = await fetch(endpoint.toString(), {
      headers: {
        apikey: config.key,
        authorization: `Bearer ${config.key}`,
        accept: "application/json",
      },
      signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(3000) : undefined,
    });
    if (!response.ok) return { checked: false, post: null };
    const rows = await response.json();
    if (!Array.isArray(rows)) return { checked: false, post: null };
    return { checked: true, post: rows[0] || null };
  } catch {
    return { checked: false, post: null };
  }
}

// Types the portal accepts for learning resources and assignment attachments.
// Mirrors TRAINING_MATERIAL_EXTENSION_MIME in src/aoh/lib/academicApiFactory.ts.
const COURSEWORK_TYPES = [
  "application/pdf", "application/epub+zip", "text/plain", "text/csv", "text/vtt",
  "application/zip", "application/x-zip-compressed",
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/avif", "image/svg+xml",
  "video/mp4", "video/webm", "video/quicktime", "video/ogg",
  "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/flac", "audio/opus", "audio/webm",
  "application/msword", "application/vnd.ms-powerpoint", "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

// A bucket with no entry here accepts any content type (chat files). Files
// whose type is not in INLINE_TYPES are always served as downloads.
const ALLOWED_TYPES = {
  "training-materials": COURSEWORK_TYPES,
  "classwork-submissions": COURSEWORK_TYPES,
  documents: [
    "application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif",
    "text/csv", "text/plain", "text/markdown", "text/vtt", "application/json",
    "video/mp4", "video/webm", "video/quicktime",
    "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/epub+zip",
  ],
  "transparency-reports": ["application/pdf"],
};

const BUCKET_LIMITS = {
  "training-materials": 100 * MB,
  "classwork-submissions": 25 * MB,
  documents: 50 * MB,
  "chat-attachments": 25 * MB,
  "transparency-reports": 10 * MB,
};

// Only these types render inline. Everything else is forced to download, so a
// stored HTML/SVG file can never execute on the portal origin.
const INLINE_TYPES = new Set([
  "application/pdf", "application/epub+zip",
  "text/csv", "text/plain", "text/markdown", "text/vtt", "application/json",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic",
  "video/mp4", "video/webm", "video/quicktime",
  "audio/mpeg", "audio/wav", "audio/ogg", "audio/mp4", "audio/x-m4a",
]);

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const encoder = new TextEncoder();

// Project configuration is public, so it has safe defaults here instead of
// requiring a secret for each value. Secrets can still override any of them.
const DEFAULT_SUPABASE_URL = "https://gatnzfjpuokopqyksqoy.supabase.co";
const DEFAULT_R2_BUCKET = "aoh-school-storage";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

// Keeps the translation provider call on the server for the browser. The
// provider blocks some browser origins and has a tiny per-IP quota, so the
// Worker tries Google first and MyMemory as a backup.
async function translateFromGoogleSingle(text, target) {
  const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(text)}`;
  const response = await fetch(endpoint, {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
  });
  if (!response.ok) throw new Error(`google single ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) throw new Error("google single invalid response");
  const out = data[0]
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === "string" ? segment[0] : ""))
    .join("");
  if (!out.trim()) throw new Error("google single empty response");
  return out;
}

async function translateFromGoogleSimple(host, client, text, target) {
  const endpoint = `https://${host}/translate_a/t?client=${encodeURIComponent(client)}&sl=auto&tl=${encodeURIComponent(target)}&q=${encodeURIComponent(text)}`;
  const response = await fetch(endpoint, {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
  });
  if (!response.ok) throw new Error(`google simple ${response.status}`);
  const data = await response.json();
  const first = Array.isArray(data) ? data[0] : null;
  const out = typeof first === "string" ? first : Array.isArray(first) && typeof first[0] === "string" ? first[0] : "";
  if (!out.trim()) throw new Error("google simple invalid response");
  return out;
}

async function translateFromGoogle(text, target) {
  const attempts = [
    () => translateFromGoogleSingle(text, target),
    () => translateFromGoogleSimple("clients5.google.com", "dict-chrome-ex", text, target),
    () => translateFromGoogleSimple("translate.googleapis.com", "gtx", text, target),
  ];
  const errors = [];
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (error) {
      errors.push(error && error.message ? error.message : String(error));
    }
  }
  throw new Error(errors.join(" | "));
}

async function translateFromSongWork(text, target) {
  const endpoint = `https://t.song.work/api?text=${encodeURIComponent(text)}&from=en&to=${encodeURIComponent(target)}`;
  const response = await fetch(endpoint, {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0" },
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
  });
  if (!response.ok) throw new Error(`songwork ${response.status}`);
  const data = await response.json();
  const out = data && typeof data.result === "string" ? data.result : "";
  if (!out.trim()) throw new Error("songwork empty response");
  return out;
}

async function translateFromMyMemory(text, target) {
  const endpoint = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`autodetect|${target}`)}`;
  const response = await fetch(endpoint, {
    headers: { accept: "application/json" },
    signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
  });
  if (!response.ok) throw new Error(`mymemory ${response.status}`);
  const data = await response.json();
  const out = data && data.responseData && data.responseData.translatedText;
  const status = Number((data && data.responseStatus) || 200);
  if (data && data.quotaFinished) throw new Error("mymemory quota");
  if (!out || status !== 200 || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) {
    throw new Error("mymemory invalid response");
  }
  return out;
}

async function handleTranslate(request) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const body = await request.json().catch(() => null);
  const text = body && typeof body.q === "string" ? body.q : "";
  const target = body && typeof body.target === "string" ? body.target : "";
  if (!text.trim() || text.length > 4500 || text.split(/\r?\n/).length > 140) {
    return json({ error: "Invalid text." }, 400);
  }
  if (!TRANSLATE_TARGETS.has(target)) return json({ error: "Unsupported language." }, 400);
  let googleError = "";
  try {
    return json({ translated: await translateFromGoogle(text, target) });
  } catch (error) {
    googleError = error && error.message ? error.message : String(error);
    console.error("translate google", googleError);
  }
  let songWorkError = "";
  try {
    return json({ translated: await translateFromSongWork(text, target) });
  } catch (error) {
    songWorkError = error && error.message ? error.message : String(error);
    console.error("translate songwork", songWorkError);
  }
  let myMemoryError = "";
  if (text.length <= 480) {
    try {
      return json({ translated: await translateFromMyMemory(text, target) });
    } catch (error) {
      myMemoryError = error && error.message ? error.message : String(error);
      console.error("translate mymemory", myMemoryError);
    }
  }
  console.error("translate failed", googleError, songWorkError, myMemoryError);
  return json({ error: "Translation is temporarily unavailable." }, 502);
}

// R2 uses the S3 API with an account-scoped endpoint and the fixed "auto"
// region. All objects live under the aoh/ prefix inside one private bucket.
// Two ways to authorize:
//   1. Direct S3 keys: R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY (from the R2 dashboard).
//   2. An R2-scoped Cloudflare account API token: R2_TOKEN_ID + R2_API_TOKEN.
//      The Worker exchanges it for short-lived S3 keys (see r2Credentials).
function r2Config(env) {
  const accountId = String(env.R2_ACCOUNT_ID || "").replace(/\s+/g, "");
  const accessKeyId = String(env.R2_ACCESS_KEY_ID || "").replace(/\s+/g, "");
  const secret = String(env.R2_SECRET_ACCESS_KEY || "").replace(/\s+/g, "");
  const tokenId = String(env.R2_TOKEN_ID || "").replace(/\s+/g, "");
  const apiToken = String(env.R2_API_TOKEN || "").replace(/\s+/g, "");
  const bucket = String(env.R2_BUCKET || DEFAULT_R2_BUCKET).trim();
  if (!/^[A-Za-z0-9]{32}$/.test(accountId)) return null;
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) return null;
  const hasStatic = Boolean(accessKeyId && secret);
  const hasToken = /^[A-Za-z0-9]{32}$/.test(tokenId) && Boolean(apiToken);
  if (!hasStatic && !hasToken) return null;
  return {
    accountId,
    bucket,
    endpoint: `${accountId}.r2.cloudflarestorage.com`,
    region: "auto",
    accessKeyId: hasStatic ? accessKeyId : "",
    secret: hasStatic ? secret : "",
    tokenId: hasToken ? tokenId : "",
    apiToken: hasToken ? apiToken : "",
    // Key for signed download links when no dedicated signing secret is set.
    signSecret: hasStatic ? secret : apiToken,
  };
}

// An account API token cannot sign S3 requests. Exchange it for temporary S3
// keys and keep them in memory until shortly before they expire.
const R2_TEMP_TTL_SECONDS = 3600;
const R2_TEMP_REFRESH_MARGIN_MS = 5 * 60 * 1000;
let r2TempCreds = null;

async function r2Credentials(config) {
  if (config.accessKeyId && config.secret) {
    return { accessKeyId: config.accessKeyId, secret: config.secret, sessionToken: "" };
  }
  const cacheKey = `${config.accountId}|${config.bucket}|${config.tokenId}`;
  if (
    r2TempCreds &&
    r2TempCreds.cacheKey === cacheKey &&
    r2TempCreds.expiresAt - R2_TEMP_REFRESH_MARGIN_MS > Date.now()
  ) {
    return r2TempCreds.creds;
  }
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/r2/temp-access-credentials`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${config.apiToken}`, "content-type": "application/json" },
      body: JSON.stringify({
        bucket: config.bucket,
        parentAccessKeyId: config.tokenId,
        permission: "object-read-write",
        ttlSeconds: R2_TEMP_TTL_SECONDS,
      }),
    },
  );
  const body = await response.json().catch(() => null);
  const result = body && body.success ? body.result : null;
  if (!response.ok || !result || !result.accessKeyId || !result.secretAccessKey || !result.sessionToken) {
    console.error(
      "r2 temp credentials",
      response.status,
      body && body.errors ? JSON.stringify(body.errors) : "",
    );
    throw new Error("Could not start R2 access.");
  }
  const creds = {
    accessKeyId: result.accessKeyId,
    secret: result.secretAccessKey,
    sessionToken: result.sessionToken,
  };
  r2TempCreds = { cacheKey, creds, expiresAt: Date.now() + R2_TEMP_TTL_SECONDS * 1000 };
  return creds;
}

function supabaseConfig(env, request) {
  const url = String(env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const anon = env.SUPABASE_ANON_KEY || (request && request.headers.get("x-supabase-anon-key")) || "";
  return url && anon ? { url, anon } : null;
}

// ── SigV4 ───────────────────────────────────────────────────────────────────

function hex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(data) {
  const bytes = typeof data === "string" ? encoder.encode(data) : data;
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}

async function hmac(key, data) {
  const raw = typeof key === "string" ? encoder.encode(key) : key;
  const imported = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, typeof data === "string" ? encoder.encode(data) : data));
}

function encodeKey(key) {
  return key.split("/").map(encodeURIComponent).join("/");
}

async function signR2(env, method, key, options = {}) {
  const config = r2Config(env);
  if (!config) throw new Error("Blob storage is not configured.");
  const creds = await r2Credentials(config);
  const payloadHash = options.payloadHash || EMPTY_SHA256;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dateStamp = amzDate.slice(0, 8);
  const canonicalUri = key ? `/${config.bucket}/${encodeKey(key)}` : `/${config.bucket}`;
  const query = options.query
    ? Object.keys(options.query).sort()
        .map((name) => `${encodeURIComponent(name)}=${encodeURIComponent(options.query[name])}`)
        .join("&")
    : "";
  const signed = {
    host: config.endpoint,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  if (creds.sessionToken) signed["x-amz-security-token"] = creds.sessionToken;
  if (options.copySource) signed["x-amz-copy-source"] = options.copySource;
  const names = Object.keys(signed).sort();
  const canonicalHeaders = names.map((name) => `${name}:${signed[name]}\n`).join("");
  const signedHeaders = names.join(";");
  const canonicalRequest = [method, canonicalUri, query, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${config.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, await sha256Hex(canonicalRequest)].join("\n");
  const kDate = await hmac(`AWS4${creds.secret}`, dateStamp);
  const kRegion = await hmac(kDate, config.region);
  const kService = await hmac(kRegion, "s3");
  const kSigning = await hmac(kService, "aws4_request");
  const signature = hex(await hmac(kSigning, stringToSign));

  // Host is signed but not set: the runtime derives it from the URL. Copying a
  // signed header into fetch() would be silently ignored or rejected.
  const headers = {
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
    authorization: `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  if (creds.sessionToken) headers["x-amz-security-token"] = creds.sessionToken;
  if (options.copySource) headers["x-amz-copy-source"] = options.copySource;
  if (options.contentType) headers["content-type"] = options.contentType;
  return { url: `https://${config.endpoint}${canonicalUri}${query ? `?${query}` : ""}`, headers };
}

// ── Portal auth ─────────────────────────────────────────────────────────────

async function verifyUser(request, env) {
  const config = supabaseConfig(env, request);
  if (!config) return null;
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const response = await fetch(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.anon, authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const user = await response.json().catch(() => null);
  return user && user.id ? { token, id: user.id, anon: config.anon } : null;
}

async function authorized(env, user, action, bucket, key) {
  const url = String(env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
  const response = await fetch(`${url}/rest/v1/rpc/blob_authorize`, {
    method: "POST",
    headers: {
      apikey: user.anon,
      authorization: `Bearer ${user.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_action: action, p_bucket: bucket, p_key: `aoh/${bucket}/${key}` }),
  });
  if (!response.ok) {
    console.error("blob_authorize", response.status, await response.text().catch(() => ""));
    return false;
  }
  return (await response.json().catch(() => false)) === true;
}

// ── Download tokens ─────────────────────────────────────────────────────────

function base64url(bytes) {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function downloadToken(env, bucket, key, expires) {
  const config = r2Config(env);
  if (!config) return "";
  // A dedicated signing secret can be rotated without invalidating R2 access.
  // Fall back to the R2 secret key so existing deployments keep working.
  const secret = env.BLOB_SIGNING_SECRET || config.signSecret;
  return base64url(await hmac(secret, `${bucket}\n${key}\n${expires}`));
}

function sameSignature(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function safeKey(key) {
  if (!key || key.length > 512) return false;
  if (key.startsWith("/") || key.includes("\\")) return false;
  return key.split("/").every((part) => part && part !== "." && part !== "..");
}

function parseBlobPath(pathname) {
  if (!pathname.startsWith(BLOB_PREFIX)) return null;
  const rest = pathname.slice(BLOB_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash < 1) return null;
  try {
    const bucket = decodeURIComponent(rest.slice(0, slash));
    const key = rest.slice(slash + 1).split("/").map(decodeURIComponent).join("/");
    if (!ALLOWED_TYPES[bucket] && !BUCKET_LIMITS[bucket]) return null;
    if (!safeKey(key)) return null;
    return { bucket, key };
  } catch {
    return null;
  }
}

function xmlValue(block, tag) {
  const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return match ? match[1] : "";
}

function decodeXml(value) {
  return value.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function disposition(name) {
  const fallback = String(name || "download").replace(/[^A-Za-z0-9._-]+/g, "-").slice(0, 120) || "download";
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name || fallback)}`;
}

// ── Routes ──────────────────────────────────────────────────────────────────

async function handleBlob(request, env, url) {
  if (url.pathname === `${BLOB_PREFIX}health`) {
    return json({ enabled: Boolean(r2Config(env)) });
  }

  const config = r2Config(env);
  if (!config) return json({ error: "Blob storage is not configured." }, 503);

  if (url.pathname === `${BLOB_PREFIX}sign` && request.method === "POST") {
    const user = await verifyUser(request, env);
    if (!user) return json({ error: "Sign in again to open this file." }, 401);
    const body = await request.json().catch(() => null);
    const bucket = body && body.bucket;
    const key = body && body.key;
    if (!bucket || !BUCKET_LIMITS[bucket] || !safeKey(key)) return json({ error: "Unknown file." }, 400);
    if (!(await authorized(env, user, "read", bucket, key))) return json({ error: "You do not have access to this file." }, 403);
    const seconds = Math.min(Math.max(Number(body.expires) || 600, 60), 3600);
    const expires = Math.floor(Date.now() / 1000) + seconds;
    const signature = await downloadToken(env, bucket, key, expires);
    const params = new URLSearchParams({ exp: String(expires), sig: signature });
    if (body.download) params.set("download", "1");
    if (body.name) params.set("name", String(body.name).slice(0, 160));
    return json({ url: `${BLOB_PREFIX}${encodeURIComponent(bucket)}/${key.split("/").map(encodeURIComponent).join("/")}?${params}` });
  }

  if (url.pathname === `${BLOB_PREFIX}move` && request.method === "POST") {
    const user = await verifyUser(request, env);
    if (!user) return json({ error: "Sign in again to move this file." }, 401);
    const body = await request.json().catch(() => null);
    const bucket = body && body.bucket;
    const from = body && body.from;
    const to = body && body.to;
    if (!bucket || !BUCKET_LIMITS[bucket] || !safeKey(from) || !safeKey(to)) return json({ error: "Unknown file." }, 400);
    if (!(await authorized(env, user, "move", bucket, from))) return json({ error: "You do not have access to this file." }, 403);
    if (!(await authorized(env, user, "move", bucket, to))) return json({ error: "You cannot move the file there." }, 403);
    const fromObject = `aoh/${bucket}/${from}`;
    const toObject = `aoh/${bucket}/${to}`;
    const copySigned = await signR2(env, "PUT", toObject, { copySource: `/${config.bucket}/${encodeKey(fromObject)}` });
    const copy = await fetch(copySigned.url, { method: "PUT", headers: copySigned.headers });
    if (!copy.ok) return json({ error: "The file could not be moved." }, 502);
    const removeSigned = await signR2(env, "DELETE", fromObject);
    const removed = await fetch(removeSigned.url, { method: "DELETE", headers: removeSigned.headers });
    if (!removed.ok && removed.status !== 404) return json({ error: "The file was copied but the old copy could not be removed." }, 502);
    return json({ ok: true });
  }

  if (url.pathname === `${BLOB_PREFIX}list` && request.method === "GET") {
    const user = await verifyUser(request, env);
    if (!user) return json({ error: "Sign in again to list files." }, 401);
    const bucket = url.searchParams.get("bucket") || "";
    const prefix = url.searchParams.get("prefix") || "";
    if (!BUCKET_LIMITS[bucket] || !safeKey(prefix.replace(/\/$/, ""))) return json({ error: "Unknown folder." }, 400);
    const cleanPrefix = prefix.endsWith("/") ? prefix : `${prefix}/`;
    if (!(await authorized(env, user, "list", bucket, cleanPrefix))) return json({ error: "You do not have access to this folder." }, 403);
    const listSigned = await signR2(env, "GET", "", {
      query: { "list-type": "2", prefix: `aoh/${bucket}/${cleanPrefix}`, "max-keys": "1000" },
    });
    const response = await fetch(listSigned.url, { method: "GET", headers: listSigned.headers });
    if (!response.ok) return json({ error: "The folder could not be listed." }, 502);
    const xml = await response.text();
    const objects = [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].map((match) => ({
      key: decodeXml(xmlValue(match[1], "Key")).replace(`aoh/${bucket}/`, ""),
      size: Number(xmlValue(match[1], "Size")) || 0,
      lastModified: xmlValue(match[1], "LastModified"),
    }));
    return json({ objects });
  }

  const route = parseBlobPath(url.pathname);
  if (!route) return json({ error: "Not found." }, 404);
  const { bucket, key } = route;

  if (request.method === "PUT") {
    const user = await verifyUser(request, env);
    if (!user) return json({ error: "Sign in again to upload this file." }, 401);
    if (!(await authorized(env, user, "upload", bucket, key))) return json({ error: "You cannot upload this file." }, 403);
    const limit = BUCKET_LIMITS[bucket];
    const contentType = (request.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase();
    const types = ALLOWED_TYPES[bucket];
    if (types && !types.includes(contentType)) return json({ error: "This file format is not allowed here." }, 415);
    const announced = Number(request.headers.get("content-length") || 0);
    if (announced > limit) return json({ error: "This file is too large." }, 413);
    const objectKey = `aoh/${bucket}/${key}`;
    // Stream the body straight to R2 so a large resource (up to 100 MB) never
    // has to fit in the Worker's memory. R2 accepts UNSIGNED-PAYLOAD over HTTPS.
    if (announced > 0 && request.body) {
      const signed = await signR2(env, "PUT", objectKey, {
        payloadHash: "UNSIGNED-PAYLOAD",
        contentType,
      });
      // FixedLengthStream tells fetch the exact body size, so R2 receives the
      // Content-Length header it requires. The stream is never buffered here.
      const { readable, writable } = new FixedLengthStream(announced);
      let seen = 0;
      let tooLarge = false;
      const counted = request.body.pipeThrough(
        new TransformStream({
          transform(chunk, controller) {
            seen += chunk.byteLength;
            if (seen > limit) {
              tooLarge = true;
              controller.error(new Error("This file is too large."));
              return;
            }
            controller.enqueue(chunk);
          },
        }),
      );
      const forwarding = counted.pipeTo(writable).catch(() => {});
      let response;
      try {
        response = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: readable });
      } catch (error) {
        await forwarding;
        if (tooLarge) return json({ error: "This file is too large." }, 413);
        throw error;
      }
      await forwarding;
      if (!response.ok) {
        console.error("r2 put", response.status, await response.text().catch(() => ""));
        return json({ error: "The file could not be saved." }, 502);
      }
      // "b2:" is the stored-path label the database already uses for private files.
      return json({ ok: true, path: `b2:${bucket}/${key}` });
    }
    // No content-length (unusual clients): buffer with a small hard cap.
    const cap = Math.min(limit, 25 * MB);
    const body = await request.arrayBuffer();
    if (body.byteLength > cap) return json({ error: "This file is too large." }, 413);
    const signed = await signR2(env, "PUT", objectKey, {
      payloadHash: await sha256Hex(body),
      contentType,
    });
    const response = await fetch(signed.url, { method: "PUT", headers: signed.headers, body });
    if (!response.ok) {
      console.error("r2 put", response.status, await response.text().catch(() => ""));
      return json({ error: "The file could not be saved." }, 502);
    }
    return json({ ok: true, path: `b2:${bucket}/${key}` });
  }

  if (request.method === "GET") {
    const expires = Number(url.searchParams.get("exp") || 0);
    const signature = url.searchParams.get("sig") || "";
    if (!expires || expires < Math.floor(Date.now() / 1000)) return json({ error: "This link has expired." }, 401);
    const expected = await downloadToken(env, bucket, key, expires);
    if (!signature || !sameSignature(signature, expected)) return json({ error: "This link is not valid." }, 401);
    const getSigned = await signR2(env, "GET", `aoh/${bucket}/${key}`);
    const response = await fetch(getSigned.url, { method: "GET", headers: getSigned.headers });
    if (!response.ok) return json({ error: "The file is unavailable." }, response.status === 404 ? 404 : 502);
    const headers = new Headers();
    const contentType = (response.headers.get("content-type") || "application/octet-stream")
      .split(";")[0].trim().toLowerCase();
    headers.set("content-type", contentType);
    const length = response.headers.get("content-length");
    if (length) headers.set("content-length", length);
    headers.set("cache-control", "private, max-age=300");
    headers.set("x-content-type-options", "nosniff");
    headers.set("cross-origin-resource-policy", "same-site");
    // Even if a user-controlled file is served inline, it cannot run script or
    // be embedded as a first-party document.
    headers.set("content-security-policy", "default-src 'none'; sandbox");
    const wantsDownload = url.searchParams.get("download") === "1";
    if (wantsDownload || !INLINE_TYPES.has(contentType)) {
      headers.set("content-disposition", disposition(url.searchParams.get("name") || key.split("/").pop()));
    }
    return new Response(response.body, { status: 200, headers });
  }

  if (request.method === "DELETE") {
    const user = await verifyUser(request, env);
    if (!user) return json({ error: "Sign in again to delete this file." }, 401);
    if (!(await authorized(env, user, "delete", bucket, key))) return json({ error: "You cannot delete this file." }, 403);
    const deleteSigned = await signR2(env, "DELETE", `aoh/${bucket}/${key}`);
    const response = await fetch(deleteSigned.url, { method: "DELETE", headers: deleteSigned.headers });
    if (!response.ok && response.status !== 404) return json({ error: "The file could not be deleted." }, 502);
    return json({ ok: true });
  }

  return json({ error: "Method not allowed." }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Permanent redirect for old links, keeping any query string.
    const legacyTarget = LEGACY_REDIRECTS[url.pathname.replace(/\/+$/, "").toLowerCase()];
    if (legacyTarget) {
      return withHeaders(
        new Response(null, {
          status: 301,
          headers: { location: `${legacyTarget}${url.search}`, "cache-control": "public, max-age=3600" },
        }),
        url,
      );
    }

    if (url.pathname === TRANSLATE_PATH) {
      try {
        return await handleTranslate(request);
      } catch (error) {
        console.error("translate api", error);
        return json({ error: "Translation is temporarily unavailable." }, 500);
      }
    }

    if (url.pathname.startsWith(BLOB_PREFIX)) {
      try {
        return await handleBlob(request, env, url);
      } catch (error) {
        console.error("blob api", error);
        return json({ error: "File storage is temporarily unavailable." }, 500);
      }
    }

    // Assets and prerendered pages first — the platform binding is the static build.
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404 || FILE_EXT.test(url.pathname)) return withHeaders(asset, url);

    if (request.method !== "GET" && request.method !== "HEAD") return withHeaders(asset, url);

    // Unknown paths get a real 404 (no soft-404 home page), so crawlers never
    // index junk URLs as duplicates of the home page.
    const route = url.pathname === "/" ? "/" : url.pathname.replace(/\/+$/, "");
    if (route !== "/" && !PUBLIC_ROUTE.test(route)) {
      return withHeaders(
        new Response(NOT_FOUND_HTML, {
          status: 404,
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store",
            "x-robots-tag": "noindex",
          },
        }),
        url,
      );
    }

    // App route without a prerendered file: serve the SPA entry. Deliberately no
    // Accept-header gate — Facebook, LinkedIn, WhatsApp and other preview
    // crawlers send `Accept: */*` and must still receive the page.
    const shell = await env.ASSETS.fetch(
      new Request(new URL("/index.html", url), {
        method: "GET",
        headers: request.headers,
      }),
    );

    const isBlogList = route === "/blog";
    const blogMatch = route.match(/^\/blog\/(.+)$/i);
    let blogSlug = null;
    if (blogMatch) {
      try {
        blogSlug = decodeURIComponent(blogMatch[1]);
      } catch {
        blogSlug = blogMatch[1];
      }
    }

    let post = null;
    if (blogSlug) {
      const lookup = await lookupPublishedPost(env, request.url, blogSlug);
      if (lookup.checked && !lookup.post) {
        // Known blog URL with no published post: real 404, not a 200 soft 404.
        const headers = new Headers(shell.headers);
        headers.delete("content-length");
        headers.delete("etag");
        headers.set("content-type", "text/html; charset=utf-8");
        headers.set("cache-control", "no-store");
        headers.set("x-robots-tag", "noindex");
        return withHeaders(
          new Response(request.method === "HEAD" ? null : shell.body, {
            status: 404,
            statusText: "Not Found",
            headers,
          }),
          url,
        );
      }
      if (lookup.checked) post = lookup.post;
    }

    if (isBlogList || post) {
      const meta = post
        ? {
            title: `${post.title} | ${SITE_NAME}`,
            description: String(post.excerpt || "").replace(/\s+/g, " ").trim().slice(0, 160).trim() || BLOG_POST_DESCRIPTION,
            url: `${SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`,
            image: post.cover_image_url || DEFAULT_OG_IMAGE,
            imageAlt: post.title || DEFAULT_OG_IMAGE_ALT,
            type: "article",
            publishedAt: post.published_at || null,
          }
        : {
            title: BLOG_LIST_TITLE,
            description: BLOG_LIST_DESCRIPTION,
            url: `${SITE_ORIGIN}/blog`,
            image: DEFAULT_OG_IMAGE,
            imageAlt: DEFAULT_OG_IMAGE_ALT,
            type: "website",
          };
      const html = injectBlogHead(await shell.text(), meta);
      return shellHtmlResponse(shell, html, request, url);
    }

    return withHeaders(shell, url);
  },
};
