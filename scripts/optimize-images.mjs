import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const dimCache = new Map();
let cwebpChecked = false;
let hasCwebp = false;

function checkCwebp() {
  if (cwebpChecked) return hasCwebp;
  cwebpChecked = true;
  try {
    execFileSync("cwebp", ["-version"], { stdio: "ignore" });
    hasCwebp = true;
  } catch {
    hasCwebp = false;
  }
  return hasCwebp;
}

/**
 * Reads (width, height) from a WebP file header (VP8, VP8L, VP8X) in pure JS.
 */
export function getWebpDimensions(absPath) {
  if (dimCache.has(absPath)) return dimCache.get(absPath);
  const buf = fs.readFileSync(absPath);
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    throw new Error(`Not a valid WebP file: ${absPath}`);
  }
  const chunk = buf.toString("ascii", 12, 16);
  let width, height;
  if (chunk === "VP8X") {
    width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
  } else if (chunk === "VP8 ") {
    // Lossy VP8 bitstream starts at offset 20
    width = (buf[26] | (buf[27] << 8)) & 0x3fff;
    height = (buf[28] | (buf[29] << 8)) & 0x3fff;
  } else if (chunk === "VP8L") {
    const bits = buf.readUInt32LE(21);
    width = (bits & 0x3fff) + 1;
    height = ((bits >> 14) & 0x3fff) + 1;
  } else {
    throw new Error(`Unsupported WebP chunk "${chunk}" in ${absPath}`);
  }
  const dims = { width, height };
  dimCache.set(absPath, dims);
  return dims;
}

/**
 * Resolves a source image path (either assets/img/webp/foo.webp or assets/img/foo.jpg|.png)
 * to its optimized assets/img/webp/foo.webp path, generating variants with cwebp if needed.
 */
export function ensureWebpVariants(srcPath, rootDir, { checkOnly = false } = {}) {
  let rel = srcPath.replace(/^\/+/, "");
  if (rel.startsWith("assets/img/webp/")) {
    // Already a webp path
    const absWebp = path.join(rootDir, rel);
    if (fs.existsSync(absWebp)) return rel;
    // Try finding raw source in assets/img/<stem>.(jpg|jpeg|png)
    const stem = path.basename(rel, ".webp").replace(/-(600w|1200w)$/, "");
    const rawCandidate = [".jpg", ".jpeg", ".png"]
      .map(ext => path.join(rootDir, "assets/img", stem + ext))
      .find(p => fs.existsSync(p));
    if (!rawCandidate) return rel;
    rel = path.relative(rootDir, rawCandidate).replace(/\\/g, "/");
  }

  if (!rel.startsWith("assets/img/")) return rel;

  const ext = path.extname(rel).toLowerCase();
  if (![".jpg", ".jpeg", ".png"].includes(ext)) return rel;

  const stem = path.basename(rel, ext);
  const webpDir = path.join(rootDir, "assets/img/webp");
  const fullRel = `assets/img/webp/${stem}.webp`;
  const fullAbs = path.join(rootDir, fullRel);

  if (fs.existsSync(fullAbs)) return fullRel;
  if (checkOnly) return fullRel;

  if (!checkCwebp()) {
    console.warn(`Warning: cwebp not found, cannot auto-optimize ${rel}`);
    return rel;
  }

  fs.mkdirSync(webpDir, { recursive: true });
  const rawAbs = path.join(rootDir, rel);
  execFileSync("cwebp", ["-quiet", "-q", "82", rawAbs, "-o", fullAbs]);
  const { width } = getWebpDimensions(fullAbs);

  if (width > 1200) {
    const abs1200 = path.join(webpDir, `${stem}-1200w.webp`);
    execFileSync("cwebp", ["-quiet", "-q", "82", "-resize", "1200", "0", rawAbs, "-o", abs1200]);
  }
  if (width > 600) {
    const abs600 = path.join(webpDir, `${stem}-600w.webp`);
    execFileSync("cwebp", ["-quiet", "-q", "82", "-resize", "600", "0", rawAbs, "-o", abs600]);
  }

  console.log(`Optimized ${rel} -> ${fullRel} (${width}w)`);
  return fullRel;
}

/**
 * Returns { src, srcset, width, height } for an image in assets/img/webp/.
 */
export function getWebpInfo(srcPath, rootDir, opts = {}) {
  const rel = ensureWebpVariants(srcPath, rootDir, opts);
  const abs = path.join(rootDir, rel);
  if (!fs.existsSync(abs)) {
    return { src: rel, srcset: null, width: null, height: null };
  }

  const { width, height } = getWebpDimensions(abs);
  if (!rel.startsWith("assets/img/webp/") || /-(600w|1200w)\.webp$/.test(rel)) {
    return { src: rel, srcset: null, width, height };
  }

  const stem = path.basename(rel, ".webp");
  const dir = path.dirname(abs);
  const entries = [];

  for (const w of [600, 1200]) {
    const variantAbs = path.join(dir, `${stem}-${w}w.webp`);
    if (fs.existsSync(variantAbs)) {
      entries.push(`assets/img/webp/${stem}-${w}w.webp ${w}w`);
    }
  }
  entries.push(`${rel} ${width}w`);

  return {
    src: rel,
    srcset: entries.join(", "),
    width,
    height
  };
}

/**
 * Ensures a video poster image in assets/img/posters/ is converted to optimized WebP.
 * Existing .webp posters are returned untouched.
 */
export function ensurePosterWebp(posterPath, rootDir, { checkOnly = false } = {}) {
  const rel = String(posterPath || "").replace(/^\/+/, "");
  if (!rel) return "";
  const ext = path.extname(rel).toLowerCase();
  if (ext === ".webp") return rel;
  if (!rel.startsWith("assets/img/posters/") || ![".jpg", ".jpeg", ".png"].includes(ext)) {
    return rel;
  }

  const stem = path.basename(rel, ext);
  const fullRel = `assets/img/posters/${stem}.webp`;
  const fullAbs = path.join(rootDir, fullRel);
  if (fs.existsSync(fullAbs) || checkOnly) return fullRel;

  const rawAbs = path.join(rootDir, rel);
  if (!fs.existsSync(rawAbs)) return rel;
  if (!checkCwebp()) {
    console.warn(`Warning: cwebp not found, cannot optimize poster ${rel}`);
    return rel;
  }

  execFileSync("cwebp", ["-quiet", "-q", "82", rawAbs, "-o", fullAbs]);
  const { width } = getWebpDimensions(fullAbs);
  if (width > 1200) {
    execFileSync("cwebp", ["-quiet", "-q", "82", "-resize", "1200", "0", rawAbs, "-o", fullAbs]);
    dimCache.delete(fullAbs);
  }
  console.log(`Optimized poster ${rel} -> ${fullRel}`);
  return fullRel;
}
