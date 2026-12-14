// A tiny syntax colourer for the site's code blocks: enough for TSX, CSS and
// shell commands, no dependency. It only sorts text into a few kinds; the
// code block colours them quietly (comments and punctuation muted, strings
// and keywords tinted). Every character of the input comes back, in order.

export type CodeLanguage = "tsx" | "css" | "bash" | "text";
export type TokenKind = "plain" | "comment" | "string" | "keyword" | "punctuation";
export type Token = { kind: TokenKind; text: string };

const TS_KEYWORDS = new Set(
  "import export from as const let var function return type interface extends implements new await async if else for of in while true false null undefined default typeof keyof satisfies class".split(" "),
);
const BASH_COMMANDS = new Set("npm npx pnpm yarn bun bunx".split(" "));

type Rule = [TokenKind | ((text: string) => TokenKind), RegExp];

const RULES: Record<Exclude<CodeLanguage, "text">, Rule[]> = {
  tsx: [
    ["comment", /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/y],
    ["string", /"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`(?:[^`\\]|\\[\s\S])*`?/y],
    [(word) => (TS_KEYWORDS.has(word) ? "keyword" : "plain"), /[A-Za-z_$][\w$]*/y],
    ["string", /\d[\d_]*(?:\.\d+)?/y],
    ["punctuation", /[{}()[\]<>/=;:,.?!&|+*%-]+/y],
    ["plain", /\s+|./y],
  ],
  css: [
    ["comment", /\/\*[\s\S]*?(?:\*\/|$)/y],
    ["string", /"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?/y],
    ["keyword", /@[\w-]+/y],
    ["plain", /--[\w-]+|[A-Za-z_][\w-]*|#[0-9a-fA-F]{3,8}\b/y],
    ["string", /-?\d*\.?\d+(?:px|em|rem|%|ms|s|deg)?/y],
    ["punctuation", /[{}()[\]:;,>=*+~]+/y],
    ["plain", /\s+|./y],
  ],
  bash: [
    ["comment", /#[^\n]*/y],
    ["string", /"(?:[^"\\\n]|\\.)*"?|'[^'\n]*'?/y],
    ["punctuation", /^\$(?= )|&&|\|\|?|;/my],
    [(word) => (BASH_COMMANDS.has(word) ? "keyword" : "plain"), /[A-Za-z_][\w-]*/y],
    ["plain", /\s+|./y],
  ],
};

/** The code as tokens. Neighbouring tokens of one kind are joined. */
export function tokenize(code: string, language: CodeLanguage): Token[] {
  if (language === "text") return code ? [{ kind: "plain", text: code }] : [];
  const rules = RULES[language];
  const tokens: Token[] = [];
  let at = 0;
  while (at < code.length) {
    for (const [kind, pattern] of rules) {
      pattern.lastIndex = at;
      const match = pattern.exec(code);
      if (!match || match[0] === "") continue;
      const text = match[0];
      const type = typeof kind === "function" ? kind(text) : kind;
      const last = tokens[tokens.length - 1];
      if (last?.kind === type) last.text += text;
      else tokens.push({ kind: type, text });
      at += text.length;
      break;
    }
  }
  return tokens;
}
