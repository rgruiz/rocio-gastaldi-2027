import { json, requireSameOrigin } from "../_shared/http.js";
import { requireAuth } from "../_shared/auth.js";
import { mergeDevelopToMain } from "../_shared/github.js";

export async function onRequestPost({ request, env }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;

  const authErr = await requireAuth(request, env);
  if (authErr) return authErr;

  try {
    const result = await mergeDevelopToMain(env);
    return json({
      ok: true,
      alreadyUpToDate: result.alreadyUpToDate,
      mergedSha: result.mergedSha,
      prodUrl: env.PROD_URL || "https://rociogastaldi.com"
    });
  } catch (e) {
    if (e.status === 409) {
      return json({
        error: "Hay un conflicto al combinar develop en main. Conviene resolverlo manualmente en GitHub."
      }, 409);
    }
    return json({ error: e.message || "Error al publicar cambios en main." }, e.status || 500);
  }
}
