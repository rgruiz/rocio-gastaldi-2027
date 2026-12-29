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

function validateItems(items, contextLabel) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error(`${contextLabel} requiere items no vacíos.`);
  }
  items.forEach((it, idx) => {
    if (!it || typeof it !== "object") {
      throw new Error(`Item #0${idx + 1} inválido en ${contextLabel}.`);
    }
    if (it.type === "videoLoop" && (!it.src || !String(it.src).trim())) {
      throw new Error(`El item videoLoop #0${idx + 1} en ${contextLabel} requiere "src".`);
    }
  });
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
  if (proj.layout === "grid") {
    validateItems(proj.items, `El proyecto "${proj.slug}" con layout "grid"`);
  }
  if (proj.layout === "sections") {
    if (!Array.isArray(proj.sections) || proj.sections.length === 0) {
      throw new Error(`El proyecto "${proj.slug}" con layout "sections" requiere sections no vacías.`);
    }
    proj.sections.forEach((sec, idx) => {
      if (!sec || !String(sec.title || "").trim()) {
        throw new Error(`La sección #0${idx + 1} de "${proj.slug}" requiere "title".`);
      }
      if (sec.type !== "video" && sec.type !== "grid") {
        throw new Error(`La sección #0${idx + 1} de "${proj.slug}" tiene type inválido "${sec.type}".`);
      }
      if (sec.type === "video" && (!sec.video || !sec.video.src)) {
        throw new Error(`La sección #0${idx + 1} de "${proj.slug}" requiere "video.src".`);
      }
      if (sec.type === "grid") {
        validateItems(sec.items, `La sección #0${idx + 1} de "${proj.slug}"`);
      }
    });
  }
}

function findProject(projects, category, slug) {
  if (category) {
    const list = resolveCategory(projects, category);
    const idx = list.findIndex((p) => p.slug === slug);
    if (idx === -1) throw new Error(`No se encontró "${slug}" en ${category}.`);
    return { category, list, idx, project: list[idx] };
  }
  for (const cat of ["music", "advertising"]) {
    const list = projects[cat];
    const idx = list.findIndex((p) => p.slug === slug);
    if (idx !== -1) return { category: cat, list, idx, project: list[idx] };
  }
  throw new Error(`No se encontró el proyecto "${slug}".`);
}

function parseSectionMeta(meta) {
  const m = String(meta || "").trim().match(/^#\d+\s+(.+?)\s+[—-]\s+(\d{4})$/);
  return m ? { role: m[1].trim(), year: m[2] } : { role: "", year: "" };
}

function normalizeMoreLink(moreLink) {
  if (!moreLink || typeof moreLink !== "object" || !moreLink.href) return null;
  const rawHref = String(moreLink.href).trim();
  if (!rawHref) return null;
  const href =
    rawHref.includes(".") || rawHref.includes("/") || rawHref.startsWith("#")
      ? rawHref
      : `${rawHref}.html`;
  return {
    href,
    label: String(moreLink.label || "View full project →").trim()
  };
}

function normalizeSections(sections, fallbackRole, fallbackYear) {
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new Error("El proyecto debe tener al menos 1 sección.");
  }
  return sections.map((rawSec, i) => {
    const sec = structuredClone(rawSec || {});
    const title = String(sec.title || "").trim();
    if (!title) throw new Error(`La sección #0${i + 1} requiere "title".`);

    const type = sec.type || (sec.video ? "video" : Array.isArray(sec.items) ? "grid" : "");
    if (type !== "video" && type !== "grid") {
      throw new Error(`La sección "${title}" requiere type "video" o "grid".`);
    }

    const parsed = parseSectionMeta(sec.meta);
    const role = String(sec.role || parsed.role || fallbackRole || "creative direction").trim();
    const year = String(sec.year || parsed.year || fallbackYear || new Date().getFullYear()).trim();
    const meta = `#${String(i + 1).padStart(2, "0")} ${role} — ${year}`;

    const out = { meta, title };
    const link = normalizeMoreLink(sec.moreLink);
    if (link) out.moreLink = link;

    const isLast = i === sections.length - 1;
    if (sec.sectionClass === "project-section--last") {
      out.sectionClass = isLast ? "project-section--last" : "project-section";
    } else if (!isLast) {
      out.sectionClass = sec.sectionClass || "project-section";
    }

    out.type = type;
    if (type === "video") {
      if (!sec.video || !sec.video.src) {
        throw new Error(`La sección "${title}" con type "video" requiere "video.src".`);
      }
      out.video = {
        ...sec.video,
        title: String(sec.video.title || title).trim()
      };
    } else {
      validateItems(sec.items, `La sección "${title}" con type "grid"`);
      out.gridClass = sec.gridClass || "g editorial-grid";
      out.items = sec.items;
    }
    return out;
  });
}

