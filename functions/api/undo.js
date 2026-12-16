import { json, readJsonBody, requireSameOrigin } from "../_shared/http.js";
import { requireAuth } from "../_shared/auth.js";
import { undoDevelopChanges } from "../_shared/github.js";

export async function onRequestPost({ request, env }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;

  const authErr = await requireAuth(request, env);
  if (authErr) return authErr;

  let body;
  try {
    body = await readJsonBody(request, 10_000);
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }

  const commitSha = typeof body.commitSha === "string" && body.commitSha.trim() ? body.commitSha.trim() : null;
  const options = commitSha ? { commitSha } : { mode: body.mode === "all" ? "all" : "last" };

  try {
    const result = await undoDevelopChanges(env, options);
    return json({ ok: true, ...result });
  } catch (e) {
    return json({ error: e.message || "Error al deshacer cambios en develop." }, e.status || 500);
  }
}
