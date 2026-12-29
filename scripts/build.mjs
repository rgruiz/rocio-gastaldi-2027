import fs from "node:fs";
import path from "node:path";
import { ensurePosterWebp, getWebpDimensions, getWebpInfo } from "./optimize-images.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const CHECK_MODE = process.argv.includes("--check");

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

function esc(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function capFirst(str) {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Normalizes Vimeo/YouTube URLs so Rocío/AI can paste standard share links
 * (e.g. https://vimeo.com/123456789 or https://vimeo.com/123456789/hash)
 * or full player embed URLs.
 */
function normalizeEmbedUrl(rawUrl) {
  const url = String(rawUrl).trim();
  if (url.includes("player.vimeo.com/video/") || url.includes("youtube-nocookie.com/embed/")) {
    return url;
  }
  const vimeoUnlisted = url.match(/^https?:\/\/(?:www\.)?vimeo\.com\/(\d+)\/([a-zA-Z0-9]+)/);
  if (vimeoUnlisted) {
    return `https://player.vimeo.com/video/${vimeoUnlisted[1]}?h=${vimeoUnlisted[2]}&title=0&byline=0&portrait=0&dnt=1`;
  }
  const vimeoSimple = url.match(/^https?:\/\/(?:www\.)?vimeo\.com\/(\d+)/);
  if (vimeoSimple) {
    return `https://player.vimeo.com/video/${vimeoSimple[1]}?title=0&byline=0&portrait=0&dnt=1`;
  }
  const ytShort = url.match(/^https?:\/\/youtu\.be\/([a-zA-Z0-9_-]+)/);
  if (ytShort) {
    return `https://www.youtube-nocookie.com/embed/${ytShort[1]}?rel=0`;
  }
  const ytWatch = url.match(/^https?:\/\/(?:www\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]+)/);
  if (ytWatch) {
    return `https://www.youtube-nocookie.com/embed/${ytWatch[1]}?rel=0`;
  }
  return url;
}

/**
 * Estimates --title-em for stretched display titles when omitted on new projects.
 */
function estimateTitleEm(name) {
  let em = 0;
  for (const ch of name) {
    if ("ilI1.,' ".includes(ch)) em += 0.28;
    else if ("mwMW".includes(ch)) em += 0.72;
    else if (ch === ch.toUpperCase() && ch !== ch.toLowerCase()) em += 0.58;
    else em += 0.48;
  }
  return Math.max(1.4, Number(em.toFixed(2)));
}

const STANDARD_RATIOS = [
  { cls: "ar-16-9", ratio: 16 / 9 },
  { cls: "ar-3-2", ratio: 3 / 2 },
  { cls: "ar-4-3", ratio: 4 / 3 },
  { cls: "ar-1-1", ratio: 1 },
  { cls: "ar-4-5", ratio: 4 / 5 },
  { cls: "ar-3-4", ratio: 3 / 4 },
  { cls: "ar-2-3", ratio: 2 / 3 },
  { cls: "ar-3-5", ratio: 3 / 5 },
  { cls: "ar-9-16", ratio: 9 / 16 },
  { cls: "ar-21-9", ratio: 21 / 9 }
];

function closestAspectClass(width, height) {
  if (!width || !height) return "ar-3-2";
  const r = width / height;
  let best = STANDARD_RATIOS[0];
  let bestDiff = Infinity;
  for (const cand of STANDARD_RATIOS) {
    const diff = Math.abs(r - cand.ratio);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = cand;
    }
  }
  return best.cls;
}

const AUTO_GRID_SLOTS = [
  { gc: "gc-1-7", mobile: "m-left-wide", stagger: null, sizes: "(max-width: 680px) 85vw, 55vw", fetchpriority: "high" },
  { gc: "gc-8-5", mobile: "m-right", stagger: "mt-36", sizes: "(max-width: 680px) 70vw, 39vw" },
  { gc: "gc-1-8", mobile: "m-full", stagger: null, sizes: "(max-width: 680px) 92vw, 63vw" },
  { gc: "gc-9-4", mobile: "m-center", stagger: "mt-36", sizes: "(max-width: 680px) 62vw, 31vw" },
  { gc: "gc-1-6", mobile: "m-left-wide", stagger: null, sizes: "(max-width: 680px) 85vw, 47vw" },
  { gc: "gc-7-3", mobile: "m-pair-l", stagger: "mt-36", sizes: "(max-width: 680px) 46vw, 23vw" },
  { gc: "gc-10-3", mobile: "m-pair-r", stagger: null, sizes: "(max-width: 680px) 46vw, 23vw" },
  { gc: "gc-1-4", mobile: "m-left", stagger: null, sizes: "(max-width: 680px) 70vw, 31vw" },
  { gc: "gc-5-4", mobile: "m-right", stagger: "mt-36", sizes: "(max-width: 680px) 70vw, 31vw" },
  { gc: "gc-9-4", mobile: "m-left-wide", stagger: "mt-60", sizes: "(max-width: 680px) 85vw, 31vw" }
];

function personSchema(site) {
  return {
    "@type": "Person",
    "@id": `${site.domain}/#person`,
    name: site.person.name,
    url: `${site.domain}/`,
    jobTitle: site.person.jobTitle,
    description: site.person.description,
    email: `mailto:${site.email}`,
    address: {
      "@type": "PostalAddress",
      addressLocality: site.person.addressLocality,
      addressCountry: site.person.addressCountry
    },
    sameAs: [site.instagram, site.vimeo]
  };
}

function renderHead({ site, title, description, canonical, ogType = "website", ogLocaleAlt = null, stylesheets, jsonLd }) {
  const lines = [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="author" content="${esc(site.author)}">`,
    '<meta name="robots" content="index, follow">',
    '<meta name="theme-color" content="#ffffff">',
    `<link rel="canonical" href="${esc(canonical)}">`,
    '<link rel="icon" href="favicon.ico" sizes="32x32">',
    '<link rel="icon" href="favicon.svg" type="image/svg+xml">',
    '<link rel="apple-touch-icon" href="apple-touch-icon.png">',
    `<meta property="og:site_name" content="${esc(site.siteName)}">`,
    `<meta property="og:type" content="${esc(ogType)}">`,
    '<meta property="og:locale" content="en_US">',
    ...(ogLocaleAlt ? [`<meta property="og:locale:alternate" content="${esc(ogLocaleAlt)}">`] : []),
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta property="og:image" content="${esc(site.ogImage)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:type" content="image/png">',
    `<meta property="og:image:alt" content="${esc(site.siteName)} — ${esc(site.tagline)}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    `<meta name="twitter:image" content="${esc(site.ogImage)}">`,
    `<meta name="twitter:image:alt" content="${esc(site.siteName)} — ${esc(site.tagline)}">`,
    ...stylesheets.map(href => `<link rel="stylesheet" href="${href}">`),
    `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`,
    "</head>"
  ];
  return lines.join("\n");
}

function renderSiteHeader(active = null) {
  const link = (href, label) => {
    const cls = active === href ? ' class="is-active"' : "";
    return `<a${cls} href="${href}">${label}</a>`;
  };
  return `<header class="site-header"><a class="site-logo" href="index.html"><img src="assets/img/rocio-gastaldi-logo.svg" alt="Rocio Gastaldi — home"></a><nav aria-label="Primary">${link("work.html", "Work")}${link("about.html", "About")}${link("contact.html", "Contact")}</nav></header>`;
}

function renderImgAttr(info, { cls, sizes, alt, fetchpriority, loading }) {
  const attrs = [];
  if (cls) attrs.push(`class="${esc(cls)}"`);
  attrs.push(`src="${esc(info.src)}"`);
  if (info.srcset) attrs.push(`srcset="${esc(info.srcset)}"`);
  if (sizes) attrs.push(`sizes="${esc(sizes)}"`);
  if (fetchpriority) attrs.push(`fetchpriority="${esc(fetchpriority)}"`);
  if (loading) attrs.push(`loading="${esc(loading)}"`);
  attrs.push('decoding="async"');
  attrs.push(`alt="${esc(alt)}"`);
  return `<img ${attrs.join(" ")}>`;
}

function renderGridItem(rawItem, index) {
  const slot = AUTO_GRID_SLOTS[index % AUTO_GRID_SLOTS.length];
  const gc = rawItem.gc || slot.gc;
  const mobile = rawItem.mobile || slot.mobile;
  const stagger = rawItem.stagger !== undefined ? rawItem.stagger : slot.stagger;
  const wrapClasses = [mobile, ...(rawItem.type === "signature" ? ["sig-wrap"] : []), gc, ...(stagger ? [stagger] : [])].filter(Boolean).join(" ");

  if (rawItem.type === "signature") {
    const info = getWebpInfo(rawItem.src, ROOT, { checkOnly: CHECK_MODE });
    const w = rawItem.width || info.width;
    const h = rawItem.height || info.height;
    return `<div class="${wrapClasses}"><img src="${esc(info.src)}" width="${w}" height="${h}" loading="${rawItem.loading || "lazy"}" decoding="async" alt="${esc(rawItem.alt)}"></div>`;
  }

  if (rawItem.type === "embed") {
    const embedSrc = normalizeEmbedUrl(rawItem.src);
    const ar = rawItem.ar || "ar-16-9";
    const isYt = embedSrc.includes("youtube");
    const allow = isYt
      ? "autoplay; fullscreen; picture-in-picture; encrypted-media"
      : "autoplay; fullscreen; picture-in-picture";
    return `<div class="${wrapClasses}"><div class="grid-embed ${ar}"><iframe title="${esc(rawItem.title || "Project video")}" src="${esc(embedSrc)}" allow="${allow}" allowfullscreen loading="lazy"></iframe></div></div>`;
  }

  if (rawItem.type === "videoLoop") {
    const posterSrc = rawItem.poster ? ensurePosterWebp(rawItem.poster, ROOT, { checkOnly: CHECK_MODE }) : "";
    let ar = rawItem.ar;
    if (!ar && posterSrc && posterSrc.endsWith(".webp")) {
      const absPoster = path.join(ROOT, posterSrc);
      if (fs.existsSync(absPoster)) {
        const dims = getWebpDimensions(absPoster);
        ar = closestAspectClass(dims.width, dims.height);
      }
    }
    ar = ar || "ar-3-5";
    const posterAttr = posterSrc ? ` poster="${esc(posterSrc)}"` : "";
    return `<div class="${wrapClasses}"><video class="${ar}" muted="" loop="" playsinline=""${posterAttr} preload="none" data-src="${esc(rawItem.src)}" aria-label="${esc(rawItem.ariaLabel || "Motion loop")}"></video></div>`;
  }

  // Default: image
  const info = getWebpInfo(rawItem.src, ROOT, { checkOnly: CHECK_MODE });
  const ar = rawItem.ar || closestAspectClass(info.width, info.height);
  const cls = rawItem.wideBanner ? `wide-banner-img ${ar}` : ar;
  const sizes = rawItem.sizes || slot.sizes;
  const fetchpriority = rawItem.fetchpriority || (index === 0 && rawItem.loading !== "lazy" ? slot.fetchpriority : null);
  const loading = fetchpriority === "high" ? rawItem.loading || null : rawItem.loading || "lazy";
  return `<div class="${wrapClasses}">${renderImgAttr(info, { cls, sizes, alt: rawItem.alt || "", fetchpriority, loading })}</div>`;
}

function renderVideoStage(video) {
  const src = normalizeEmbedUrl(video.src);
  const isYt = src.includes("youtube");
  const allow = isYt
    ? "autoplay; fullscreen; picture-in-picture; encrypted-media"
    : "autoplay; fullscreen; picture-in-picture";
  const cls = video.stageClass ? `video-stage ${video.stageClass}` : "video-stage";
  return `<div class="${cls}"><iframe title="${esc(video.title)}" src="${esc(src)}" allow="${allow}" allowfullscreen loading="lazy"></iframe></div>`;
}

function renderPager({ prevHref, prevText, prevNum, nextHref, nextText, nextNum, size }) {
  const cls = size === "lg" ? "pager pager--lg" : size === "md" ? "pager pager--md" : "pager";
  const prevSup = prevNum ? `<sup class="sn">${prevNum}</sup>` : "";
  const nextSup = nextNum ? `<sup class="sn">${nextNum}</sup>` : "";
  return `<nav class="${cls}" aria-label="Project pagination"><a href="${esc(prevHref)}">← <span class="pager-label">${esc(prevText)}</span>${prevSup}</a><a href="${esc(nextHref)}"><span class="pager-label">${esc(nextText)}</span>${nextSup} →</a></nav>`;
}

function buildIndexHtml(site, projects) {
  const canonical = `${site.domain}/`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      personSchema(site),
      {
        "@type": "WebSite",
        "@id": `${site.domain}/#website`,
        url: canonical,
        name: site.siteName,
        description: site.home.seo.description,
        publisher: { "@id": `${site.domain}/#person` },
        inLanguage: "en"
      }
    ]
  };

  const artistLinks = projects.music
    .map((p, i) => {
      const idx = pad2(i + 1);
      if (p.hoverImage && p.hoverImage.src) {
        const info = getWebpInfo(p.hoverImage.src, ROOT, { checkOnly: CHECK_MODE });
        const clsAttr = p.hoverImage.pos ? `class="${esc(p.hoverImage.pos)}" ` : "";
        const pvContent = `<img ${clsAttr}src="${esc(info.src)}" loading="lazy" decoding="async" alt="">`;
        return `<a href="${esc(p.slug)}.html">${esc(p.name)}<sup>${idx}</sup><span class="pv" aria-hidden="true">${pvContent}</span></a>`;
      }
      return `<a href="${esc(p.slug)}.html">${esc(p.name)}<sup>${idx}</sup></a>`;
    })
    .join(", ");

  const HOME_SELECTED_SLOTS = [
    { wrapperClass: "m-left-wide gc-1-8", ar: "ar-16-9", sizes: "(max-width: 680px) 85vw, 63vw" },
    { wrapperClass: "t-stagger-lg m-right gc-9-4 mt-120", ar: "ar-4-5", sizes: "(max-width: 680px) 70vw, 31vw" },
    { wrapperClass: "m-left gc-1-4", ar: "ar-4-5", sizes: "(max-width: 680px) 70vw, 31vw" },
    { wrapperClass: "t-stagger-sm m-right-wide gc-5-8 mt-72", ar: "ar-16-9", sizes: "(max-width: 680px) 85vw, 63vw" }
  ];

  const featuredCards = site.home.selectedProjects
    .map((card, i) => {
      const slot = HOME_SELECTED_SLOTS[i % HOME_SELECTED_SLOTS.length];
      const num = pad2(i + 1);
      const info = getWebpInfo(card.image, ROOT, { checkOnly: CHECK_MODE });
      const imgHtml = renderImgAttr(info, {
        cls: card.imageClass || slot.ar,
        sizes: card.sizes || slot.sizes,
        alt: card.alt || `${card.title}${card.subtitle ? ` — ${card.subtitle}` : ""}`,
        loading: "lazy"
      });
      return `<div class="${esc(card.wrapperClass || slot.wrapperClass)}"><a href="${esc(card.href)}">${imgHtml}<p class="cap">(${num}) <b>${esc(card.title)}</b> — ${esc(card.subtitle)}</p></a></div>`;
    })
    .join("\n");

  const head = renderHead({
    site,
    title: site.home.seo.title,
    description: site.home.seo.description,
    canonical,
    stylesheets: ["css/base.css", "css/home.css", "css/responsive.css"],
    jsonLd
  });

  return `${head}
<body>
<a class="skip-link" href="#main-content">Skip to content</a>

<div class="page home-page">
<header><nav class="home-header" aria-label="Primary"><a href="work.html">Work</a><a href="about.html">About</a><a href="contact.html">Contact</a></nav></header>
<main id="main-content">
<div class="home-hero"><h1><img src="assets/img/rocio-gastaldi-logo.svg" alt="Rocio Gastaldi"></h1><p class="home-tagline">${esc(site.tagline)}</p></div><p class="mono section-label-artists">(selected artists)</p>
<p class="idx">
${artistLinks}.
</p>
<p class="mono section-label-projects">(selected projects)</p>
<div class="projects-grid editorial-grid">
${featuredCards}
</div>
</main>
<footer class="home-footer"><a class="home-email" href="mailto:${esc(site.email)}">${esc(site.email)}</a><span class="mono"><a class="u" href="${esc(site.instagram)}" target="_blank" rel="noopener noreferrer">instagram</a> · <a class="u" href="${esc(site.vimeo)}" target="_blank" rel="noopener noreferrer">vimeo</a> · © ${esc(site.siteName)}</span></footer>
</div>

<script src="js/main.js"></script>
</body>
</html>`;
}

