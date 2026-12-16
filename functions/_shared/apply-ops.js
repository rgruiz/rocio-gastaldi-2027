const VALID_LAYOUTS = new Set(["video", "grid", "sections", "placeholder"]);

export const SELECTED_SLOTS = [
  { wrapperClass: "m-left-wide gc-1-8", ar: "ar-16-9", sizes: "(max-width: 680px) 85vw, 63vw" },
  { wrapperClass: "t-stagger-lg m-right gc-9-4 mt-120", ar: "ar-4-5", sizes: "(max-width: 680px) 70vw, 31vw" },
  { wrapperClass: "m-left gc-1-4", ar: "ar-4-5", sizes: "(max-width: 680px) 70vw, 31vw" },
  { wrapperClass: "t-stagger-sm m-right-wide gc-5-8 mt-72", ar: "ar-16-9", sizes: "(max-width: 680px) 85vw, 63vw" }
];

export function normalizeSelectedProjects(list) {
  return list.map((item, i) => {
    const slot = SELECTED_SLOTS[i % SELECTED_SLOTS.length];
    const existingPos =
      String(item.imageClass || "")
        .split(/\s+/)
        .find((c) => /^pos-/.test(c)) ||
      (typeof item.pos === "string" && /^pos-/.test(item.pos.trim()) ? item.pos.trim() : "");
    const title = String(item.title || "").trim();
    const subtitle = String(item.subtitle || "").trim();
    const image = String(item.image || "").trim();
    const rawHref = String(item.href || "").trim();
    if (!title) throw new Error(`El destacado #0${i + 1} requiere "title".`);
    if (!image) throw new Error(`El destacado #0${i + 1} requiere "image".`);
    if (!rawHref) throw new Error(`El destacado #0${i + 1} requiere "href".`);
    const href =
      rawHref.includes(".") || rawHref.includes("/") || rawHref.startsWith("#")
        ? rawHref
        : `${rawHref}.html`;
    const alt = String(item.alt || "").trim() || `${title}${subtitle ? ` — ${subtitle}` : ""}`;
    return {
      href,
      title,
      subtitle,
      image,
      imageClass: existingPos ? `${slot.ar} ${existingPos}` : slot.ar,
      sizes: slot.sizes,
      alt,
      wrapperClass: slot.wrapperClass
    };
  });
}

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
        nextSite.home.selectedProjects = normalizeSelectedProjects(nextSite.home.selectedProjects);
        summary.push(`Actualizar destacado #0${index} de la home`);
        break;
      }

      case "add_selected_project": {
        const raw = op.project && typeof op.project === "object" ? structuredClone(op.project) : {
          href: op.href,
          title: op.title,
          subtitle: op.subtitle,
          image: op.image,
          alt: op.alt,
          pos: op.pos
        };
        const idx = clampPosition(op.position, nextSite.home.selectedProjects.length);
        nextSite.home.selectedProjects.splice(idx, 0, raw);
        nextSite.home.selectedProjects = normalizeSelectedProjects(nextSite.home.selectedProjects);
        summary.push(`Agregar "${nextSite.home.selectedProjects[idx].title}" a destacados de portada (#0${idx + 1})`);
        break;
      }

      case "reorder_selected_projects": {
        const current = nextSite.home.selectedProjects;
        if (Array.isArray(op.order)) {
          if (op.order.length !== current.length) {
            throw new Error(`"order" debe incluir los ${current.length} destacados actuales.`);
          }
          const used = new Set();
          const reordered = op.order.map((ref) => {
            let matchIdx = -1;
            if (typeof ref === "number" || /^\d+$/.test(String(ref).trim())) {
              const num = Number(ref);
              if (Number.isInteger(num) && num >= 1 && num <= current.length) {
                matchIdx = num - 1;
              }
            } else {
              const key = String(ref || "").trim().toLowerCase();
              const slugKey = key.replace(/\.html$/, "");
              matchIdx = current.findIndex(
                (item) =>
                  item.href.toLowerCase() === key ||
                  item.href.toLowerCase().replace(/\.html$/, "") === slugKey ||
                  item.title.toLowerCase() === key
              );
            }
            if (matchIdx === -1) {
              throw new Error(`No se encontró el destacado "${ref}" para reordenar.`);
            }
            if (used.has(matchIdx)) {
              throw new Error(`El destacado "${ref}" está repetido en "order".`);
            }
            used.add(matchIdx);
            return current[matchIdx];
          });
          nextSite.home.selectedProjects = normalizeSelectedProjects(reordered);
          summary.push("Reordenar proyectos destacados de portada");
        } else {
          const from = Number(op.from);
          const to = Number(op.to);
          if (
            !Number.isInteger(from) ||
            !Number.isInteger(to) ||
            from < 1 ||
            from > current.length ||
            to < 1 ||
            to > current.length
          ) {
            throw new Error(`Posiciones inválidas (from=${op.from}, to=${op.to}) en destacados.`);
          }
          const [moved] = current.splice(from - 1, 1);
          current.splice(to - 1, 0, moved);
          nextSite.home.selectedProjects = normalizeSelectedProjects(current);
          summary.push(`Mover destacado "${moved.title}" de #0${from} a #0${to} en portada`);
        }
        break;
      }

      case "delete_selected_project": {
        const current = nextSite.home.selectedProjects;
        if (current.length <= 1) {
          throw new Error("No se puede quitar el último destacado de la portada (debe quedar al menos 1).");
        }
        let targetIdx = -1;
        if (op.index !== undefined && op.index !== null) {
          const idx = Number(op.index);
          if (!Number.isInteger(idx) || idx < 1 || idx > current.length) {
            throw new Error(`Índice de destacado inválido "${op.index}" (1..${current.length}).`);
          }
          targetIdx = idx - 1;
        } else {
          const key = String(op.href || op.slug || op.title || "").trim().toLowerCase();
          const slugKey = key.replace(/\.html$/, "");
          targetIdx = current.findIndex(
            (item) =>
              item.href.toLowerCase() === key ||
              item.href.toLowerCase().replace(/\.html$/, "") === slugKey ||
              item.title.toLowerCase() === key
          );
          if (targetIdx === -1) {
            throw new Error(`No se encontró el destacado "${key || op.index}" en portada.`);
          }
        }
        const [removed] = current.splice(targetIdx, 1);
        nextSite.home.selectedProjects = normalizeSelectedProjects(current);
        summary.push(`Quitar "${removed.title}" de destacados de portada`);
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
