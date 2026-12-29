import { json, readJsonBody, requireSameOrigin } from "../_shared/http.js";
import { requireAuth } from "../_shared/auth.js";
import { readContentState } from "../_shared/github.js";
import { askGemini } from "../_shared/gemini.js";
import { applyOperations } from "../_shared/apply-ops.js";

function buildStateSummary(state) {
  const mapList = (list) => list.map((p, i) => ({
    num: i + 1,
    slug: p.slug,
    name: p.name,
    title: p.title || null,
    role: p.role,
    year: p.year,
    layout: p.layout,
    hasHoverImage: Boolean(p.hoverImage?.src),
    hasWorkPreview: Boolean(p.workPreview?.src),
    ...(p.layout === "sections" && Array.isArray(p.sections)
      ? {
          sections: p.sections.map((s, idx) => ({
            index: idx + 1,
            meta: s.meta,
            title: s.title,
            type: s.type,
            moreLink: s.moreLink?.href || null
          }))
        }
      : {})
  }));

  return {
    music: mapList(state.projects.music),
    advertising: mapList(state.projects.advertising),
    subprojects: (state.subprojects || []).map((s) => ({
      slug: s.slug,
      parentSlug: s.parentSlug,
      parentName: s.parentName,
      title: s.title,
      role: s.role,
      year: s.year,
      itemsCount: (s.items || []).length
    })),
    selectedProjects: state.site.home.selectedProjects.map((s, i) => ({
      index: i + 1,
      title: s.title,
      subtitle: s.subtitle,
      href: s.href
    })),
    about: state.site.about,
    contact: {
      email: state.site.email,
      instagram: state.site.instagram,
      vimeo: state.site.vimeo
    }
  };
}

export async function onRequestPost({ request, env }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;

  const authErr = await requireAuth(request, env);
  if (authErr) return authErr;

  let body;
  try {
    body = await readJsonBody(request, 500_000);
  } catch (e) {
    return json({ error: e.message }, e.status || 400);
  }

  const prompt = String(body.message || "").trim();
  if (!prompt) {
    return json({ error: "Escribí un mensaje para continuar." }, 400);
  }

  try {
    const state = await readContentState(env, "develop");
    const stateSummary = buildStateSummary(state);
    const uploadedFiles = Array.isArray(body.uploadedFiles)
      ? body.uploadedFiles.map(f => {
          const isVideo = f.kind === "video";
          const name = String(f.name || "");
          return {
            kind: isVideo ? "video" : "image",
            name,
            width: f.width || null,
            height: f.height || null,
            ...(isVideo
              ? {
                  path: String(f.path || `assets/video/${name}`),
                  posterPath: f.posterPath ? String(f.posterPath) : null
                }
              : {})
          };
        })
      : [];

    const ai = await askGemini(env, {
      prompt,
      history: Array.isArray(body.history) ? body.history : [],
      stateSummary,
      uploadedFiles
    });

    if (ai.mode === "question") {
      return json({
        mode: "question",
        reply: ai.reply
      });
    }

    // Pre-validate operations in memory without touching Git
    let applied;
    try {
      applied = applyOperations(state, ai.operations);
    } catch (opErr) {
      return json({
        mode: "question",
        reply: `Necesito una pequeña aclaración antes de aplicarlo: ${opErr.message}`
      });
    }

    return json({
      mode: "proposal",
      reply: ai.reply,
      commitMessage: ai.commitMessage || "Actualizar contenido desde panel admin",
      operations: ai.operations,
      summary: applied.summary
    });
  } catch (e) {
    return json({ error: e.message || "Error al procesar el pedido con IA." }, e.status || 500);
  }
}