function buildWorkHtml(site, projects) {
  const canonical = `${site.domain}/work.html`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      personSchema(site),
      {
        "@type": "CollectionPage",
        url: canonical,
        name: site.work.seo.title,
        description: site.work.seo.description,
        about: { "@id": `${site.domain}/#person` },
        inLanguage: "en"
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${site.domain}/` },
          { "@type": "ListItem", position: 2, name: "Work", item: canonical }
        ]
      }
    ]
  };

  const musicItemsHtml = projects.music
    .map((p, i) => {
      const n = pad2(i + 1);
      return `<li><a href="${esc(p.slug)}.html" class="wr" data-i="${n}"><span class="n">${n}</span><span class="a">${esc(p.name)}</span><span class="r">${esc(p.role)}</span><span class="y">${esc(p.year)}</span></a></li>`;
    })
    .join("");

  const adItemsHtml = projects.advertising
    .map((p, i) => {
      const n = pad2(i + 1);
      const dataI = `a${i + 1}`;
      return `<li><a href="${esc(p.slug)}.html" class="wr" data-i="${dataI}"><span class="n">${n}</span><span class="a">${esc(p.name)}</span><span class="r">${esc(p.role)}</span><span class="y">${esc(p.year)}</span></a></li>`;
    })
    .join("");

  // Preview frames & captions (omit projects without workPreview)
  const previewEntries = [
    ...projects.music.map((p, i) => ({
      p,
      dataI: pad2(i + 1),
      isDefault: i === 0 && Boolean(p.workPreview && p.workPreview.src)
    })),
    ...projects.advertising.map((p, i) => ({ p, dataI: `a${i + 1}`, isDefault: false }))
  ].filter(({ p }) => p.workPreview && p.workPreview.src);

  const pvfImgs = previewEntries
    .map(({ p, dataI, isDefault }) => {
      const info = getWebpInfo(p.workPreview.src, ROOT, { checkOnly: CHECK_MODE });
      const attrs = [
        `src="${esc(info.src)}"`,
        ...(info.srcset ? [`srcset="${esc(info.srcset)}"`] : []),
        'sizes="(max-width: 900px) 1px, 30vw"',
        'alt=""',
        `data-i="${dataI}"`,
        ...(isDefault ? ['class="d0"'] : ['loading="lazy"']),
        'decoding="async"'
      ];
      return `<img ${attrs.join(" ")}>`;
    })
    .join("");

  const pvcSpans = previewEntries
    .map(({ p, dataI, isDefault }) => {
      const clsAttr = isDefault ? ' class="d0"' : "";
      return `<span data-i="${dataI}"${clsAttr}><b>${esc(p.name)}</b><i>${esc(p.role)}</i></span>`;
    })
    .join("");

  const head = renderHead({
    site,
    title: site.work.seo.title,
    description: site.work.seo.description,
    canonical,
    stylesheets: ["css/base.css", "css/work.css", "css/responsive.css"],
    jsonLd
  });

  return `${head}
<body>
<a class="skip-link" href="#main-content">Skip to content</a>

<div class="page page--fullheight">
<div class="work-inner">
${renderSiteHeader("work.html")}
<main id="main-content">
<h1 class="sr-only">Selected Work — Music &amp; Advertising</h1>
<input type="radio" name="wt" id="t-m" class="lr" checked><input type="radio" name="wt" id="t-a" class="lr">
<div class="wk">
<div>
<div class="tabs"><label for="t-m">music</label><span class="sl">/</span><label for="t-a">advertising</label></div>
<div class="pm"><div class="hd"><span></span><span>artist</span><span>role</span><span class="y">year</span></div><ul class="wl">${musicItemsHtml}</ul></div>
<div class="pa"><div class="hd"><span></span><span>client</span><span>role</span><span class="y">year</span></div><ul class="wl">${adItemsHtml}</ul></div>
</div>
<div class="pvw" aria-hidden="true"><div class="pvf">${pvfImgs}</div><div class="pvc">${pvcSpans}</div></div>
</div>
</main>
</div>
</div>

<script src="js/main.js"></script>
</body>
</html>`;
}

function buildAboutHtml(site) {
  const canonical = `${site.domain}/about.html`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      personSchema(site),
      {
        "@type": "ProfilePage",
        url: canonical,
        name: site.about.seo.title,
        description: site.about.seo.description,
        mainEntity: { "@id": `${site.domain}/#person` },
        inLanguage: ["es", "en"]
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${site.domain}/` },
          { "@type": "ListItem", position: 2, name: "About", item: canonical }
        ]
      }
    ]
  };

  const head = renderHead({
    site,
    title: site.about.seo.title,
    description: site.about.seo.description,
    canonical,
    ogType: "profile",
    ogLocaleAlt: "es_AR",
    stylesheets: ["css/base.css", "css/responsive.css"],
    jsonLd
  });

  return `${head}
<body>
<a class="skip-link" href="#main-content">Skip to content</a>

<div class="page about-page page--fullheight">
${renderSiteHeader("about.html")}
<main id="main-content" class="about-main">
<div class="about-copy">
<p class="lang-label">_español</p>
<p class="about-es" lang="es">${esc(site.about.es)}</p>
<p class="lang-label">_english</p>
<p class="about-en" lang="en">${esc(site.about.en)}</p>
</div>
<div class="stretch-wrap about-title-wrap"><h1>About</h1></div>
</main>

</div>

<script src="js/main.js"></script>
</body>
</html>`;
}

function buildContactHtml(site) {
  const canonical = `${site.domain}/contact.html`;
  const igHandle = "@" + site.instagram.replace(/\/+$/, "").split("/").pop();
  const vimeoDisplay = site.vimeo.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      personSchema(site),
      {
        "@type": "ContactPage",
        url: canonical,
        name: site.contact.seo.title,
        description: site.contact.seo.description,
        mainEntity: { "@id": `${site.domain}/#person` },
        inLanguage: "en"
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${site.domain}/` },
          { "@type": "ListItem", position: 2, name: "Contact", item: canonical }
        ]
      }
    ]
  };

  const head = renderHead({
    site,
    title: site.contact.seo.title,
    description: site.contact.seo.description,
    canonical,
    stylesheets: ["css/base.css", "css/responsive.css"],
    jsonLd
  });

  return `${head}
<body>
<a class="skip-link" href="#main-content">Skip to content</a>

<div class="page contact-page page--fullheight">
${renderSiteHeader("contact.html")}
<main id="main-content" class="contact-main">
<section class="contact-hero">
<div class="stretch-wrap contact-title-wrap"><h1>Contact</h1></div>
</section>
<div>
<div class="rw rw--first"><span class="mono">email</span><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></div>
<div class="rw"><span class="mono">instagram</span><a href="${esc(site.instagram)}">${esc(igHandle)}</a></div>
<div class="rw rw--last"><span class="mono">vimeo</span><a href="${esc(site.vimeo)}">${esc(vimeoDisplay)}</a></div>
</div>
</main>
</div>

<script src="js/main.js"></script>
</body>
</html>`;
}

function getProjectSeo(project) {
  const titlePart = project.title ? `${project.name} — ${project.title}` : project.name;
  const roleLabel = capFirst(project.role);
  const seo = project.seo || {};
  return {
    title: seo.title || `${titlePart} (${roleLabel}) | Rocío Gastaldi`,
    description: seo.description || `${roleLabel} by Buenos Aires creative and audiovisual director Rocío Gastaldi for ${project.name}${project.title ? ` — "${project.title}"` : ""} (${project.year}).`,
    genre: seo.genre || roleLabel,
    schemaName: seo.schemaName || titlePart
  };
}

function buildProjectHtml(site, project, index, list) {
  const num = pad2(index + 1);
  const prevIndex = (index - 1 + list.length) % list.length;
  const nextIndex = (index + 1) % list.length;
  const prevProj = list[prevIndex];
  const nextProj = list[nextIndex];
  const prevNum = pad2(prevIndex + 1);
  const nextNum = pad2(nextIndex + 1);

  const canonical = `${site.domain}/${project.slug}.html`;
  const seo = getProjectSeo(project);
  const tClass = project.titleClass || `t-${project.slug}`;
  const headClass = project.headLarge ? "artist-head artist-head--lg" : "artist-head";

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      personSchema(site),
      {
        "@type": "CreativeWork",
        url: canonical,
        name: seo.schemaName,
        description: seo.description,
        genre: seo.genre,
        dateCreated: String(project.year),
        creator: { "@id": `${site.domain}/#person` },
        director: { "@id": `${site.domain}/#person` },
        about: { "@type": "Thing", name: project.name },
        image: site.ogImage
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${site.domain}/` },
          { "@type": "ListItem", position: 2, name: "Work", item: `${site.domain}/work.html` },
          { "@type": "ListItem", position: 3, name: seo.schemaName, item: canonical }
        ]
      }
    ]
  };

  const h1Html = project.mobileName
    ? `<h1 aria-label="${esc(project.name)}"><span class="title-desktop">${esc(project.name)}</span><span class="title-mobile">${esc(project.mobileName)}</span></h1>`
    : `<h1>${esc(project.name)}</h1>`;

  let mainBody;
  if (project.layout === "sections") {
    const roleText = project.roleOnly || `${project.role} — ${project.year}`;
    const artistHead = `<div class="${headClass}"><div class="artist-meta"><p class="artist-role-only">${esc(roleText)}</p></div><div class="artist-title-group"><div class="stretch-wrap ${tClass}">${h1Html}</div><span class="mono artist-idx">${num}</span></div></div>`;
    const sectionsHtml = project.sections
      .map(sec => {
        const secOpen = sec.sectionClass ? `<section class="${sec.sectionClass}">` : "<section>";
        const moreHtml = sec.moreLink
          ? `<a href="${esc(sec.moreLink.href)}" class="more">${esc(sec.moreLink.label)}</a>`
          : "";
        const bar = `<div class="section-bar"><div><p class="mono">${esc(sec.meta)}</p><p class="ph-t">${esc(sec.title)}</p></div>${moreHtml}</div>`;
        let content;
        if (sec.type === "video") {
          content = renderVideoStage(sec.video);
        } else {
          const gridCls = sec.gridClass || "g editorial-grid";
          content = `<div class="${gridCls}">${sec.items.map((it, idx) => renderGridItem(it, idx)).join("")}</div>`;
        }
        const sep = sec.type === "grid" && sec.items.length > 0 && !sec.sectionClass ? "\n" : "";
        return `${secOpen}${bar}${sep}${content}</section>`;
      })
      .join("\n");
    mainBody = `${artistHead}${project.sections[0]?.sectionClass && !project.slug.startsWith("1915") ? "\n" : ""}${sectionsHtml}`;
  } else {
    const artistHead = `<div class="${headClass}">\n<div class="artist-meta"><p class="mono">${esc(project.role)} — ${esc(project.year)}</p><p class="project-title">${esc(project.title || project.name)}</p></div>\n<div class="artist-title-group"><div class="stretch-wrap ${tClass}">${h1Html}</div><span class="mono artist-idx">${num}</span></div>\n</div>`;
    let content;
    if (project.layout === "placeholder") {
      content = `<div class="ph video-stage">${esc(project.placeholderText || `${project.title || project.name} — content coming soon`)}</div>`;
    } else if (project.layout === "video") {
      content = renderVideoStage(project.video);
    } else if (project.layout === "grid") {
      const gridCls = project.gridClass || "editorial-grid editorial-grid--spacious";
      content = `<div class="${gridCls}">${project.items.map((it, idx) => renderGridItem(it, idx)).join("")}</div>`;
    } else {
      throw new Error(`Unknown layout "${project.layout}" on project "${project.slug}"`);
    }
    mainBody = `${artistHead}\n${content}`;
  }

  const pager = renderPager({
    prevHref: `${prevProj.slug}.html`,
    prevText: prevProj.name,
    prevNum,
    nextHref: `${nextProj.slug}.html`,
    nextText: nextProj.name,
    nextNum,
    size: project.pagerSize || null
  });

  const head = renderHead({
    site,
    title: seo.title,
    description: seo.description,
    canonical,
    stylesheets: ["css/base.css", "css/projects.css", "css/responsive.css"],
    jsonLd
  });

  return `${head}
<body>
<a class="skip-link" href="#main-content">Skip to content</a>

<div class="page">
${renderSiteHeader()}
<main id="main-content">
${mainBody}
</main>
${pager}
</div>

<script src="js/main.js"></script>
</body>
</html>`;
}

function buildSubprojectHtml(site, sub, projects, allSubprojects = []) {
  let categoryList = projects.music || [];
  let parentIdx = categoryList.findIndex(p => p.slug === sub.parentSlug);
  if (parentIdx === -1) {
    categoryList = projects.advertising || [];
    parentIdx = categoryList.findIndex(p => p.slug === sub.parentSlug);
  }
  if (parentIdx === -1) {
    throw new Error(`Subproject "${sub.slug}" references unknown parentSlug "${sub.parentSlug}"`);
  }
  const parentProj = categoryList[parentIdx];
  const parentNum = pad2(parentIdx + 1);
  const parentName = sub.parentName || parentProj.name;

  const canonical = `${site.domain}/${sub.slug}.html`;
  const seo = sub.seo || {
    title: `${parentName} — ${sub.title} | Rocío Gastaldi`,
    description: `${capFirst(sub.role)} by Rocío Gastaldi for ${parentName} — ${sub.title} (${sub.year}).`,
    genre: capFirst(sub.role),
    schemaName: `${parentName} — ${sub.title}`
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      personSchema(site),
      {
        "@type": "CreativeWork",
        url: canonical,
        name: seo.schemaName,
        description: seo.description,
        genre: seo.genre,
        dateCreated: String(sub.year),
        creator: { "@id": `${site.domain}/#person` },
        director: { "@id": `${site.domain}/#person` },
        about: { "@type": "Thing", name: parentName },
        image: site.ogImage
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${site.domain}/` },
          { "@type": "ListItem", position: 2, name: "Work", item: `${site.domain}/work.html` },
          { "@type": "ListItem", position: 3, name: parentName, item: `${site.domain}/${parentProj.slug}.html` },
          { "@type": "ListItem", position: 4, name: sub.title, item: canonical }
        ]
      }
    ]
  };

  const headCls = sub.compactHead ? "subproject-head subproject-head--compact" : "subproject-head";
  const gridCls = sub.gridClass || "g editorial-grid";

  let nextLink = sub.nextLink;
  if (!nextLink || !nextLink.href) {
    const siblings = (allSubprojects || []).filter(s => s.parentSlug === sub.parentSlug);
    const mySibIdx = siblings.findIndex(s => s.slug === sub.slug);
    if (mySibIdx !== -1 && mySibIdx + 1 < siblings.length) {
      const nextSib = siblings[mySibIdx + 1];
      nextLink = { href: `${nextSib.slug}.html`, label: nextSib.title };
    } else {
      const nextProj = categoryList[(parentIdx + 1) % categoryList.length];
      nextLink = { href: `${nextProj.slug}.html`, label: nextProj.name, projectSlug: nextProj.slug };
    }
  }

  let nextNum = null;
  if (nextLink.projectSlug) {
    const targetIdx = categoryList.findIndex(p => p.slug === nextLink.projectSlug);
    if (targetIdx !== -1) nextNum = pad2(targetIdx + 1);
  }

  const pager = renderPager({
    prevHref: `${parentProj.slug}.html`,
    prevText: sub.backLabel || `Back to ${parentName}`,
    prevNum: null,
    nextHref: nextLink.href,
    nextText: nextLink.label,
    nextNum,
    size: sub.pagerSize || null
  });

  const head = renderHead({
    site,
    title: seo.title,
    description: seo.description,
    canonical,
    stylesheets: ["css/base.css", "css/projects.css", "css/responsive.css"],
    jsonLd
  });

  return `${head}
<body>
<a class="skip-link" href="#main-content">Skip to content</a>

<div class="page">
${renderSiteHeader()}
<main id="main-content">
<div class="${headCls}"><p class="mono subproject-back"><a href="${esc(parentProj.slug)}.html">← <span class="subproject-back-label">${esc(parentName)}</span><sup class="sn">${parentNum}</sup></a></p><p class="mono">${esc(sub.role)} — ${esc(sub.year)}</p><h1 class="subproject-h1">${esc(sub.title)}</h1></div>
<div class="${gridCls}">${sub.items.map((it, idx) => renderGridItem(it, idx)).join("")}</div>
</main>
${pager}
</div>

<script src="js/main.js"></script>
</body>
</html>`;
}

function replaceGeneratedBlock(cssText, markerName, newBlock) {
  const startTag = `/* BEGIN GENERATED:${markerName} */`;
  const endTag = `/* END GENERATED:${markerName} */`;
  const startIdx = cssText.indexOf(startTag);
  const endIdx = cssText.indexOf(endTag);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Missing generated block markers for "${markerName}"`);
  }
  return cssText.slice(0, startIdx + startTag.length) + "\n" + newBlock + "\n" + cssText.slice(endIdx);
}

