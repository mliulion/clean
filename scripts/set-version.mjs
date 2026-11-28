#!/usr/bin/env node
// Fija la versión de la app (package.json) y la fecha de creación (version.js).
// Uso: npm run set-version -- 0.2.0
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = path.join(root, "package.json");
const versionPath = path.join(root, "version.js");

// semver 2.0.0: MAJOR.MINOR.PATCH[-prerelease][+build]
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const target = process.argv[2];

if (!target) {
  console.error(`Uso: npm run set-version -- <semver>\nVersión actual: ${pkg.version}`);
  process.exit(1);
}

if (!SEMVER.test(target)) {
  console.error(`"${target}" no es una versión semver válida (ej: 0.2.0, 1.0.0-rc.1)`);
  process.exit(1);
}

// npm version actualiza package.json y package-lock.json sin commit ni tag.
execFileSync(
  process.platform === "win32" ? "npm.cmd" : "npm",
  ["version", target, "--no-git-tag-version", "--allow-same-version"],
  { cwd: root, stdio: "inherit" }
);

const pad = (n) => String(n).padStart(2, "0");
const now = new Date();
const timestamp =
  `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
  `_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;

const content = `// Archivo generado por scripts/set-version.mjs — no editar a mano.
// timestamp: momento en que se creó esta versión (UTC, AAAAMMDD_HHMMSS).
window.CLEAN_VERSION = { version: "${target}", timestamp: "${timestamp}" };
`;

writeFileSync(versionPath, content);
console.log(`version.js -> ${target} ${timestamp}`);
