// Rewrite named `lucide-react` imports to direct icon-module imports.
//
// `lucide-react`'s barrel file statically re-exports every icon (about 1,700
// modules). A production build otherwise transforms all of them even when the
// app uses only a few hundred, which raises build memory above what the hosted
// site builder allows. This keeps the same named imports in source code and
// resolves each used icon straight to its module instead.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const IMPORT_RE = /import\s+(type\s+)?\{([^}]+)\}\s+from\s+(["'])lucide-react\3\s*;?/g;

function readIconMap() {
  const map = new Map();
  let barrel = "";
  try {
    const pkgDir = path.dirname(require.resolve("lucide-react/package.json"));
    barrel = fs.readFileSync(path.join(pkgDir, "dist/esm/lucide-react.js"), "utf8");
  } catch {
    try {
      barrel = fs.readFileSync(path.resolve("node_modules/lucide-react/dist/esm/lucide-react.js"), "utf8");
    } catch {
      return map;
    }
  }
  for (const match of barrel.matchAll(/export\s*\{([^}]+)\}\s*from\s*['"]\.\/icons\/([^'"]+)['"]/g)) {
    for (const part of match[1].split(",")) {
      const alias = part.trim().match(/^default as (\w+)/);
      if (alias) map.set(alias[1], match[2].replace(/\.js$/, ""));
    }
  }
  return map;
}

export function lucideDeepImports() {
  const iconMap = readIconMap();
  return {
    name: "aoh-lucide-deep-imports",
    enforce: "pre",
    transform(code, id) {
      if (!iconMap.size || !/\/src\/.+\.(?:[cm]?[jt]sx?)$/.test(id) || !code.includes("lucide-react")) return null;
      let changed = false;
      const next = code.replace(IMPORT_RE, (whole, typeOnly, specifiers) => {
        const types = [];
        const deep = [];
        const fallback = [];
        for (const raw of specifiers.split(",")) {
          const part = raw.trim();
          if (!part) continue;
          const isType = !!typeOnly || /^type\s+/.test(part);
          const clean = part.replace(/^type\s+/, "").trim();
          const parsed = clean.match(/^(\w+)\s+as\s+(\w+)$/);
          const imported = parsed ? parsed[1] : clean;
          const local = parsed ? parsed[2] : clean;
          if (!/^\w+$/.test(imported) || !/^\w+$/.test(local)) {
            fallback.push(part);
            continue;
          }
          if (isType || imported === "LucideIcon" || !iconMap.has(imported)) {
            types.push(imported === local ? imported : `${imported} as ${local}`);
            continue;
          }
          deep.push(`import ${local} from "lucide-react/dist/esm/icons/${iconMap.get(imported)}.js";`);
        }
        if (!deep.length) return whole;
        changed = true;
        const parts = [];
        if (types.length) parts.push(`import type { ${types.join(", ")} } from "lucide-react";`);
        if (fallback.length) parts.push(`import { ${fallback.join(", ")} } from "lucide-react";`);
        parts.push(...deep);
        return parts.join("\n");
      });
      return changed ? { code: next, map: null } : null;
    },
  };
}
