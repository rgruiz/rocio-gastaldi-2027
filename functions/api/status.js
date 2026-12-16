import { json, resolvePreviewUrl } from "../_shared/http.js";
import { requireAuth } from "../_shared/auth.js";
import { getBranchStatus, readContentState } from "../_shared/github.js";

function summarizeProject(p, index) {
  return {
    num: String(index + 1).padStart(2, "0"),
    slug: p.slug,
    name: p.name,
    title: p.title || null,
    role: p.role,
    year: p.year,
    layout: p.layout
  };
}

export async function onRequestGet({ request, env }) {
  const authErr = await requireAuth(request, env);
  if (authErr) return authErr;

  try {
    const [state, branch] = await Promise.all([
      readContentState(env, "develop"),
      getBranchStatus(env)
    ]);

    return json({
      catalog: {
        music: state.projects.music.map(summarizeProject),
        advertising: state.projects.advertising.map(summarizeProject),
        selected: (state.site.home?.selectedProjects || []).map((item, i) => ({
          num: String(i + 1).padStart(2, "0"),
          slug: item.href,
          name: item.title,
          title: item.subtitle,
          role: item.href,
          year: "",
          layout: "home"
        }))
      },
      about: state.site.about,
      contact: {
        email: state.site.email,
        instagram: state.site.instagram,
        vimeo: state.site.vimeo
      },
      branch,
      previewUrl: resolvePreviewUrl(env, request),
      prodUrl: env.PROD_URL || state.site.domain || "https://rociogastaldi.com"
    });
  } catch (e) {
    return json({ error: e.message || "Error al consultar estado de GitHub." }, e.status || 500);
  }
}
