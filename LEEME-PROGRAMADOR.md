# Rocío Gastaldi — web (maqueta navegable)

Maqueta estática en HTML + CSS, exportada desde el diseño. Sirve como referencia de diseño, contenidos y navegación. Antes de publicarla hace falta revisarla y terminarla (ver "Pendientes").

## Cómo verla
Abrir `index.html` en Chrome o Safari. No hace falta servidor. Los embeds de Vimeo y YouTube necesitan conexión a internet.

## Estructura
```
index.html               Home: logo, bio corta, (selected artists) con hover de imagen, (selected projects)
work.html                Listado de proyectos con pestañas music / advertising y preview al hover
about.html               Bio ES / EN
contact.html             email / instagram / vimeo
<artista>.html           Una página por artista (19 en total, por ejemplo lali.html y dillom.html)
sebastian-yatra.html     Artista con varios proyectos, que lleva a vina-del-mar.html y entre-tanta-gente.html
taichu.html              Lleva a whats-next.html
ad-*.html                Proyectos de publicidad (Gatorade, Burger King, Smirnoff, Quilmes, Beldent)
css/                     Hojas de estilo externas: base.css, home.css, work.css, projects.css, responsive.css
js/main.js               Script compartido de reproducción automática silenciosa para los loops de video
assets/img/              Imágenes originales (.jpg/.png), logo (.svg) y tarjeta Open Graph (og-image.png)
assets/img/webp/         Variantes WebP responsivas (600w, 1200w y full) usadas en srcset
assets/img/posters/      Posters .webp del fotograma inicial para los 15 loops de video
assets/video/            Loops (.mp4) optimizados para web (sin audio, H.264)
favicon.svg / .ico       Favicon monograma editorial "RG" (+ apple-touch-icon.png 180x180)
sitemap.xml / robots.txt Sitemap XML (31 URLs) y reglas de rastreo para buscadores
```

## Notas técnicas
- **Tipografía:** Helvetica Neue del sistema, con fallback a Helvetica y Arial. No hay webfont cargada. Para que se vea igual en todos los equipos conviene licenciar y servir Helvetica Neue o Neue Haas Grotesk.
- **Nombres estirados:** el efecto es `transform: scaleY(2.6)` con `text-box: trim-both cap alphabetic`. `text-box` es una propiedad nueva (Chrome 133+ y Safari 18.2+). En Firefox el nombre puede quedar desalineado, así que hay que revisarlo o usar un fallback.
- **Videos de Vimeo y YouTube:** son iframes con `aspect-ratio`. El ancho máximo depende de la altura de la ventana, para que el video nunca supere la pantalla.
- **Loops tipo GIF:** son `<video muted loop playsinline preload="none">` en H.264, sin audio, con `poster` en WebP y `data-src`. `js/main.js` usa `IntersectionObserver` para cargar el `.mp4` al acercarse al viewport (`350px`) y pausarlo cuando sale lejos de la vista, reforzando `play()` al entrar.
- **Hover de la home y de Work:** está hecho solo con CSS. En Work se usa `:has()`, soportado en Chrome, Safari y Firefox 121+.
- **Pestañas music / advertising en Work:** también son solo CSS, con inputs radio ocultos y labels.
- **Grillas de proyecto (Chita, Dillom, what's next?, Viña, ETG):** usan CSS grid de 12 columnas con clases de posicionamiento (`.gc-*`) y desplazamiento vertical (`.mt-*`) en desktop, y coreografía asimétrica (`.m-*`) en mobile.
- **Estilos:** todo el CSS vive en `css/` (`base.css`, `home.css`, `work.css`, `projects.css` y `responsive.css` para tablet `<= 1024px` y mobile `<= 680px`), sin bloques `<style>` ni estilos inline en los HTML.

## Pendientes / a revisar
1. **Responsive / mobile:** implementado en `css/responsive.css` para tablet (`<= 1024px`) y mobile (`<= 680px`) manteniendo la estética editorial asimétrica y escalonada, ajuste dinámico de títulos estirados (`scaleY(2.6)`) y layout legible en `work.html`, `about.html` y `contact.html`. *(Ítem resuelto; conviene validar en dispositivos físicos iOS/Android al publicar).*
2. **Contenidos que faltan:**
   - Imagen de hover para Nathy Peluso, Ca7riel & Paco Amoroso, 1915, Broke Carrey, Ecko x Cazzu y los proyectos de advertising.
   - Contenido del show de Saramalacara (Estadio Obras), que se carga después del 18/12.
3. **Optimización:** implementado: imágenes convertidas a WebP (`600w`, `1200w` y tamaño completo) con `srcset` y `sizes` reales en `assets/img/webp/`, `loading="lazy" decoding="async"` en previews ocultos y piezas fuera del pliegue (`fetchpriority="high"` en el primer recurso visible), `15` posters `.webp` en `assets/img/posters/`, recompresión de los `5` `.mp4` de mayor bitrate y carga/reproducción diferida con `IntersectionObserver` en `js/main.js`. *(Ítem resuelto).*
4. **SEO y meta:** implementado en las `31` páginas con dominio base `https://rociogastaldi.com`: `<title>` y `<meta name="description">` únicos, `<link rel="canonical">`, Open Graph (`assets/img/og-image.png` `1200×630`), Twitter/X Cards (`summary_large_image`), favicons (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png`), datos estructurados JSON-LD (`Schema.org` `Person`, `WebSite`, `CollectionPage`, `ProfilePage`, `ContactPage`, `CreativeWork` + `BreadcrumbList`), `/sitemap.xml` y `/robots.txt`. *(Ítem resuelto; si el dominio final cambia, actualizar la URL base en los HTML, `sitemap.xml` y `robots.txt`).*
5. **Accesibilidad:** implementado en las `31` páginas y `css/`: contraste WCAG AA (`>= 4.5:1`) en todos los grises de texto, foco visible (`:focus-visible`) en enlaces, filas, pestañas `music / advertising` y previews por teclado, skip-link (`Skip to content`), landmarks `<main>`/`<nav>` y `<h1>` completo, `title` en los `25` `<iframe>`, `aria-label` en los `17` loops `<video>`, `aria-hidden="true"` en previews decorativos y respeto de `prefers-reduced-motion`. *(Ítem resuelto).*
6. **Hosting:** son archivos estáticos, así que sirve cualquier hosting estático (Netlify, Vercel, Cloudflare Pages, etc.). Si se prefiere un CMS para cargar proyectos sin tocar código, se puede migrar la estructura.
7. **Vimeo / reproductor minimalista:** con la cuenta gratuita actual no es posible ocultar la barra ni el logo nativo del player (Vimeo ignora `controls=0` y no conviene superponer Plyr para evitar doble barra de controles; los `24` embeds ya usan `?title=0&byline=0&portrait=0&dnt=1`). Para implementar un reproductor minimalista propio (solo play/pause, barra de progreso, volumen y pantalla completa, con Plyr o controles a medida) hay dos caminos: (a) pasar a un plan pago de Vimeo (habilita `controls=0` y restricción de embeds al dominio), o (b) migrar los videos a un servicio de streaming HLS económico sin branding (como Bunny Stream o Cloudflare Stream) y servirlos en `<video>` con Plyr/controles propios.
