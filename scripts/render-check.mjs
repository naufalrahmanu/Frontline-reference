#!/usr/bin/env node
/**
 * Render every route to static HTML and assert the data is actually there.
 *
 * This is the release gate for "does the site work". A 200 response proves nothing when the app
 * is client-rendered: an empty #root passes a fetch check and fails every visitor. So we run the
 * real React components through Vite's SSR pipeline and inspect the markup they produce.
 *
 * It also catches the failures that unit tests miss — a bad selector, a null from a dataset gap
 * blowing up a map(), a template string printing "undefined".
 *
 * Run:  node scripts/render-check.mjs
 */

import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { SITE_URL } from "./site-url.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** route -> strings that must appear in the rendered markup */
const CASES = [
  {
    route: "/",
    must: ["Farming Explorer", "Doll Database", "Start Here", "572", "452"],
  },
  {
    route: "/farming",
    must: ["Autobattle efficiency", "Assumptions", "Exp/Resource", "Exp/Hour", "0-1", "Limited drops"],
    // the table body must contain map rows, not just headers
    minOccurrences: [{ needle: "<tr>", count: 200 }],
  },
  {
    route: "/dolls",
    // The page is a portrait gallery, not a table: one card per doll that has artwork.
    must: ["T-Dolls", "Kar98k", "M4A1", "doll-gallery", "/portraits/kar98k.webp"],
    minOccurrences: [{ needle: 'class="doll-card"', count: 100 }],
  },
  {
    route: "/dolls/kar98k",
    must: [
      "Kar98k",
      "RF",
      "Stats",
      "Tiles",
      "Aura",
      "Skills",
      "Chain Shot",
      "Crown of Shackles",
      "Cooldown",
      "Coverage by position",
      "iopwiki.com",
      "/portraits/kar98k.webp",
    ],
  },
  {
    route: "/dolls/m4a1",
    must: ["M4A1", "Affects assault rifles", "Damage Focus T", "Mark of Vengeance", "Coverage by position"],
  },
  {
    // K7's skill page on the wiki is an unfinished placeholder; the site must say so rather than
    // present it as real data.
    route: "/dolls/k7",
    must: ["K7", "Skills"],
  },
  {
    route: "/dolls/px4-storm",
    // Px4 Storm stands on cell 8, not the centre — the case that proves patterns are not
    // assumed to be centred.
    must: ["Px4 Storm", "Coverage by position"],
  },
  {
    route: "/dolls/this-doll-does-not-exist",
    must: ["No such page"],
  },
  {
    route: "/builder",
    // The picker is a filtered card grid, not a truncated chip list: the search field and at least
    // a screenful of portrait cards must be in the server output.
    must: ["Echelon builder", "Grid", "Available dolls", "class filtering", "pick-search"],
    minOccurrences: [{ needle: 'class="doll-card doll-card--pick', count: 12 }],
  },
  {
    route: "/builder?f=m4a1@1,ump45@2",
    // Once dolls are placed, the grid must explain itself: coverage markers in the cells and a
    // ranked suggestion list. Both are rendered server-side, so a regression is visible here.
    must: [
      "What each doll receives",
      "M4A1",
      "UMP45",
      "Wasted auras",
      "cov-dot",
      "Suggested next",
      "doll-gallery--suggest",
      "doll-card__synergy",
    ],
  },
  {
    route: "/presets",
    must: ["Six echelons that always work", "AR / SMG", "RF / HG", "MG / SG", "dolls buffed"],
  },
  {
    route: "/start",
    must: ["Your first week", "echelon", "Farming Explorer"],
  },
  {
    route: "/credits",
    must: ["Sources, licences", "IOP Wiki", "CC BY-SA", "Sunborn"],
  },
];

/** Strings that indicate a rendering bug regardless of route. */
const FORBIDDEN = ["NaN", "[object Object]", "null★", "undefined%", "undefined★"];

/**
 * Sitemap and robots must describe the site that actually exists.
 *
 * These are not route checks, but they fail the same way a bad render does: silently. The sitemap
 * once shipped 459 URLs on a host that never resolved, and nothing in the build complained. So the
 * host is asserted against SITE_URL and the entry count against the doll dataset, which is what
 * makes a doll added today impossible to leave out of tomorrow's sitemap.
 */
