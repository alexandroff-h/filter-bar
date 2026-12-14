// The site's code samples (demo/site/snippets.ts) against the real API: every
// name a sample imports from the filter bar is one of its exports (types
// included), and every prop a sample puts on <FilterBar> is on FilterBarProps.
// Read with the TypeScript compiler, so a renamed export or prop fails here
// instead of on the page.

import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { CODE_SNIPPETS, IMPORT_PATH, INSTALL, PROMPT } from "@/demo/site/snippets";
import { SITE } from "@/demo/site/constants";

const root = path.resolve(__dirname, "..");

/** Where each import path the samples use lives in this repo (the shadcn CLI installs registry/filter-bar as components/filter-bar). */
const MODULES: Record<string, string> = {
  [IMPORT_PATH]: "registry/filter-bar/index.ts",
  [`${IMPORT_PATH}/adapters/tanstack`]: "registry/filter-bar/adapters/tanstack.ts",
};

const program = ts.createProgram(
  [...Object.values(MODULES), "registry/filter-bar/filter-bar.tsx"].map((file) => path.join(root, file)),
  {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    strict: true,
    skipLibCheck: true,
    noEmit: true,
    baseUrl: root,
    paths: { "@/*": ["./*"] },
  },
);
const checker = program.getTypeChecker();

function moduleSymbol(file: string): ts.Symbol {
  const source = program.getSourceFile(path.join(root, file));
  if (!source) throw new Error(`Not in the program: ${file}`);
  const symbol = checker.getSymbolAtLocation(source);
  if (!symbol) throw new Error(`No module symbol for ${file}`);
  return symbol;
}

/** Every name a module exports, values and types. */
function exportsOf(file: string): Set<string> {
  return new Set(checker.getExportsOfModule(moduleSymbol(file)).map((symbol) => symbol.getName()));
}

/** The props <FilterBar> takes, from the FilterBarProps type. */
function filterBarProps(): Set<string> {
  const symbol = checker.getExportsOfModule(moduleSymbol("registry/filter-bar/filter-bar.tsx")).find((s) => s.getName() === "FilterBarProps");
  if (!symbol) throw new Error("FilterBarProps is not exported");
  const type = checker.getDeclaredTypeOfSymbol(symbol);
  return new Set(type.getProperties().map((p) => p.getName()));
}

type Parsed = { imports: { from: string; names: string[] }[]; filterBarProps: string[] };

function parse(code: string): Parsed {
  const source = ts.createSourceFile("snippet.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const parsed: Parsed = { imports: [], filterBarProps: [] };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const bindings = node.importClause?.namedBindings;
      const names = bindings && ts.isNamedImports(bindings) ? bindings.elements.map((el) => (el.propertyName ?? el.name).text) : [];
      parsed.imports.push({ from: node.moduleSpecifier.text, names });
    }
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(source) === "FilterBar") {
      for (const attr of node.attributes.properties) {
        if (ts.isJsxAttribute(attr)) parsed.filterBarProps.push(attr.name.getText(source));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return parsed;
}

describe("site code samples", () => {
  const props = filterBarProps();
  const exported = Object.fromEntries(Object.entries(MODULES).map(([from, file]) => [from, exportsOf(file)]));

  it("reads the real API", () => {
    // A sanity check on the reader itself: types and values both show up.
    expect(exported[IMPORT_PATH].has("FilterBar")).toBe(true);
    expect(exported[IMPORT_PATH].has("Filter")).toBe(true);
    expect(exported[IMPORT_PATH].has("applyFilters")).toBe(true);
    expect(props.has("fields")).toBe(true);
    expect(props.has("nope")).toBe(false);
  });

  for (const [name, code] of Object.entries(CODE_SNIPPETS)) {
    describe(name, () => {
      const parsed = parse(code);

      it("parses as TSX", () => {
        const source = ts.createSourceFile("snippet.tsx", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
        const diagnostics = (source as unknown as { parseDiagnostics: ts.Diagnostic[] }).parseDiagnostics;
        expect(diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"))).toEqual([]);
      });

      it("imports only what the filter bar exports", () => {
        const fromBar = parsed.imports.filter((imp) => imp.from.startsWith(IMPORT_PATH));
        expect(fromBar.length).toBeGreaterThan(0);
        for (const imp of fromBar) {
          expect(Object.keys(MODULES), `unknown import path ${imp.from}`).toContain(imp.from);
          for (const imported of imp.names) {
            expect(exported[imp.from].has(imported), `${imported} is not exported from ${imp.from}`).toBe(true);
          }
        }
      });

      it("passes only props FilterBar takes", () => {
        for (const prop of parsed.filterBarProps) {
          expect(props.has(prop), `<FilterBar ${prop}> is not on FilterBarProps`).toBe(true);
        }
      });
    });
  }

  it("shows <FilterBar> in every sample but the API route", () => {
    for (const [name, code] of Object.entries(CODE_SNIPPETS)) {
      if (name === "SERVER_ROUTE") continue;
      expect(parse(code).filterBarProps, name).toContain("fields");
    }
  });
});

describe("install commands", () => {
  it("run the shadcn CLI on the registry item, through each package manager", () => {
    expect(INSTALL).toEqual({
      npm: `npx shadcn@latest add ${SITE.registryItem}`,
      pnpm: `pnpm dlx shadcn@latest add ${SITE.registryItem}`,
      yarn: `yarn dlx shadcn@latest add ${SITE.registryItem}`,
      bun: `bunx --bun shadcn@latest add ${SITE.registryItem}`,
    });
  });

  it("gives an AI tool the site and the command in one sentence", () => {
    expect(PROMPT).toContain(SITE.url);
    expect(PROMPT).toContain(INSTALL.npm);
    expect(PROMPT.match(/[.!?](\s|$)/g)).toHaveLength(1);
  });
});
