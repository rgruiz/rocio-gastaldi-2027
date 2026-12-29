export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}

export async function readJsonBody(request, maxBytes = 15_000_000) {
  const lenHeader = request.headers.get("Content-Length");
  if (lenHeader && Number(lenHeader) > maxBytes) {
    const err = new Error("Payload demasiado grande.");
    err.status = 413;
    throw err;
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > maxBytes) {
    const err = new Error("Payload demasiado grande.");
    err.status = 413;
    throw err;
  }
  try {
    return JSON.parse(text || "{}");
  } catch {
    const err = new Error("JSON inválido en el cuerpo de la solicitud.");
    err.status = 400;
    throw err;
  }
}

export function requireSameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return null;
  const reqHost = new URL(request.url).host;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return json({ error: "Origin inválido." }, 403);
  }
  if (originHost !== reqHost) {
    return json({ error: "Origen no autorizado." }, 403);
  }
  return null;
}

export const MAX_VIDEO_BYTES = 15 * 1024 * 1024;

export function sanitizeImageName(name) {
  const raw = String(name || "").trim().toLowerCase();
  const lastDot = raw.lastIndexOf(".");
  const ext = lastDot > 0 ? raw.slice(lastDot + 1) : "jpg";
  const base = lastDot > 0 ? raw.slice(0, lastDot) : raw;
  const cleanBase = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "imagen";
  const allowedExt = ["jpg", "jpeg", "png", "webp"].includes(ext) ? ext : "jpg";
  return `${cleanBase}.${allowedExt}`;
}

export function sanitizeVideoName(name) {
  const raw = String(name || "").trim().toLowerCase();
  const lastDot = raw.lastIndexOf(".");
  const base = lastDot > 0 ? raw.slice(0, lastDot) : raw;
  const cleanBase = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "video";
  return `${cleanBase}.mp4`;
}

export function bytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 0x8000;
  let bin = "";
  for (let i = 0; i < view.length; i += chunkSize) {
    bin += String.fromCharCode(...view.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

export function resolvePreviewUrl(env, request) {
  const configured = String(env?.PREVIEW_URL || "").trim();
  if (/^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (request?.url) {
    try {
      const u = new URL(request.url);
      if (u.hostname.endsWith(".workers.dev")) {
        const host = u.hostname.startsWith("develop-") ? u.hostname : `develop-${u.hostname}`;
        return `${u.protocol}//${host}/`;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return "";
}
