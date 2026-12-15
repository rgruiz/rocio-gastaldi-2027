import { json, readJsonBody, requireSameOrigin } from "../_shared/http.js";
import {
  clearSessionCookie,
  constantTimeEqual,
  makeSessionCookie,
  signSession,
  verifySession
} from "../_shared/auth.js";

function isHttpsRequest(request) {
  return new URL(request.url).protocol === "https:";
}

export async function onRequestGet({ request, env }) {
  const configured = Boolean(env?.ADMIN_PASSWORD && env?.SESSION_SECRET);
  if (!configured) {
    return json({ authenticated: false, configured: false });
  }
  const authenticated = await verifySession(request.headers.get("Cookie"), env.SESSION_SECRET);
  return json({ authenticated, configured: true });
}

export async function onRequestPost({ request, env }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;

  if (!env?.ADMIN_PASSWORD || !env?.SESSION_SECRET) {
    return json({ error: "Faltan variables de entorno ADMIN_PASSWORD o SESSION_SECRET." }, 500);
  }

  let body;
  try {
    body = await readJsonBody(request, 10_000);
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }

  if (!body.password || !constantTimeEqual(body.password, env.ADMIN_PASSWORD)) {
    return json({ error: "Contraseña incorrecta." }, 401);
  }

  const token = await signSession(env.SESSION_SECRET);
  return json(
    { authenticated: true },
    200,
    { "Set-Cookie": makeSessionCookie(token, isHttpsRequest(request)) }
  );
}

export async function onRequestDelete({ request }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;
  return json(
    { authenticated: false },
    200,
    { "Set-Cookie": clearSessionCookie(isHttpsRequest(request)) }
  );
}
