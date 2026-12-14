// The shadcn registry (registry.json) against the component's files, so a
// file added to registry/filter-bar, or a new import, can't ship a broken
// install: every file is in exactly one item, lands where its relative
// imports expect it, and everything it imports comes with the install.

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import registry from "@/registry.json";
import pkg from "@/package.json";

const root = path.resolve(__dirname, "..");
const SOURCE = "registry/filter-bar";
const LIVE = "https://filters.alexandroff.design/r";

type Item = (typeof registry.items)[number];

const byName = Object.fromEntries(registry.items.map((item) => [item.name, item])) as Record<string, Item>;
const main = byName["filter-bar"];
const tanstack = byName["filter-bar-tanstack"];

function walk(dir: string): string[] {
  return fs
    .readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? walk(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]));
}

const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

/** Every module a file imports or re-exports from. */
function importsOf(code: string): string[] {
  // Only names, braces, commas and `* as` between the keyword and `from`, so
  // code or comments that happen to say `from "…"` don't count.
  return [...code.matchAll(/(?:^|\n)[ \t]*(?:import|export)\s+[\w$*{},\s]*?\s*from\s+["']([^"']+)["']/g)].map((m) => m[1]);
}

/** The npm package an import names: "motion/react" → "motion", "@base-ui/react/popover" → "@base-ui/react". */
function packageOf(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

/** "motion@^15.0.2" → "motion". */
const dependencyName = (dependency: string) => dependency.replace(/(?!^)@.*$/, "");

describe("registry.json", () => {
  it("has the two items: the bar, and the TanStack adapter on its own", () => {
    expect(registry.items.map((item) => item.name)).toEqual(["filter-bar", "filter-bar-tanstack"]);
  });

  it("lists every file of the component once, the adapter only in its own item", () => {
    const listed = registry.items.flatMap((item) => item.files.map((file) => file.path));
    expect([...listed].sort()).toEqual(walk(SOURCE).sort());
    expect(new Set(listed).size).toBe(listed.length);
    for (const file of main.files) expect(file.path).not.toContain("/adapters/");
    expect(tanstack.files.map((file) => file.path)).toEqual([`${SOURCE}/adapters/tanstack.ts`]);
  });

  it("installs each file at components/filter-bar, keeping the folders, so relative imports still work", () => {
    for (const item of registry.items) {
      for (const file of item.files) {
        expect(file.target).toBe(file.path.replace(/^registry\//, "components/"));
      }
    }
  });

  it("transforms the client files (aliases, icons) and copies the plain ones as written, header comments included", () => {
    // shadcn strips the comments at the top of every file it transforms. The
    // plain .ts files have no aliases to rewrite, so they go in untouched.
    for (const item of registry.items) {
      for (const file of item.files) {
        const client = read(file.path).startsWith('"use client"');
        const aliased = importsOf(read(file.path)).some((specifier) => specifier.startsWith("@/"));
        expect(file.type, file.path).toBe(client ? "registry:component" : "registry:file");
        if (aliased) expect(client, `${file.path} imports an alias, so it must be transformed`).toBe(true);
      }
    }
  });

  it("brings everything the files import: relative files, shadcn parts and npm packages", () => {
    const installed = (item: Item) => new Set([...main.files, ...item.files].map((file) => file.path));
    const aliases: Record<string, string> = { "@/lib/utils": "utils", "@/components/ui/calendar": "calendar" };
    const declared: Record<string, string> = pkg.dependencies;

    for (const item of registry.items) {
      const files = installed(item);
      const npm = new Set([...(main.dependencies ?? []), ...(item.dependencies ?? [])].map(dependencyName));
      const shadcn = new Set([...(main.registryDependencies ?? []), ...(item.registryDependencies ?? [])]);

      for (const file of item.files) {
        for (const specifier of importsOf(read(file.path))) {
          if (specifier.startsWith(".")) {
            const base = path.posix.join(path.posix.dirname(file.path), specifier);
            const found = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((candidate) => files.has(candidate));
            expect(found, `${file.path} imports ${specifier}`).toBeDefined();
          } else if (specifier.startsWith("@/")) {
            expect(aliases[specifier], `${file.path} imports ${specifier}, which no registry dependency provides`).toBeDefined();
            expect(shadcn.has(aliases[specifier]), `${item.name} needs "${aliases[specifier]}"`).toBe(true);
          } else if (specifier !== "react") {
            const name = packageOf(specifier);
            expect(npm.has(name), `${file.path} imports ${name}, missing from ${item.name}'s dependencies`).toBe(true);
            expect(declared[name], `${name} isn't a dependency of this repo`).toBeDefined();
          }
        }
      }
    }
  });

  it("names the live site, with the adapter depending on the bar by its full address", () => {
    expect(tanstack.registryDependencies).toEqual([`${LIVE}/filter-bar.json`]);
    expect(main.docs).toContain(`${LIVE}/filter-bar-tanstack.json`);
    expect(main.docs).toContain("Tailwind CSS v4");
  });
});
