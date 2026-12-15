# AGENTS.md — Guía para actualizaciones asistidas por IA

Este repositorio genera un sitio 100% estático (HTML + CSS + JS) a partir de los datos en `content/`.
Ninguna página HTML generada ni los bloques `BEGIN GENERATED` de `css/` deben editarse a mano: todo cambio de contenido se hace en `content/` y se compila con `npm run build`.

---

## 1. Regla obligatoria de ramas (Git)

- **NUNCA hacer push ni commits directos a `main`.** `main` es producción (`rociogastaldi.com`).
- **SIEMPRE trabajar sobre la rama `develop`** (o una rama creada desde `develop` con PR hacia `develop`).
- Flujo estándar:
  1. Editar `content/*.json` y/o agregar assets en `assets/`.
  2. Ejecutar `npm run build` y `npm run validate` (o `npm run check`).
  3. Hacer commit y push a `develop` para que Cloudflare Pages genere la URL de preview.
  4. Solo cuando la dueña (Rocío) apruebe la preview, hacer merge de `develop` hacia `main`.

---

## 2. Estructura de datos (`content/`)

- **`content/site.json`**: configuración global (`domain`, `email`, `instagram`, `vimeo`, textos ES/EN de `/about`, y los 4 destacados `selectedProjects` de `index.html`).
- **`content/projects.json`**: objeto con dos arrays ordenados:
  - `"music"`: proyectos musicales (`01`, `02`, `03`, ...).
  - `"advertising"`: proyectos de publicidad (`01`, `02`, ...).
  - **El orden dentro del array define automáticamente** la numeración (`01`, `02`, ...), el listado en `work.html`, los enlaces de `index.html` y la paginación circular (`← Anterior` / `Siguiente →`).
- **`content/subprojects.json`**: páginas de detalle enlazadas desde proyectos `sections` (ej. `vina-del-mar`, `entre-tanta-gente`, `whats-next`).

---

## 3. Cómo agregar, editar o reordenar proyectos

### Campos base de un proyecto en `content/projects.json`

```json
{
  "slug": "nuevo-artista",
  "name": "Nuevo Artista",
  "title": "Nombre del Proyecto",
  "role": "music video",
  "year": "2026",
  "hoverImage": { "src": "assets/img/nuevo-artista-cover.jpg" },
  "workPreview": { "src": "assets/img/nuevo-artista-cover.jpg" },
  "layout": "video",
  "video": {
    "src": "https://vimeo.com/123456789",
    "title": "Nuevo Artista — Nombre del Proyecto (music video)"
  }
}
```

Notas:
- `slug`: minúsculas, números y guiones (`a-z`, `0-9`, `-`), único en todo el sitio. Genera `<slug>.html`.
- `seo` y `titleEm` son opcionales en proyectos nuevos: `scripts/build.mjs` los genera automáticamente si faltan.
- `video.src`: acepta URLs directas de Vimeo (`https://vimeo.com/123456789` o unlisted `https://vimeo.com/123456789/hash`), URLs de YouTube (`watch?v=` o `youtu.be/`) o URLs `player.vimeo.com` / `youtube-nocookie.com`.

### Formatos disponibles (`layout`)

1. **`"video"`**: un video centrado.
   - `video.stageClass` (opcional): `"video-stage--4-3"`, `"video-stage-vertical"`, etc. (si se omite usa `16:9`).
2. **`"grid"`**: grilla editorial asimétrica de 12 columnas (`items[]`).
   - Cada item puede ser:
     - Imagen: `{ "type": "image", "src": "assets/img/foto.jpg", "alt": "Descripción" }` (si se omiten `gc`, `mobile`, `ar` y `sizes`, el generador asigna automáticamente una coreografía editorial asimétrica y calcula el `aspect-ratio` real).
     - Video embebido: `{ "type": "embed", "src": "https://vimeo.com/123456789", "title": "...", "ar": "ar-16-9" }`.
     - Loop silencioso: `{ "type": "videoLoop", "src": "assets/video/loop.mp4", "poster": "assets/img/posters/loop.webp", "ariaLabel": "..." }`.
3. **`"sections"`**: múltiples secciones `#01`, `#02`, etc. (`roleOnly` + `sections[]`).
4. **`"placeholder"`**: proyecto anunciado sin material publicado (`placeholderText`).

### Reordenar proyectos
Mover el objeto dentro de `"music"` o `"advertising"` en `content/projects.json` y correr `npm run build`. Toda la numeración, `work.html`, `index.html` y `<nav class="pager">` se actualizan automáticamente.

---

## 4. Imágenes y assets

- Colocar imágenes nuevas (`.jpg` o `.png`) en `assets/img/`.
- Al correr `npm run build`, `scripts/optimize-images.mjs` usa `cwebp` para generar automáticamente en `assets/img/webp/` las variantes `.webp`, `-1200w.webp` y `-600w.webp`, y construye el `srcset` real.
- Commitear tanto `content/*.json` como los archivos nuevos en `assets/` y los HTML/CSS regenerados.

---

## 5. Comandos y validación

```bash
npm run build     # Regenera los HTML, bloques CSS generados, sitemap.xml y WebPs nuevos
npm run validate  # Verifica JSON, slugs únicos, JSON-LD, links internos y assets en disco
npm run check     # Verifica que los archivos generados estén al día (--check) + validate
```

---

## 6. Despliegue en Cloudflare Pages

- **Producción:** rama `main` (sin comando de build o `npm run check`, directorio de salida `.`).
- **Preview:** rama `develop` (cada push genera una URL de preview para revisión antes de hacer merge a `main`).
