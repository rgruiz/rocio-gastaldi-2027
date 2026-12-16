import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const errors = [];

function err(msg) {
  errors.push(msg);
}

function readJson(rel) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) {
    err(`Missing required file: ${rel}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(abs, "utf8"));
  } catch (e) {
    err(`Invalid JSON in ${rel}: ${e.message}`);
    return null;
  }
}

const site = readJson("content/site.json");
const projects = readJson("content/projects.json");
const subprojects = readJson("content/subprojects.json");

if (site && projects && subprojects) {
  if (!Array.isArray(projects.music) || projects.music.length === 0) {
    err("projects.json: 'music' must be a non-empty array");
  }
  if (!Array.isArray(projects.advertising) || projects.advertising.length === 0) {
    err("projects.json: 'advertising' must be a non-empty array");
  }

  const allSlugs = new Set(["index", "work", "about", "contact"]);
  const projectSlugs = new Set();

  for (const [cat, list] of [["music", projects.music || []], ["advertising", projects.advertising || []]]) {
    for (const p of list) {
      if (!p.slug || !/^[a-z0-9-]+$/.test(p.slug)) {
        err(`projects.json (${cat}): invalid slug "${p.slug}"`);
      } else if (allSlugs.has(p.slug)) {
        err(`Duplicate slug "${p.slug}"`);
      } else {
        allSlugs.add(p.slug);
        projectSlugs.add(p.slug);
      }
      if (!p.name) err(`projects.json (${cat}/${p.slug}): missing 'name'`);
      if (!p.role) err(`projects.json (${cat}/${p.slug}): missing 'role'`);
      if (!p.year) err(`projects.json (${cat}/${p.slug}): missing 'year'`);
      if (!["video", "grid", "sections", "placeholder"].includes(p.layout)) {
        err(`projects.json (${cat}/${p.slug}): invalid layout "${p.layout}"`);
      }
      if (p.layout === "video" && (!p.video || !p.video.src)) {
        err(`projects.json (${cat}/${p.slug}): layout 'video' requires video.src`);
      }
      if (p.layout === "grid" && (!Array.isArray(p.items) || p.items.length === 0)) {
        err(`projects.json (${cat}/${p.slug}): layout 'grid' requires non-empty items[]`);
      }
      if (p.layout === "sections") {
        if (!Array.isArray(p.sections) || p.sections.length === 0) {
          err(`projects.json (${cat}/${p.slug}): layout 'sections' requires non-empty sections[]`);
        } else {
          p.sections.forEach((sec, idx) => {
            if (!sec || !String(sec.title || "").trim()) {
              err(`projects.json (${cat}/${p.slug}): section #${idx + 1} requires 'title'`);
            }
            if (!["video", "grid"].includes(sec?.type)) {
              err(`projects.json (${cat}/${p.slug}): section #${idx + 1} has invalid type "${sec?.type}"`);
            } else if (sec.type === "video" && (!sec.video || !sec.video.src)) {
              err(`projects.json (${cat}/${p.slug}): section #${idx + 1} type 'video' requires video.src`);
            } else if (sec.type === "grid" && (!Array.isArray(sec.items) || sec.items.length === 0)) {
              err(`projects.json (${cat}/${p.slug}): section #${idx + 1} type 'grid' requires non-empty items[]`);
            }
          });
        }
      }
    }
  }

  for (const s of subprojects) {
    if (!s.slug || !/^[a-z0-9-]+$/.test(s.slug)) {
      err(`subprojects.json: invalid slug "${s.slug}"`);
    } else if (allSlugs.has(s.slug)) {
      err(`Duplicate slug "${s.slug}"`);
    } else {
      allSlugs.add(s.slug);
    }
    if (!projectSlugs.has(s.parentSlug)) {
      err(`subprojects.json (${s.slug}): unknown parentSlug "${s.parentSlug}"`);
    }
    if (!Array.isArray(s.items) || s.items.length === 0) {
      err(`subprojects.json (${s.slug}): requires non-empty items[]`);
    }
  }
}

// Validate generated HTML pages on disk
const htmlFiles = fs.readdirSync(ROOT).filter(f => f.endsWith(".html")).sort();
for (const file of htmlFiles) {
  const html = fs.readFileSync(path.join(ROOT, file), "utf8");

  // 1. JSON-LD blocks must parse cleanly
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(m[1]);
    } catch (e) {
      err(`${file}: invalid JSON-LD (${e.message})`);
    }
  }

  // 2. Local href links must point to existing files
  for (const m of html.matchAll(/href="([^"#?]+\.html)"/g)) {
    const target = m[1];
    if (/^https?:\/\//i.test(target)) continue;
    if (!fs.existsSync(path.join(ROOT, target))) {
      err(`${file}: broken internal link "${target}"`);
    }
  }

  // 3. Local asset src / data-src / poster / srcset must exist on disk
  for (const m of html.matchAll(/\b(?:src|data-src|poster)="(assets\/[^"]+)"/g)) {
    const asset = m[1];
    if (!fs.existsSync(path.join(ROOT, asset))) {
      err(`${file}: missing asset "${asset}"`);
    }
  }
  for (const m of html.matchAll(/\bsrcset="([^"]+)"/g)) {
    for (const part of m[1].split(",")) {
      const url = part.trim().split(/\s+/)[0];
      if (url && !fs.existsSync(path.join(ROOT, url))) {
        err(`${file}: missing srcset variant "${url}"`);
      }
    }
  }

  // 4. Local stylesheets and scripts must exist
  for (const m of html.matchAll(/<(?:link[^>]+href|script[^>]+src)="((?:css|js)\/[^"]+)"/g)) {
    if (!fs.existsSync(path.join(ROOT, m[1]))) {
      err(`${file}: missing stylesheet/script "${m[1]}"`);
    }
  }
}

if (errors.length) {
  console.error(`Validation failed with ${errors.length} error(s):`);
  for (const e of errors) console.error("  - " + e);
  process.exit(1);
}

console.log(`Validation OK: ${htmlFiles.length} HTML pages validated, 0 errors.`);