function wrapLegacyProjectAsSection(project, overrides = {}) {
  const title = String(overrides.title || project.title || project.name).trim();
  const role = String(overrides.role || project.role || "creative direction").trim();
  const year = String(overrides.year || project.year || "").trim();
  if (project.layout === "video") {
    return { title, role, year, type: "video", video: structuredClone(project.video) };
  }
  if (project.layout === "grid") {
    return {
      title,
      role,
      year,
      type: "grid",
      gridClass: project.gridClass || "g editorial-grid",
      items: structuredClone(project.items)
    };
  }
  throw new Error(`No se puede envolver layout "${project.layout}" como sección.`);
}

function computeFallbackNextLink(projects, subprojects, sub) {
  const siblings = subprojects.filter((s) => s.parentSlug === sub.parentSlug && s.slug !== sub.slug);
  if (siblings.length > 0) {
    return { href: `${siblings[0].slug}.html`, label: siblings[0].title };
  }
  const { list, idx } = findProject(projects, null, sub.parentSlug);
  const nextProj = list[(idx + 1) % list.length];
  return { href: `${nextProj.slug}.html`, label: nextProj.name, projectSlug: nextProj.slug };
}

function repairDeletedSubprojectLinks(projects, subprojects, removedSlug) {
  const href = `${removedSlug}.html`;
  for (const cat of ["music", "advertising"]) {
    for (const p of projects[cat]) {
      if (p.layout === "sections" && Array.isArray(p.sections)) {
        for (const sec of p.sections) {
          if (sec.moreLink && sec.moreLink.href === href) {
            delete sec.moreLink;
          }
        }
      }
    }
  }
  for (const s of subprojects) {
    if (s.nextLink && s.nextLink.href === href) {
      s.nextLink = computeFallbackNextLink(projects, subprojects, s);
    }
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

function normalizePreviewImage(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "string") {
    const src = val.trim();
    return src ? { src } : null;
  }
  if (typeof val === "object") {
    const src = String(val.src || "").trim();
    return src ? { ...val, src } : null;
  }
  return null;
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
        rawProj.hoverImage = normalizePreviewImage(rawProj.hoverImage);
        rawProj.workPreview = normalizePreviewImage(rawProj.workPreview);

        const existingSlugs = collectExistingSlugs(nextProjects, nextSubprojects);
        if (existingSlugs.has(slug)) {
          throw new Error(`Ya existe un proyecto o página con el slug "${slug}".`);
        }

        if (rawProj.layout === "sections") {
          rawProj.sections = normalizeSections(rawProj.sections, rawProj.role, rawProj.year);
          rawProj.roleOnly = rawProj.roleOnly || rawProj.role;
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
        if ("hoverImage" in patch) patch.hoverImage = normalizePreviewImage(patch.hoverImage);
        if ("workPreview" in patch) patch.workPreview = normalizePreviewImage(patch.workPreview);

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

      case "convert_to_sections": {
        const { project } = findProject(nextProjects, op.category, op.slug);
        const incoming = Array.isArray(op.sections) ? op.sections : [];
        let combined;
        if (project.layout === "sections") {
          if (incoming.length === 0) {
            throw new Error(`"${project.slug}" ya tiene layout "sections".`);
          }
          combined = [...project.sections, ...incoming];
        } else if (project.layout === "video" || project.layout === "grid") {
          const firstSec = wrapLegacyProjectAsSection(project, {
            title: op.firstSectionTitle,
            role: op.firstSectionRole,
            year: op.firstSectionYear
          });
          combined = [firstSec, ...incoming];
        } else {
          if (incoming.length === 0) {
            throw new Error(`Al convertir "${project.slug}" desde placeholder debés indicar al menos 1 sección.`);
          }
          combined = incoming;
        }
        delete project.video;
        delete project.items;
        delete project.placeholderText;
        delete project.gridClass;
        delete project.title;
        project.layout = "sections";
        project.roleOnly = String(op.roleOnly || project.roleOnly || project.role).trim();
        project.sections = normalizeSections(combined, project.role, project.year);
        validateProjectShape(project);
        summary.push(`Convertir "${project.name}" a múltiples secciones (${project.sections.length} secciones)`);
        break;
      }

      case "add_section": {
        const { project } = findProject(nextProjects, op.category, op.slug);
        const newSec = op.section && typeof op.section === "object" ? structuredClone(op.section) : null;
        if (!newSec) throw new Error("add_section requiere el objeto 'section'.");

        if (project.layout === "video" || project.layout === "grid") {
          const firstSec = wrapLegacyProjectAsSection(project);
          delete project.video;
          delete project.items;
          delete project.gridClass;
          delete project.title;
          project.layout = "sections";
          project.roleOnly = String(project.roleOnly || project.role).trim();
          project.sections = [firstSec];
        } else if (project.layout === "placeholder") {
          delete project.placeholderText;
          delete project.title;
          project.layout = "sections";
          project.roleOnly = String(project.roleOnly || project.role).trim();
          project.sections = [];
        }

        const idx = clampPosition(op.position, project.sections.length);
        project.sections.splice(idx, 0, newSec);
        project.sections = normalizeSections(project.sections, project.role, project.year);
        validateProjectShape(project);
        summary.push(`Agregar sección #0${idx + 1} "${project.sections[idx].title}" en ${project.name}`);
        break;
      }

      case "update_section": {
        const { project } = findProject(nextProjects, op.category, op.slug);
        if (project.layout !== "sections" || !Array.isArray(project.sections)) {
          throw new Error(`El proyecto "${project.slug}" no tiene secciones.`);
        }
        const index = Number(op.index);
        if (!Number.isInteger(index) || index < 1 || index > project.sections.length) {
          throw new Error(`Índice de sección inválido "${op.index}" en ${project.slug} (1..${project.sections.length}).`);
        }
        const currentSec = project.sections[index - 1];
        const parsed = parseSectionMeta(currentSec.meta);
        const patch = op.patch && typeof op.patch === "object" ? structuredClone(op.patch) : {};
        const merged = {
          role: parsed.role || project.role,
          year: parsed.year || project.year,
          ...currentSec,
          ...patch
        };
        if (patch.moreLink === null) {
          delete merged.moreLink;
        }
        if (Array.isArray(op.appendItems) && op.appendItems.length > 0) {
          if (merged.type !== "grid") {
            throw new Error(`No se puede usar appendItems en la sección "${merged.title}" (type "${merged.type}").`);
          }
          merged.items = [...(merged.items || []), ...structuredClone(op.appendItems)];
        }
        project.sections[index - 1] = merged;
        project.sections = normalizeSections(project.sections, project.role, project.year);
        validateProjectShape(project);
        summary.push(`Actualizar sección #0${index} "${project.sections[index - 1].title}" en ${project.name}`);
        break;
      }

      case "reorder_sections": {
        const { project } = findProject(nextProjects, op.category, op.slug);
        if (project.layout !== "sections" || !Array.isArray(project.sections)) {
          throw new Error(`El proyecto "${project.slug}" no tiene secciones.`);
        }
        const current = project.sections;
        if (Array.isArray(op.order)) {
          if (op.order.length !== current.length) {
            throw new Error(`"order" debe incluir las ${current.length} secciones actuales de ${project.slug}.`);
          }
          const used = new Set();
          const reordered = op.order.map((ref) => {
            let matchIdx = -1;
            if (typeof ref === "number" || /^\d+$/.test(String(ref).trim())) {
              const num = Number(ref);
              if (Number.isInteger(num) && num >= 1 && num <= current.length) matchIdx = num - 1;
            } else {
              const key = String(ref || "").trim().toLowerCase();
              matchIdx = current.findIndex((s) => s.title.toLowerCase() === key);
            }
            if (matchIdx === -1) throw new Error(`No se encontró la sección "${ref}" en ${project.slug}.`);
            if (used.has(matchIdx)) throw new Error(`La sección "${ref}" está repetida en "order".`);
            used.add(matchIdx);
            return current[matchIdx];
          });
          project.sections = normalizeSections(reordered, project.role, project.year);
          summary.push(`Reordenar secciones de ${project.name}`);
        } else {
          const from = Number(op.from);
          const to = Number(op.to);
          if (
            !Number.isInteger(from) || !Number.isInteger(to) ||
            from < 1 || from > current.length || to < 1 || to > current.length
          ) {
            throw new Error(`Posiciones inválidas (from=${op.from}, to=${op.to}) en secciones de ${project.slug}.`);
          }
          const [moved] = current.splice(from - 1, 1);
          current.splice(to - 1, 0, moved);
          project.sections = normalizeSections(current, project.role, project.year);
          summary.push(`Mover sección "${moved.title}" de #0${from} a #0${to} en ${project.name}`);
        }
        break;
      }

      case "delete_section": {
        const { project } = findProject(nextProjects, op.category, op.slug);
        if (project.layout !== "sections" || !Array.isArray(project.sections)) {
          throw new Error(`El proyecto "${project.slug}" no tiene secciones.`);
        }
        if (project.sections.length <= 1) {
          throw new Error(`No se puede eliminar la última sección de "${project.slug}" (debe quedar al menos 1).`);
        }
        const index = Number(op.index);
        if (!Number.isInteger(index) || index < 1 || index > project.sections.length) {
          throw new Error(`Índice de sección inválido "${op.index}" en ${project.slug} (1..${project.sections.length}).`);
        }
        const target = project.sections[index - 1];
        const linkedHref = target.moreLink?.href;
        const linkedIdx = linkedHref
          ? nextSubprojects.findIndex((s) => `${s.slug}.html` === linkedHref)
          : -1;
        if (linkedIdx !== -1) {
          if (!op.deleteLinkedSubproject) {
            throw new Error(
              `La sección "${target.title}" enlaza al subproyecto "${nextSubprojects[linkedIdx].slug}". Confirmá si también querés eliminarlo.`
            );
          }
          const [removedSub] = nextSubprojects.splice(linkedIdx, 1);
          repairDeletedSubprojectLinks(nextProjects, nextSubprojects, removedSub.slug);
        }
        project.sections.splice(index - 1, 1);
        project.sections = normalizeSections(project.sections, project.role, project.year);
        summary.push(`Eliminar sección #0${index} "${target.title}" de ${project.name}`);
        break;
      }

      case "add_subproject": {
        const { project: parent } = findProject(nextProjects, op.category, op.parentSlug);
        const rawSub = op.subproject && typeof op.subproject === "object"
          ? structuredClone(op.subproject)
          : {
              slug: op.slug,
              title: op.title,
              role: op.role,
              year: op.year,
              items: structuredClone(op.items),
              backLabel: op.backLabel,
              nextLink: op.nextLink,
              compactHead: op.compactHead
            };
        const title = String(rawSub.title || "").trim();
        if (!title) throw new Error("El subproyecto requiere 'title'.");
        const slug = normalizeSlug(rawSub.slug || title);
        const existingSlugs = collectExistingSlugs(nextProjects, nextSubprojects);
        if (!slug || existingSlugs.has(slug)) {
          throw new Error(`El slug de subproyecto "${slug}" ya está en uso o es inválido.`);
        }
        validateItems(rawSub.items, `El subproyecto "${slug}"`);

        const subObj = {
          slug,
          parentSlug: parent.slug,
          parentName: String(rawSub.parentName || parent.name).trim(),
          role: String(rawSub.role || parent.role).trim(),
          year: String(rawSub.year || parent.year).trim(),
          title,
          pagerSize: rawSub.pagerSize || "lg",
          backLabel: String(rawSub.backLabel || `Back to ${parent.name}`).trim(),
          gridClass: rawSub.gridClass || "g editorial-grid",
          items: rawSub.items
        };
        if (rawSub.compactHead) subObj.compactHead = true;
        subObj.nextLink = rawSub.nextLink && rawSub.nextLink.href
          ? rawSub.nextLink
          : computeFallbackNextLink(nextProjects, nextSubprojects, subObj);

        if (op.sectionIndex !== undefined && op.sectionIndex !== null) {
          if (parent.layout !== "sections" || !Array.isArray(parent.sections)) {
            throw new Error(`"${parent.slug}" no tiene secciones para vincular sectionIndex=${op.sectionIndex}.`);
          }
          const secIdx = Number(op.sectionIndex);
          if (!Number.isInteger(secIdx) || secIdx < 1 || secIdx > parent.sections.length) {
            throw new Error(`sectionIndex inválido "${op.sectionIndex}" en ${parent.slug} (1..${parent.sections.length}).`);
          }
          parent.sections[secIdx - 1].moreLink = {
            href: `${slug}.html`,
            label: String(op.moreLabel || "View full project →").trim()
          };
        }

        nextSubprojects.push(subObj);
        summary.push(`Crear subproyecto "${subObj.title}" (${subObj.slug}.html) vinculado a ${parent.name}`);
        break;
      }

      case "update_subproject": {
        const subSlug = String(op.slug || "").trim();
        const idx = nextSubprojects.findIndex((s) => s.slug === subSlug);
        if (idx === -1) throw new Error(`No se encontró el subproyecto "${subSlug}".`);
        const current = nextSubprojects[idx];
        const patch = op.patch && typeof op.patch === "object" ? structuredClone(op.patch) : {};
        if (patch.year !== undefined) patch.year = String(patch.year);
        const updated = { ...current, ...patch, slug: current.slug };
        if (Array.isArray(op.appendItems) && op.appendItems.length > 0) {
          updated.items = [...(updated.items || []), ...structuredClone(op.appendItems)];
        }
        validateItems(updated.items, `El subproyecto "${subSlug}"`);
        nextSubprojects[idx] = updated;
        summary.push(`Actualizar subproyecto "${updated.title}" (${updated.slug}.html)`);
        break;
      }

      case "delete_subproject": {
        const subSlug = String(op.slug || "").trim();
        const idx = nextSubprojects.findIndex((s) => s.slug === subSlug);
        if (idx === -1) throw new Error(`No se encontró el subproyecto "${subSlug}".`);
        const [removed] = nextSubprojects.splice(idx, 1);
        repairDeletedSubprojectLinks(nextProjects, nextSubprojects, removed.slug);
        summary.push(`Eliminar subproyecto "${removed.title}" (${removed.slug}.html)`);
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
