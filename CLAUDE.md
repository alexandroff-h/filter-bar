# Filter bar: project rules

Read `PLAN.md` first. It is the spec and the build order. Work one phase at a time.

## Roles

- Harry is the art director and owner. He does not write code. He reviews, decides, and dials feel values.
- You build. Explain decisions in plain words, not jargon.

## Hard rules

- Stop at every **CHECKPOINT** in PLAN.md. Show Harry what to look at (URL, steps to try), list open questions, and wait for his go.
- Never make the GitHub repo public, deploy to production, publish to npm or a registry, or post anything. Harry owns publication. Local commits and preview deploys are fine.
- Every value that must *feel* right (duration, spring, offset, opacity, blur, stagger) goes through DialKit, per the global rule in `~/.claude/CLAUDE.md`. Group dials under one panel per part: `Chip`, `Suggestions`, `Menus`, `Table`.
- When Harry says a value is dialed in, inline the literal and remove the dial.
- Out of scope is out of scope. If something outside v1 seems needed, add it to the "Later" list at the end of PLAN.md and keep going.
- Keep the core free of any table library. Only `adapters/` may import TanStack Table.
- No new dependencies beyond the stack in PLAN.md without saying why.

## Quality bar

The repo and demo are public proof of craft. A visible bug costs more than a missing feature. Prefer fewer things done perfectly.

Before you say a phase is done: typecheck passes, tests pass, no console errors or warnings, keyboard flow works for what the phase added.
