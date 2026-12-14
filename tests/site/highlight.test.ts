import { describe, expect, it } from "vitest";
import { codegen, THEME_PRESETS } from "@/demo/config";
import { tokenize, type CodeLanguage, type Token } from "@/demo/site/highlight";

const join = (tokens: Token[]) => tokens.map((token) => token.text).join("");
const kinds = (tokens: Token[]) => Object.fromEntries(tokens.filter((token) => token.text.trim()).map((token) => [token.text.trim(), token.kind]));

const SAMPLES: [CodeLanguage, string][] = [
  ["tsx", 'import { FilterBar } from "@/components/filter-bar";\n\n// Deals\nexport function Deals() {\n  return <FilterBar fields={fields} rows={rows} maxVisibleChips={6} />;\n}'],
  ["tsx", "const a = `x ${y}`; /* open comment"],
  ["tsx", "'unterminated\nnext line"],
  ["tsx", "a ≠ b — “quotes” 😀"],
  ["css", ':root {\n  --filter-bar-accent: #6b4fd8;\n  --filter-bar-font: var(--font-geist, "Geist"), system-ui;\n}\n@media (max-width: 639.98px) { a { inset: 8px 0; } }'],
  ["css", "/* never closed"],
  ["bash", "$ pnpm dlx shadcn@latest add https://example.com/r/filter-bar.json # add it\nnpm i && echo 'done'"],
  ["text", "plain words { } // not a comment"],
];

describe("tokenize", () => {
  it("gives back every character, in order", () => {
    for (const [language, code] of SAMPLES) expect(join(tokenize(code, language)), code).toBe(code);
  });

  it("gives back the generated code exactly", () => {
    for (const preset of Object.values(THEME_PRESETS)) {
      const code = codegen(preset);
      for (const part of [code.props, code.classNames, code.presets]) if (part) expect(join(tokenize(part, "tsx"))).toBe(part);
      expect(join(tokenize(code.css, "css"))).toBe(code.css);
    }
  });

  it("joins neighbours of one kind", () => {
    for (const [language, code] of SAMPLES) {
      const tokens = tokenize(code, language);
      tokens.slice(1).forEach((token, i) => expect(token.kind).not.toBe(tokens[i].kind));
    }
  });

  it("is empty for empty code", () => {
    expect(tokenize("", "tsx")).toEqual([]);
    expect(tokenize("", "text")).toEqual([]);
  });

  it("sorts TSX", () => {
    const sorted = kinds(tokenize('import { a } from "b"; // c\nconst n = 42;', "tsx"));
    expect(sorted).toMatchObject({ import: "keyword", '"b"': "string", "// c": "comment", const: "keyword", "42": "string" });
    expect(tokenize("FilterBar", "tsx")).toEqual([{ kind: "plain", text: "FilterBar" }]);
  });

  it("sorts CSS", () => {
    const tokens = tokenize('@media (hover: hover) { a { color: var(--x, "y"); } } /* z */', "css");
    const sorted = kinds(tokens);
    expect(sorted["@media"]).toBe("keyword");
    expect(sorted["/* z */"]).toBe("comment");
    expect(sorted['"y"']).toBe("string");
    expect(tokens.find((token) => token.text.includes("--x"))?.kind).toBe("plain");
  });

  it("sorts shell commands", () => {
    const tokens = tokenize("$ pnpm add x # note", "bash");
    expect(tokens[0]).toEqual({ kind: "punctuation", text: "$" });
    expect(tokens.find((token) => token.text === "pnpm")?.kind).toBe("keyword");
    expect(tokens.at(-1)).toEqual({ kind: "comment", text: "# note" });
  });

  it("leaves text alone", () => {
    expect(tokenize("a // b", "text")).toEqual([{ kind: "plain", text: "a // b" }]);
  });
});
