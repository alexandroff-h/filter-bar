// The site's fixed facts. Set github to null to hide every link to the repo
// (nav, hero, footer).

export const SITE = {
  url: "https://filters.alexandroff.design",
  registryItem: "https://filters.alexandroff.design/r/filter-bar.json",
  github: "https://github.com/alexandroff-h/filter-bar" as string | null,
  author: "Harry Alexandroff",
  authorUrl: "https://alexandroff.design",
} as const;