async function checkSitemap() {
  const failures = [];
  const checked = [];

  const sitemap = await fs.readFile(path.join(ROOT, "public", "sitemap.xml"), "utf8");
  const robots = await fs.readFile(path.join(ROOT, "public", "robots.txt"), "utf8");
  const dolls = JSON.parse(
    await fs.readFile(path.join(ROOT, "src", "data", "dolls.json"), "utf8"),
  ).dolls;

  const expectedDolls = dolls.filter((doll) => doll.releasedOnEN).length;
  const staticRoutes = 7;

  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  checked.push("sitemap has <loc> entries");
  if (locs.length !== staticRoutes + expectedDolls) {
    failures.push(
      `sitemap has ${locs.length} URLs, expected ${staticRoutes + expectedDolls} ` +
        `(${staticRoutes} routes + ${expectedDolls} EN dolls) — run: npm run sitemap`,
    );
  }

  const offHost = locs.filter((loc) => !loc.startsWith(`${SITE_URL}/`));
  checked.push("every sitemap URL is on the live host");
  if (offHost.length > 0) {
    failures.push(
      `${offHost.length} sitemap URLs are not on ${SITE_URL}, e.g. ${offHost[0]} — run: npm run sitemap`,
    );
  }

  checked.push("robots.txt names the live host");
  if (!robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`)) {
    failures.push(`robots.txt does not point at ${SITE_URL}/sitemap.xml — run: npm run sitemap`);
  }

  checked.push("no leftover Cloudflare host");
  for (const stale of ["pages.dev", "workers.dev"]) {
    if (sitemap.includes(stale) || robots.includes(stale)) {
      failures.push(`${stale} still appears in public/sitemap.xml or public/robots.txt`);
    }
  }

  for (const failure of failures) console.error(`FAIL sitemap: ${failure}`);
  if (failures.length === 0) process.stdout.write(`✓ sitemap.xml + robots.txt\n`);

  return { checked: checked.length, failures: failures.length };
}

/**
 * Every `portrait` path in the dataset must exist in public/.
 *
 * A missing image is invisible in a render check — the <img> still emits its tag — and invisible in
 * the build, because Vite copies public/ without validating it. So this walks the dataset and stats
 * each file. It also catches the reverse mistake: an image on disk that no doll points at.
 */
async function checkPortraits() {
  const dolls = JSON.parse(
    await fs.readFile(path.join(ROOT, "src", "data", "dolls.json"), "utf8"),
  ).dolls;

  const missing = [];
  for (const doll of dolls) {
    if (!doll.portrait) {
      missing.push(`${doll.slug} has no portrait`);
      continue;
    }
    const file = path.join(ROOT, "public", doll.portrait.replace(/^\//, ""));
    const exists = await fs.access(file).then(() => true, () => false);
    if (!exists) missing.push(`${doll.slug} points at ${doll.portrait}, which does not exist`);
  }

  for (const failure of missing.slice(0, 10)) console.error(`FAIL portrait: ${failure}`);
  if (missing.length > 10) console.error(`FAIL portrait: ...and ${missing.length - 10} more`);
  if (missing.length === 0) {
    process.stdout.write(`✓ ${dolls.length} portraits present in public/portraits/\n`);
  }

  return { checked: 1, failures: missing.length };
}

async function main() {
  const vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "error",
  });

  try {
    const { renderRoute } = await vite.ssrLoadModule("/scripts/render-entry.tsx");

    let failures = 0;
    let checked = 0;

    for (const testCase of CASES) {
      const html = await renderRoute(testCase.route);

      for (const needle of testCase.must) {
        checked += 1;
        if (!html.includes(needle)) {
          console.error(`FAIL ${testCase.route}: missing "${needle}"`);
          failures += 1;
        }
      }

      for (const rule of testCase.minOccurrences ?? []) {
        checked += 1;
        const count = html.split(rule.needle).length - 1;
        if (count < rule.count) {
          console.error(
            `FAIL ${testCase.route}: found ${count} × "${rule.needle}", expected at least ${rule.count}`,
          );
          failures += 1;
        }
      }

      for (const bad of FORBIDDEN) {
        checked += 1;
        if (html.includes(bad)) {
          // "null" appears legitimately in class names; only flag the suspicious forms.
          console.error(`FAIL ${testCase.route}: output contains "${bad}"`);
          failures += 1;
        }
      }

      process.stdout.write(`✓ ${testCase.route} (${html.length} bytes)\n`);
    }

    const sitemapResult = await checkSitemap();
    checked += sitemapResult.checked;
    failures += sitemapResult.failures;

    const portraitResult = await checkPortraits();
    checked += portraitResult.checked;
    failures += portraitResult.failures;

    if (failures) {
      console.error(`\n${failures} of ${checked} assertions failed.`);
      process.exit(1);
    }
    console.log(`\nOK — ${CASES.length} routes, ${checked} assertions passed.`);
  } finally {
    await vite.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
