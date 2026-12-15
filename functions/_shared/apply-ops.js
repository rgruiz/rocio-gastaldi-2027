const VALID_LAYOUTS = new Set(["video", "grid", "sections", "placeholder"]);

export function normalizeSlug(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function resolveCategory(projects, category) {
  if (category !== "music" && category !== "advertising") {
    throw new Error(`Categoría inválida "${category}" (debe ser "music" o "advertising").`);
  }
  return projects[category];
}

function clampPosition(position, lengthForInsert) {
  if (position === undefined || position === null) return lengthForInsert;
  const pos = Number(position);
  if (!Number.isInteger(pos) || pos < 1) {
    throw new Error(`Posición inválida "${position}" (debe ser un entero >= 1).`);
  }
  return Math.min(pos - 1, lengthForInsert);
}

function validateProjectShape(proj) {
  if (!proj || typeof proj !== "object") throw new Error("Proyecto inválido.");
  if (!proj.slug || !/^[a-z0-9-]+$/.test(proj.slug)) {
    throw new Error(`Slug inválido "${proj.slug}".`);
  }
  if (!proj.name || !String(proj.name).trim()) {
    throw new Error(`El proyecto "${proj.slug}" requiere "name".`);
  }
  if (!proj.role || !String(proj.role).trim()) {
    throw new Error(`El proyecto "${proj.slug}" requiere "role".`);
  }
  if (!proj.year || !String(proj.year).trim()) {
    throw new Error(`El proyecto "${proj.slug}" requiere "year".`);
  }
  if (!VALID_LAYOUTS.has(proj.layout)) {
    throw new Error(`Layout inválido "${proj.layout}" en "${proj.slug}".`);
  }
  if (proj.layout === "video" && (!proj.video || !proj.video.src)) {
    throw new Error(`El proyecto "${proj.slug}" con layout "video" requiere "video.src".`);
  }
  if (proj.layout === "grid" && (!Array.isArray(proj.items) || proj.items.length === 0)) {
    throw new Error(`El proyecto "${proj.slug}" con layout "grid" requiere items no vacíos.`);
  }
  if (proj.layout === "sections" && (!Array.isArray(proj.sections) || proj.sections.length === 0)) {
    throw new Error(`El proyecto "${proj.slug}" con layout "sections" requiere sections no vacías.`);
  }
}

function collectExistingSlugs(projects, subprojects) {
  const slugs = new Set(["index", "work", "about", "contact"]);
  for (const p of [...(projects.music || []), ...(projects.advertising || [])]) {
    slugs.add(p.slug);
  }
  for (const s of subprojects || []) {
    slugs.add(s.slug);
  }
  return slugs;
}

/**
 * Pure deterministic applier for typed operations on site.json, projects.json, and subprojects.json.
 */
export function applyOperations(state, operations) {
  if (!Array.isArray(operations) || operations.length === 0) {
    throw new Error("No hay operaciones para aplicar.");
  }

  const nextSite = structuredClone(state.site);
  const nextProjects = structuredClone(state.projects);
  const nextSubprojects = structuredClone(state.subprojects);
  const summary = [];

  for (const op of operations) {
    if (!op || typeof op !== "object" || !op.op) {
      throw new Error("Operación sin campo 'op'.");
    }

    switch (op.op) {
      case "add_project": {
        const list = resolveCategory(nextProjects, op.category);
        const rawProj = structuredClone(op.project || {});
        const slug = normalizeSlug(rawProj.slug || rawProj.name);
        rawProj.slug = slug;
        if (rawProj.year !== undefined) rawProj.year = String(rawProj.year);

        const existingSlugs = collectExistingSlugs(nextProjects, nextSubprojects);
        if (existingSlugs.has(slug)) {
          throw new Error(`Ya existe un proyecto o página con el slug "${slug}".`);
        }

        validateProjectShape(rawProj);
        const idx = clampPosition(op.position, list.length);
        list.splice(idx, 0, rawProj);
        summary.push(`Agregar "${rawProj.name}" en ${op.category} (puesto #${String(idx + 1).padStart(2, "0")})`);
        break;
      }

      case "update_project": {
        const list = resolveCategory(nextProjects, op.category);
        const idx = list.findIndex(p => p.slug === op.slug);
        if (idx === -1) {
          throw new Error(`No se encontró "${op.slug}" en ${op.category}.`);
        }
        const current = list[idx];
        const patch = op.patch && typeof op.patch === "object" ? structuredClone(op.patch) : {};
        if ("slug" in patch && patch.slug !== current.slug) {
          const newSlug = normalizeSlug(patch.slug);
          const existingSlugs = collectExistingSlugs(nextProjects, nextSubprojects);
          if (existingSlugs.has(newSlug)) {
            throw new Error(`El slug "${newSlug}" ya está en uso.`);
          }
          patch.slug = newSlug;
        }
        if (patch.year !== undefined) patch.year = String(patch.year);

        const updated = { ...current, ...patch };
        if (Array.isArray(op.appendItems) && op.appendItems.length > 0) {
          if (updated.layout === "placeholder") {
            delete updated.placeholderText;
            updated.layout = "grid";
            updated.gridClass = updated.gridClass || "editorial-grid editorial-grid--spacious";
            updated.items = [];
          }
          if (updated.layout !== "grid") {
            throw new Error(`No se puede usar appendItems en "${current.slug}" con layout "${updated.layout}".`);
          }
          updated.items = [...(updated.items || []), ...structuredClone(op.appendItems)];
        }
        validateProjectShape(updated);
        list[idx] = updated;
        summary.push(`Actualizar "${updated.name}" (${updated.slug})`);
        break;
      }

      case "reorder_project": {
        const list = resolveCategory(nextProjects, op.category);
        const fromIdx = list.findIndex(p => p.slug === op.slug);
        if (fromIdx === -1) {
          throw new Error(`No se encontró "${op.slug}" en ${op.category}.`);
        }
        const pos = Number(op.position);
        if (!Number.isInteger(pos) || pos < 1) {
          throw new Error(`Posición inválida "${op.position}".`);
        }
        const toIdx = Math.min(pos - 1, list.length - 1);
        const [moved] = list.splice(fromIdx, 1);
        list.splice(toIdx, 0, moved);
        summary.push(`Mover "${moved.name}" del #${String(fromIdx + 1).padStart(2, "0")} al #${String(toIdx + 1).padStart(2, "0")} en ${op.category}`);
        break;
      }

      case "delete_project": {
        const list = resolveCategory(nextProjects, op.category);
        const idx = list.findIndex(p => p.slug === op.slug);
        if (idx === -1) {
          throw new Error(`No se encontró "${op.slug}" en ${op.category}.`);
        }
        const dependentSubs = nextSubprojects.filter(s => s.parentSlug === op.slug);
        if (dependentSubs.length > 0) {
          throw new Error(`No se puede eliminar "${op.slug}" porque tiene subproyectos vinculados (${dependentSubs.map(s => s.slug).join(", ")}).`);
        }
        const [removed] = list.splice(idx, 1);
        summary.push(`Eliminar "${removed.name}" de ${op.category}`);
        break;
      }

      case "update_about": {
        if (typeof op.es === "string" && op.es.trim()) nextSite.about.es = op.es.trim();
        if (typeof op.en === "string" && op.en.trim()) nextSite.about.en = op.en.trim();
        summary.push("Actualizar textos de /about");
        break;
      }

      case "update_contact": {
        if (typeof op.email === "string" && op.email.trim()) nextSite.email = op.email.trim();
        if (typeof op.instagram === "string" && op.instagram.trim()) nextSite.instagram = op.instagram.trim();
        if (typeof op.vimeo === "string" && op.vimeo.trim()) nextSite.vimeo = op.vimeo.trim();
        summary.push("Actualizar datos de /contact");
        break;
      }

      case "update_selected_projects": {
        const index = Number(op.index);
        if (!Number.isInteger(index) || index < 1 || index > nextSite.home.selectedProjects.length) {
          throw new Error(`Índice de destacado inválido "${op.index}" (1..${nextSite.home.selectedProjects.length}).`);
        }
        const patch = op.patch && typeof op.patch === "object" ? structuredClone(op.patch) : {};
        nextSite.home.selectedProjects[index - 1] = {
          ...nextSite.home.selectedProjects[index - 1],
          ...patch
        };
        summary.push(`Actualizar destacado #0${index} de la home`);
        break;
      }

      default:
        throw new Error(`Operación desconocida "${op.op}".`);
    }
  }

  return {
    site: nextSite,
    projects: nextProjects,
    subprojects: nextSubprojects,
    summary
  };
}