function buildProjectsCss(projects) {
  const existing = fs.readFileSync(path.join(ROOT, "css/projects.css"), "utf8");
  const all = [...projects.music, ...projects.advertising];
  const entries = all.map(p => {
    const cls = p.titleClass || `t-${p.slug}`;
    const em = p.titleEm ?? estimateTitleEm(p.name);
    const fsRule = p.desktopFs ? ` --desktop-fs: ${p.desktopFs};` : "";
    return { cls, em, fsRule };
  });

  // Preserve clean column alignment
  const maxLen = Math.max(...entries.map(e => e.cls.length));
  const lines = entries.map(e => `.${e.cls.padEnd(maxLen + 1)} { --title-em: ${e.em};${e.fsRule} }`);
  return replaceGeneratedBlock(existing, "title-widths", lines.join("\n"));
}

function buildWorkCss(projects) {
  const existing = fs.readFileSync(path.join(ROOT, "css/work.css"), "utf8");
  const lines = [];

  projects.music.forEach((p, i) => {
    const id = pad2(i + 1);
    if (p.workPreview && p.workPreview.src) {
      lines.push(`.wk:has(.wr[data-i="${id}"]:hover) .pvf img[data-i="${id}"],`);
      lines.push(`.wk:has(.wr[data-i="${id}"]:focus-visible) .pvf img[data-i="${id}"] { opacity: 1; }`);
      lines.push(`.wk:has(.wr[data-i="${id}"]:hover) .pvc span[data-i="${id}"],`);
      lines.push(`.wk:has(.wr[data-i="${id}"]:focus-visible) .pvc span[data-i="${id}"] { display: contents; }`);
    }
  });

  projects.advertising.forEach((p, i) => {
    const id = `a${i + 1}`;
    if (p.workPreview && p.workPreview.src) {
      lines.push(`.wk:has(.wr[data-i="${id}"]:hover) .pvf img[data-i="${id}"],`);
      lines.push(`.wk:has(.wr[data-i="${id}"]:focus-visible) .pvf img[data-i="${id}"] { opacity: 1; }`);
      lines.push(`.wk:has(.wr[data-i="${id}"]:hover) .pvc span[data-i="${id}"],`);
      lines.push(`.wk:has(.wr[data-i="${id}"]:focus-visible) .pvc span[data-i="${id}"] { display: contents; }`);
    }
  });

  return replaceGeneratedBlock(existing, "work-previews", lines.join("\n"));
}

