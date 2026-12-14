// Builds the shadcn registry (registry.json) into public/r, the JSON files the
// install command downloads.
//
//   pnpm registry:build                                     the live site's URL
//   REGISTRY_URL=http://localhost:4100/r REGISTRY_OUT=/tmp/r pnpm registry:build
//                                                           a local test, built outside the repo
//
// registry.json names the live URL (the TanStack item depends on the main item
// by its full address). REGISTRY_URL swaps it for another one in a temporary
// copy, so a fresh project can install from a local server. Commit public/r
// built with the live URL.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const LIVE = "https://filters.alexandroff.design/r";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = (process.env.REGISTRY_URL || LIVE).replace(/\/+$/, "");
const shadcn = path.join(root, "node_modules", ".bin", "shadcn");
// A local test builds into its own folder, so public/r always holds the live build.
const output = process.env.REGISTRY_OUT ? path.resolve(process.env.REGISTRY_OUT) : path.join(root, "public", "r");

let registry = path.join(root, "registry.json");
let temp = null;
if (base !== LIVE) {
  temp = mkdtempSync(path.join(tmpdir(), "filter-bar-registry-"));
  const copy = path.join(temp, "registry.json");
  writeFileSync(copy, readFileSync(registry, "utf8").replaceAll(LIVE, base));
  registry = copy;
}

try {
  // Start clean, so a renamed or removed item never lingers in public/r.
  rmSync(output, { recursive: true, force: true });
  execFileSync(shadcn, ["build", registry, "--output", output, "--cwd", root], { stdio: "inherit" });
  const shown = output.startsWith(root + path.sep) ? path.relative(root, output) : output;
  console.log(`Registry built into ${shown} for ${base}`);
} finally {
  if (temp) rmSync(temp, { recursive: true, force: true });
}
