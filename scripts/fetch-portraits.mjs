#!/usr/bin/env node
/**
 * Download one portrait thumbnail per doll: IOP Wiki -> public/portraits/*.webp
 *
 * Why a script and not hand-picked files: the wiki already names the thumbnail each doll page uses
 * (`<Doll>_S.png`, captured at extraction time as `portraitSource`), and 69 dolls have no
 * `portraitSource` because their gallery block is shaped differently. Those are resolved here with
 * the `prop=images` API, which lists the files a page actually uses — no guessing from the doll
 * name, which breaks on names like "Type 97 Shotgun" and "M&P9".
 *
 * Licensing (SPEC §6): thumbnails are self-hosted, never hotlinked, and every page showing artwork
 * carries attribution plus the Credits page. CC BY-SA 3.0, same as the rest of the wiki data.
 *
 * Size: the wiki's 100px render is ~28 KB as PNG. Re-encoded to WebP q88 it is ~4-5 KB, which keeps
 * the whole set near 2 MB and makes the doll table viable. Resized to fit 100px, never upscaled.
 *
 * Politeness: `Crawl-delay: 20` in the wiki's robots.txt applies to page renders, and this script
 * does not touch them. The API is batched (50 titles per request) and image bytes come from the
 * CDN. Both are still rate-limited here — one request at a time with a short pause — because a
 * one-off crawl has no reason to be fast.
 *
 * Idempotent: existing .webp files are kept unless --force is passed, so a re-run after a partial
 * failure only fetches what is missing.
 *
 * Run:  node scripts/fetch-portraits.mjs [--force] [--only <slug>]
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "src", "data", "dolls.json");
const OUT_DIR = path.join(ROOT, "public", "portraits");
const CACHE_DIR = path.join(ROOT, ".cache", "portraits");

const API = "https://iopwiki.com/api.php";
const UA = "FrontlineReference/0.1 (one-time portrait extraction; contact via site credits)";
const BATCH = 50;
const MAX_WIDTH = 100;

const force = process.argv.includes("--force");
const onlyArg = process.argv.indexOf("--only");
const only = onlyArg >= 0 ? process.argv[onlyArg + 1] : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(params) {
  const url = new URL(API);
  for (const [k, v] of Object.entries({ format: "json", formatversion: "2", ...params })) {
    url.searchParams.set(k, v);
  }
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const json = await res.json();
  if (json.error) throw new Error(`API error: ${json.error.code} ${json.error.info}`);
  return json;
}

/** Page title from a doll's wiki URL, e.g. .../wiki/Colt%20Revolver -> "Colt Revolver". */
function pageTitle(doll) {
  const tail = doll.source.split("/wiki/")[1] ?? "";
  return decodeURIComponent(tail).replace(/_/g, " ");
}

/**
 * The wiki writes file names with spaces and the extractor recorded them with underscores
 * ("M1911_S.png" vs "File:M1911 S.png"). MediaWiki normalises one to the other, so every lookup
 * here is keyed on the underscore-free form or it silently misses.
 */
const key = (name) => name.replace(/_/g, " ").trim();
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Resolve the portrait file for a page from the files it embeds.
 *
 * The rule is the wiki's own naming, not a heuristic: a doll's portrait is "<Page title> S.png".
 * Plain "<Page title>.png" is the full-size render, used as a fallback. Costumes, the damaged "D"
 * render and the star icons all fail both tests, which is why no scoring is needed.
 */
function pickPortrait(title, images) {
  const files = (images ?? [])
    .filter((i) => i.ns === 6)
    .map((i) => i.title.replace(/^File:/, ""))
    .filter((n) => /\.(png|jpe?g|webp)$/i.test(n));

  const want = norm(title);
  const exact = (suffix) =>
    files.find((n) => norm(n.replace(/\.(png|jpe?g|webp)$/i, "")) === `${want}${suffix}`);
  return exact("s") ?? exact("") ?? null;
}

/**
 * 100px render URLs for a batch of file names.
 *
 * `titles` accepts at most 50 per request, so the lookup is chunked; the results are keyed on the
 * normalised name because the API answers with its own spacing.
 */