function buildSitemapXml(site, projects, subprojects) {
  const subByParent = new Map();
  for (const s of subprojects) {
    if (!subByParent.has(s.parentSlug)) subByParent.set(s.parentSlug, []);
    subByParent.get(s.parentSlug).push(s);
  }

  const urls = [
    { loc: `${site.domain}/`, priority: "1.0" },
    { loc: `${site.domain}/work.html`, priority: "0.9" },
    { loc: `${site.domain}/about.html`, priority: "0.8" },
    { loc: `${site.domain}/contact.html`, priority: "0.8" }
  ];

  projects.music.forEach((p, i) => {
    const priority = p.priority || (i < 5 ? "0.8" : "0.7");
    urls.push({ loc: `${site.domain}/${p.slug}.html`, priority });
    for (const sub of subByParent.get(p.slug) || []) {
      urls.push({ loc: `${site.domain}/${sub.slug}.html`, priority: sub.priority || "0.8" });
    }
  });

  projects.advertising.forEach(p => {
    urls.push({ loc: `${site.domain}/${p.slug}.html`, priority: p.priority || "0.7" });
    for (const sub of subByParent.get(p.slug) || []) {
      urls.push({ loc: `${site.domain}/${sub.slug}.html`, priority: sub.priority || "0.8" });
    }
  });

  const entries = urls
    .map(u => `  <url>\n    <loc>${esc(u.loc)}</loc>\n    <lastmod>${esc(site.lastmod)}</lastmod>\n    <priority>${esc(u.priority)}</priority>\n  </url>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>`;
}

function main() {
  const site = readJson("content/site.json");
  const projects = readJson("content/projects.json");
  const subprojects = readJson("content/subprojects.json");

  const outputs = new Map();
  outputs.set("index.html", buildIndexHtml(site, projects));
  outputs.set("work.html", buildWorkHtml(site, projects));
  outputs.set("about.html", buildAboutHtml(site));
  outputs.set("contact.html", buildContactHtml(site));

  projects.music.forEach((p, i) => {
    outputs.set(`${p.slug}.html`, buildProjectHtml(site, p, i, projects.music));
  });
  projects.advertising.forEach((p, i) => {
    outputs.set(`${p.slug}.html`, buildProjectHtml(site, p, i, projects.advertising));
  });
  subprojects.forEach(s => {
    outputs.set(`${s.slug}.html`, buildSubprojectHtml(site, s, projects, subprojects));
  });

  outputs.set("css/projects.css", buildProjectsCss(projects));
  outputs.set("css/work.css", buildWorkCss(projects));
  outputs.set("sitemap.xml", buildSitemapXml(site, projects, subprojects));

  if (CHECK_MODE) {
    const diffs = [];
    for (const [rel, expected] of outputs) {
      const abs = path.join(ROOT, rel);
      const current = fs.existsSync(abs) ? fs.readFileSync(abs, "utf8") : null;
      if (current !== expected) diffs.push(rel);
    }
    if (diffs.length) {
      console.error("Build out of sync with content/*.json for:\n  - " + diffs.join("\n  - "));
      console.error("Run `npm run build` to regenerate.");
      process.exit(1);
    }
    console.log(`Check OK: ${outputs.size} generated files match content/*.json.`);
    return;
  }

  for (const [rel, content] of outputs) {
    fs.writeFileSync(path.join(ROOT, rel), content, "utf8");
  }
  console.log(`Built ${outputs.size} files (${projects.music.length} music, ${projects.advertising.length} advertising, ${subprojects.length} subprojects).`);
}

main();
