import { json } from "./http.js";

export const SESSION_COOKIE_NAME = "rg_admin_session";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const encoder = new TextEncoder();

export function constantTimeEqual(a, b) {
  const aBytes = encoder.encode(String(a || ""));
  const bBytes = encoder.encode(String(b || ""));
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    const x = i < aBytes.length ? aBytes[i] : 0;
    const y = i < bBytes.length ? bBytes[i] : 0;
    diff |= x ^ y;
  }
  return diff === 0;
}

function bytesToBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hmacSha256(secret, payload) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function signSession(secret, expiresAtMs = Date.now() + SESSION_TTL_SECONDS * 1000) {
  const payload = String(Math.floor(expiresAtMs));
  const sig = await hmacSha256(secret, payload);
  return `${payload}.${sig}`;
}

export function parseCookie(cookieHeader, name) {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export async function verifySession(cookieHeader, secret, nowMs = Date.now()) {
  if (!secret) return false;
  const token = parseCookie(cookieHeader, SESSION_COOKIE_NAME);
  if (!token) return false;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;
  const payload = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!/^\d+$/.test(payload) || !sig) return false;
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp <= nowMs) return false;
  const expectedSig = await hmacSha256(secret, payload);
  return constantTimeEqual(sig, expectedSig);
}

export function makeSessionCookie(token, isHttps) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${SESSION_TTL_SECONDS}`
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(isHttps) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0"
  ];
  if (isHttps) parts.push("Secure");
  return parts.join("; ");
}

export async function requireAuth(request, env) {
  if (!env?.ADMIN_PASSWORD || !env?.SESSION_SECRET) {
    return json({ error: "Faltan variables de entorno ADMIN_PASSWORD o SESSION_SECRET en Cloudflare." }, 500);
  }
  const ok = await verifySession(request.headers.get("Cookie"), env.SESSION_SECRET);
  if (!ok) {
    return json({ error: "No autorizado. Iniciá sesión nuevamente." }, 401);
  }
  return null;
}
