// Generates a dashboard-style "Programming Languages" SVG from real language
// statistics of a user's public, owned repositories (GitHub GraphQL API).
// Percentages are computed from the byte counts GitHub reports; nothing is
// fabricated. If the data cannot be fetched, the script exits non-zero and the
// existing file is left untouched. Logos come from scripts/data/language-icons.json
// (Simple Icons path data); languages without a logo show a colour dot instead.
//
// Usage: GITHUB_TOKEN=... node scripts/generate-languages-card.mjs [login] [outFile]

import { readFile, writeFile } from "node:fs/promises";

const login = process.argv[2] || "jamesabr11";
const outFile = process.argv[3] || "assets/profile-cards/languages-dashboard.dark.svg";
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const MAX_ROWS = 7;

if (!token) {
  console.error("GITHUB_TOKEN (or GH_TOKEN) is required to read language statistics.");
  process.exit(1);
}

const QUERY = `
query ($login: String!) {
  user(login: $login) {
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false, first: 100) {
      nodes {
        languages(first: 30, orderBy: {field: SIZE, direction: DESC}) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: `bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "profile-languages-card",
  },
  body: JSON.stringify({ query: QUERY, variables: { login } }),
});
if (!response.ok) {
  console.error(`GitHub API request failed: HTTP ${response.status}`);
  process.exit(1);
}
const payload = await response.json();
const repos = payload.data?.user?.repositories?.nodes;
if (payload.errors || !Array.isArray(repos)) {
  console.error("GitHub API returned no repository data:", JSON.stringify(payload.errors ?? "user not found"));
  process.exit(1);
}

// Aggregate bytes per language across all repositories.
const bytes = new Map();
const colors = new Map();
for (const repo of repos) {
  for (const edge of repo.languages.edges) {
    const name = edge.node.name;
    bytes.set(name, (bytes.get(name) ?? 0) + edge.size);
    if (!colors.has(name)) colors.set(name, edge.node.color ?? "#6aa9e8");
  }
}
const totalBytes = [...bytes.values()].reduce((sum, v) => sum + v, 0);
if (totalBytes === 0) {
  console.error("No language statistics found; refusing to write a languages card.");
  process.exit(1);
}

const sorted = [...bytes.entries()].sort((a, b) => b[1] - a[1]);
let rows = sorted.slice(0, MAX_ROWS).map(([name, size]) => ({ name, size }));
const rest = sorted.slice(MAX_ROWS).reduce((sum, [, size]) => sum + size, 0);
if (rest > 0) rows.push({ name: "Other", size: rest, other: true });
rows = rows.map((row) => ({ ...row, pct: (100 * row.size) / totalBytes }));

const icons = JSON.parse(await readFile(new URL("./data/language-icons.json", import.meta.url), "utf8"));
const repoCount = repos.length;

// Layout (px), matched to the contribution graph width.
const W = 815;
const PAD = 24;
const HEADER = 100;
const ROW = 50;
const FOOTER = 44;
const H = HEADER + rows.length * ROW + FOOTER;
const TRACK_X = 68;
const TRACK_W = W - PAD - TRACK_X;

const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmtPct = (p) => (p < 0.1 ? "<0.1%" : `${p.toFixed(1)}%`);
const today = new Date().toISOString().slice(0, 10);

const rowSvg = rows.map((row, i) => {
  const y = HEADER + i * ROW;
  const icon = icons[row.name];
  const barW = Math.max(2, (row.pct / 100) * TRACK_W);
  const tileX = PAD;
  const tileY = y + 6;
  const glyph = icon
    ? `<g transform="translate(${tileX + 4} ${tileY + 4}) scale(0.8333)"><path fill="#4493f8" d="${icon.d}"/></g>`
    : `<circle cx="${tileX + 14}" cy="${tileY + 14}" r="5" fill="#4493f8"/>`;
  return `
  <g>
    <rect x="${tileX}" y="${tileY}" width="28" height="28" rx="8" fill="#161b22" stroke="#3d444d"/>
    ${glyph}
    <text x="${TRACK_X}" y="${y + 20}" class="n">${esc(row.name)}</text>
    <text x="${W - PAD}" y="${y + 20}" class="p" text-anchor="end">${fmtPct(row.pct)}</text>
    <rect x="${TRACK_X}" y="${y + 28}" width="${TRACK_W}" height="6" rx="3" fill="#262c34"/>
    <rect x="${TRACK_X}" y="${y + 28}" width="${barW.toFixed(2)}" height="6" rx="3" fill="url(#bar)"/>
  </g>`;
}).join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(
  `Programming languages across ${repoCount} public repositories for ${login}`,
)}">
<title>Programming languages</title>
<desc>${esc(`Share of code by language across ${repoCount} public repositories for ${login}, from GitHub language statistics.`)}</desc>
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0d1117"/>
    <stop offset="1" stop-color="#0d1117"/>
  </linearGradient>
  <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#0f8ef1"/>
    <stop offset="1" stop-color="#70b7ff"/>
  </linearGradient>
  <radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${W}" cy="0" r="460"><stop offset="0" stop-color="#4493f8" stop-opacity="0.06"/><stop offset="1" stop-color="#4493f8" stop-opacity="0"/></radialGradient>
</defs>
<style>
  * {cursor: default; pointer-events: none;}
  .k{font:600 11px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;letter-spacing:2px;fill:#4493f8}
  .t{font:600 18px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#f0f6fc}
  .s{font:400 12px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#9198a1}
  .n{font:600 14px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#f0f6fc}
  .p{font:600 14px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#70b7ff;font-variant-numeric:tabular-nums}
  .f{font:400 11px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:#9198a1}
</style>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="url(#bg)" stroke="#3d444d"/>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="url(#glow)"/>
<text x="${PAD}" y="34" class="k">PROGRAMMING LANGUAGES</text>
<text x="${PAD}" y="62" class="t">Language share across ${repoCount} public repositor${repoCount === 1 ? "y" : "ies"}</text>
<text x="${PAD}" y="82" class="s">@${esc(login)} · measured from GitHub language statistics</text>
<line x1="${PAD}" y1="${HEADER - 8}" x2="${W - PAD}" y2="${HEADER - 8}" stroke="#262c34"/>
${rowSvg}
<text x="${PAD}" y="${H - 18}" class="f">Percentages are shares of code bytes reported by GitHub. Updated ${today}.</text>
</svg>
`;

await writeFile(outFile, svg);
console.log(`Wrote ${outFile}: ${rows.length} rows from ${repoCount} repositories.`);
