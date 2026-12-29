import { json, readJsonBody, requireSameOrigin, resolvePreviewUrl, sanitizeImageName } from "../_shared/http.js";
import { requireAuth } from "../_shared/auth.js";
import { commitFilesToBranch, readContentState } from "../_shared/github.js";
import { applyOperations } from "../_shared/apply-ops.js";

export async function onRequestPost({ request, env }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;

  const authErr = await requireAuth(request, env);
  if (authErr) return authErr;

  let body;
  try {
    body = await readJsonBody(request, 15_000_000);
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }

  const operations = body.operations;
  const commitMessage = String(body.commitMessage || "Actualizar contenido desde panel admin").trim();
  const images = Array.isArray(body.images) ? body.images : [];
  const preUploadedBlobs = Array.isArray(body.preUploadedBlobs) ? body.preUploadedBlobs : [];

  try {
    const state = await readContentState(env, "develop");
    const applied = applyOperations(state, operations);

    const textFiles = [];
    if (JSON.stringify(applied.site) !== JSON.stringify(state.site)) {
      textFiles.push({ path: "content/site.json", content: JSON.stringify(applied.site, null, 2) + "\n" });
    }
    if (JSON.stringify(applied.projects) !== JSON.stringify(state.projects)) {
      textFiles.push({ path: "content/projects.json", content: JSON.stringify(applied.projects, null, 2) + "\n" });
    }
    if (JSON.stringify(applied.subprojects) !== JSON.stringify(state.subprojects)) {
      textFiles.push({ path: "content/subprojects.json", content: JSON.stringify(applied.subprojects, null, 2) + "\n" });
    }

    const binaryFiles = [];
    for (const img of images) {
      if (!img || !img.name || !img.base64) continue;
      const safeName = sanitizeImageName(img.name);
      const cleanBase64 = String(img.base64).replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
      const dir = img.dir === "posters" ? "assets/img/posters" : "assets/img";
      binaryFiles.push({
        path: `${dir}/${safeName}`,
        base64: cleanBase64
      });
    }

    if (textFiles.length === 0 && binaryFiles.length === 0 && preUploadedBlobs.length === 0) {
      return json({ error: "No hubo cambios efectivos para guardar." }, 400);
    }

    const commitSha = await commitFilesToBranch(env, {
      branch: "develop",
      message: commitMessage,
      textFiles,
      binaryFiles,
      preUploadedBlobs
    });

    return json({
      ok: true,
      commitSha,
      summary: applied.summary,
      previewUrl: resolvePreviewUrl(env, request)
    });
  } catch (e) {
    return json({ error: e.message || "Error al guardar cambios en develop." }, e.status || 500);
  }
}
