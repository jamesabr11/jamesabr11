// Generates a GitHub-style contribution calendar SVG from the real contribution
// calendar of a user (GitHub GraphQL API). Never writes placeholder data: if the
// data cannot be fetched or is malformed, the script exits non-zero and leaves
// the existing file untouched.
//
// Usage: GITHUB_TOKEN=... node scripts/generate-contribution-graph.mjs [login] [outFile]

import { writeFile } from "node:fs/promises";

const login = process.argv[2] || process.env.PROFILE_USERNAME || "jamesabr11";
const outFile = process.argv[3] || "assets/profile-cards/contribution-graph.dark.svg";
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;

if (!token) {
  console.error("GITHUB_TOKEN (or GH_TOKEN) is required to read contribution data.");
  process.exit(1);
}

const QUERY = `
query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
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
    "User-Agent": "profile-contribution-graph",
  },
  body: JSON.stringify({ query: QUERY, variables: { login } }),
});

if (!response.ok) {
  console.error(`GitHub API request failed: HTTP ${response.status}`);
  process.exit(1);
}

const payload = await response.json();
if (payload.errors || !payload.data?.user) {
  console.error("GitHub API returned no contribution data:", JSON.stringify(payload.errors ?? "user not found"));
  process.exit(1);
}

const calendar = payload.data.user.contributionsCollection.contributionCalendar;
const weeks = calendar.weeks;
const total = calendar.totalContributions;

if (!Array.isArray(weeks) || weeks.length === 0 || typeof total !== "number") {
  console.error("Contribution calendar is empty or malformed; refusing to write a graph.");
  process.exit(1);
}

// Layout (px). Cells are 11px with a 3px gap, matching GitHub's calendar.
const CELL = 11;
const GAP = 3;
const PITCH = CELL + GAP;
const LEFT = 52;      // room for weekday labels
const TOP = 88;       // room for title and month labels
const PAD = 24;
const width = LEFT + weeks.length * PITCH - GAP + PAD;
const gridBottom = TOP + 7 * PITCH - GAP;
const legendY = gridBottom + 30;
const height = legendY + 14 + PAD - 4;

// Theme: GITSKINS navy background with blue intensity levels.
const COLORS = {
  bg: "#0d1117",
  border: "#3d444d",
  text: "#f0f6fc",
  muted: "#9198a1",
  NONE: "#161b22",
  FIRST_QUARTILE: "#13345e",
  SECOND_QUARTILE: "#1f5fa8",
  THIRD_QUARTILE: "#4493f8",
  FOURTH_QUARTILE: "#70b7ff",
};
const LEVEL_ORDER = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];

const esc = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_LABELS = [
  { row: 1, label: "Mon" },
  { row: 3, label: "Wed" },
  { row: 5, label: "Fri" },
];

const cells = [];
const monthLabels = [];
let lastMonth = -1;

weeks.forEach((week, col) => {
  const x = LEFT + col * PITCH;
  for (const day of week.contributionDays) {
    const date = new Date(`${day.date}T00:00:00Z`);
    const row = date.getUTCDay();
    const y = TOP + row * PITCH;
    const level = COLORS[day.contributionLevel] ? day.contributionLevel : "NONE";
    const count = Number(day.contributionCount) || 0;
    cells.push(
      `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${COLORS[level]}"/>`,
    );
    if (row === 0 && date.getUTCMonth() !== lastMonth && date.getUTCDate() <= 7) {
      lastMonth = date.getUTCMonth();
      monthLabels.push(`<text x="${x}" y="${TOP - 12}" class="m">${MONTHS[lastMonth]}</text>`);
    }
  }
});

const dayLabels = DAY_LABELS.map(
  ({ row, label }) =>
    `<text x="${PAD}" y="${TOP + row * PITCH + CELL - 1}" class="d">${label}</text>`,
).join("");

// Legend, right-aligned: "Less" [5 levels] "More".
const moreX = width - PAD - 26;
const squaresX = moreX - 8 - (LEVEL_ORDER.length * PITCH - GAP);
const legendSquares = LEVEL_ORDER.map(
  (level, i) =>
    `<rect x="${squaresX + i * PITCH}" y="${legendY - CELL + 2}" width="${CELL}" height="${CELL}" rx="2" fill="${COLORS[level]}"/>`,
).join("");

const plural = total === 1 ? "" : "s";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(
  `${total} contributions by ${login} in the past year`,
)}">
<title>GitHub contribution calendar for ${esc(login)}</title>
<desc>${esc(`${total} contribution${plural} by ${login} in the past year.`)}</desc>
<style>
  * {cursor: default; pointer-events: none;}
  .t{font:600 16px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:${COLORS.text}}
  .s{font:400 12px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:${COLORS.muted}}
  .m,.d,.l{font:400 10px -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;fill:${COLORS.muted}}
</style>
<defs><radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="${width}" cy="0" r="460"><stop offset="0" stop-color="#4493f8" stop-opacity="0.06"/><stop offset="1" stop-color="#4493f8" stop-opacity="0"/></radialGradient></defs>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${COLORS.bg}" stroke="${COLORS.border}"/>
<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="url(#glow)"/>
<text x="${PAD}" y="34" class="t">${total.toLocaleString("en-US")} contribution${plural} in the past year</text>
<text x="${PAD}" y="56" class="s">@${esc(login)} · GitHub contribution activity</text>
${monthLabels.join("\n")}
${dayLabels}
${cells.join("\n")}
<text x="${squaresX - 6}" y="${legendY + 4}" class="l" text-anchor="end">Less</text>
${legendSquares}
<text x="${moreX}" y="${legendY + 4}" class="l">More</text>
</svg>
`;

await writeFile(outFile, svg);
console.log(`Wrote ${outFile}: ${total} contributions across ${weeks.length} weeks.`);