async function thumbUrls(fileNames) {
  const out = new Map();
  for (let i = 0; i < fileNames.length; i += BATCH) {
    const chunk = fileNames.slice(i, i + BATCH);
    const json = await api({
      action: "query",
      titles: chunk.map((n) => `File:${key(n)}`).join("|"),
      prop: "imageinfo",
      iiprop: "url|size",
      iiurlwidth: String(MAX_WIDTH),
    });
    for (const page of json.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      out.set(key(page.title.replace(/^File:/, "")), info.thumburl ?? info.url);
    }
    process.stdout.write(`  thumbnail URLs ${Math.min(i + BATCH, fileNames.length)}/${fileNames.length}\r`);
    await sleep(400);
  }
  process.stdout.write("\n");
  return out;
}

/**
 * Re-encode to WebP with Pillow.
 *
 * The wiki serves PNG at ~28 KB per 100px thumbnail; 460 of those is 13 MB. WebP at the same pixel
 * size is ~4 KB. Pillow is not on the Node side, so this runs as one subprocess over a work
 * directory rather than 460 spawns.
 *
 * The report comes back through a file, not stdout: under this sandbox a child process spawned with
 * piped stdio fails with EPERM (the same named-pipe restriction that stops Playwright), while an
 * inherited-stdio child works fine.
 */
const PY = String.raw`
import io, json, pathlib, sys
from PIL import Image

src, dst, report_path = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), pathlib.Path(sys.argv[3])
report = {}
for png in sorted(src.glob("*.png")):
    im = Image.open(png).convert("RGBA")
    if im.width > 100:
        im = im.resize((100, round(im.height * 100 / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=88, method=6)
    (dst / (png.stem + ".webp")).write_bytes(buf.getvalue())
    report[png.stem] = {"w": im.width, "h": im.height, "bytes": len(buf.getvalue())}
report_path.write_text(json.dumps(report), encoding="utf-8")
`;

/** Python interpreter that has Pillow. Override with DSH_PYTHON when `python` lacks it. */
function pythonCommand() {
  return process.env.DSH_PYTHON || (process.platform === "win32" ? "python" : "python3");
}

async function toWebp(rawDir, webpDir) {
  const scriptPath = path.join(CACHE_DIR, "encode.py");
  const reportPath = path.join(CACHE_DIR, "encode.json");
  await fs.writeFile(scriptPath, PY, "utf8");

  const res = spawnSync(pythonCommand(), [scriptPath, rawDir, webpDir, reportPath], {
    stdio: "inherit",
  });
  if (res.error) {
    throw new Error(
      `cannot run ${pythonCommand()}: ${res.error.message}\n` +
        `Set DSH_PYTHON to an interpreter with Pillow installed.`,
    );
  }
  if (res.status !== 0) {
    throw new Error(
      `the Pillow step failed (exit ${res.status}). Install it with: pip install pillow`,
    );
  }
  return JSON.parse(await fs.readFile(reportPath, "utf8"));
}

/**
 * True when the recorded file follows the wiki's portrait naming rule for its page.
 *
 * `<Page title> S.png` is the thumbnail and `<Page title>.png` the full render; anything else
 * (a costume, the damaged "D" art) is not a portrait and needs re-resolving.
 */
function followsNamingRule(doll) {
  if (!doll.portraitSource) return false;
  const base = norm(doll.portraitSource.replace(/\.(png|jpe?g|webp)$/i, ""));
  const want = norm(pageTitle(doll));
  return base === `${want}s` || base === want;
}

async function main() {
  const data = JSON.parse(await fs.readFile(DATA, "utf8"));
  let dolls = data.dolls;
  if (only) dolls = dolls.filter((d) => d.slug === only);
  if (dolls.length === 0) throw new Error(`no doll matched --only ${only}`);

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.mkdir(CACHE_DIR, { recursive: true });

  // 1. Work out which wiki file each doll's portrait comes from.
  //
  // `prop=images` is capped at 50 file names per page, so a doll page with many costumes needs
  // `imcontinue` followed to see the rest of its file list. Without that, half the pages look like
  // they have no portrait at all.
  //
  // Dolls are resolved when they have no recorded file, or when the recorded file does not follow
  // the wiki's own "<Page title> S" rule — the extractor's gallery regex fell back to "first image
  // that is not _S" for Colt M1851N and grabbed a costume. The page's file list is authoritative.
  const needsResolve = dolls.filter((d) => !followsNamingRule(d));

  const resolved = new Map();
  if (needsResolve.length > 0) {
    console.log(`resolving ${needsResolve.length} dolls from their wiki page file list`);
    for (const doll of needsResolve) {
      const title = pageTitle(doll);
      const images = [];
      let cont = {};
      for (;;) {
        const json = await api({
          action: "query",
          titles: title,
          prop: "images",
          imlimit: "50",
          ...cont,
        });
        const page = json.query?.pages?.[0];
        images.push(...(page?.images ?? []));
        if (!json.continue) break;
        cont = json.continue;
      }
      const picked = pickPortrait(title, images);
      if (picked) resolved.set(title, picked);
      else console.warn(`  no portrait file on "${title}"`);
      await sleep(300);
    }
    process.stdout.write(`  resolved ${resolved.size}/${needsResolve.length}\n`);
  }

  // 2. Attach the resolved file name back onto each doll, in memory.
  for (const doll of dolls) {
    const picked = resolved.get(pageTitle(doll));
    if (picked) doll.portraitSource = picked;
  }

  // 3. Fetch the bytes that are missing.
  const wanted = dolls.filter((d) => d.portraitSource);
  const missing = [];
  for (const doll of wanted) {
    const webp = path.join(OUT_DIR, `${doll.slug}.webp`);
    if (force || !(await fs.access(webp).then(() => true, () => false))) missing.push(doll);
  }

  console.log(`downloading ${missing.length} of ${wanted.length} portraits`);

  const rawDir = path.join(CACHE_DIR, "png");
  await fs.mkdir(rawDir, { recursive: true });

  const urlMap = await thumbUrls([...new Set(missing.map((d) => d.portraitSource))]);

  let fetched = 0;
  for (const doll of missing) {
    const url = urlMap.get(key(doll.portraitSource));
    if (!url) {
      console.warn(`  no thumbnail URL for ${doll.slug} (${doll.portraitSource})`);
      continue;
    }
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (!res.ok) {
      console.warn(`  ${res.status} fetching ${doll.slug} (${url})`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    await fs.writeFile(path.join(rawDir, `${doll.slug}.png`), buf);
    fetched += 1;
    process.stdout.write(`  downloaded ${fetched}/${missing.length}\r`);
    await sleep(120);
  }
  process.stdout.write("\n");

  // 4. Convert everything staged this run.
  if (fetched > 0) {
    const report = await toWebp(rawDir, OUT_DIR);
    const sizes = Object.values(report).map((r) => r.bytes);
    const total = sizes.reduce((a, b) => a + b, 0);
    console.log(
      `wrote ${sizes.length} WebP files, ${(total / 1024 / 1024).toFixed(2)} MB ` +
        `(avg ${Math.round(total / Math.max(sizes.length, 1) / 1024)} KB)`,
    );
  }

  // 5. Point each doll record at the file that exists on disk.
  let withPortrait = 0;
  const stillMissing = [];
  for (const doll of data.dolls) {
    const webp = path.join(OUT_DIR, `${doll.slug}.webp`);
    const exists = await fs.access(webp).then(() => true, () => false);
    if (exists) {
      doll.portrait = `/portraits/${doll.slug}.webp`;
      withPortrait += 1;
    } else {
      doll.portrait = null;
      stillMissing.push(doll.slug);
    }
  }

  // The dataset is generated by fetch-dolls.mjs with 1-space indentation and no trailing newline;
  // matching that keeps this diff to the portrait fields instead of reformatting 386 KB.
  data.meta.portraits = {
    count: withPortrait,
    note: "Self-hosted 100px WebP thumbnails from IOP Wiki (CC BY-SA 3.0). See scripts/fetch-portraits.mjs.",
  };

  await fs.writeFile(DATA, JSON.stringify(data, null, 1), "utf8");

  console.log(`\n${withPortrait} of ${data.dolls.length} dolls have a portrait`);
  if (stillMissing.length > 0) {
    const shown = stillMissing.slice(0, 10).join(", ");
    const more = stillMissing.length > 10 ? `, +${stillMissing.length - 10} more` : "";
    console.log(`still missing (${stillMissing.length}): ${shown}${more}`);
  }
  console.log(`updated ${path.relative(ROOT, DATA)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
