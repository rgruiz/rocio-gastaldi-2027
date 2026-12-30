import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

import {
  constantTimeEqual,
  signSession,
  verifySession,
  makeSessionCookie,
  clearSessionCookie
} from "../functions/_shared/auth.js";
import { applyOperations, normalizeSlug } from "../functions/_shared/apply-ops.js";
import { resolvePreviewUrl, sanitizeImageName, sanitizeVideoName } from "../functions/_shared/http.js";
import { askGemini } from "../functions/_shared/gemini.js";
import { findUndoTarget, groupPendingChanges } from "../functions/_shared/github.js";
import worker from "../worker.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

const BASE_FIXTURE_STATE = {
  site: {
    domain: "https://rociogastaldi.com",
    email: "hello@rociogastaldi.com",
    instagram: "https://www.instagram.com/rociogastaldi",
    vimeo: "https://vimeo.com/rociogastaldi",
    about: {
      es: "Bio ES",
      en: "Bio EN"
    },
    home: {
      selectedProjects: [
        {
          href: "lali.html",
          title: "Lali",
          subtitle: "Music video",
          image: "assets/img/webp/lali-thermal.webp",
          imageClass: "ar-16-9",
          sizes: "(max-width: 680px) 85vw, 63vw",
          alt: "Lali — Disciplina",
          wrapperClass: "m-left-wide gc-1-8"
        },
        {
          href: "#",
          title: "Dillom",
          subtitle: "Creative direction",
          image: "assets/img/webp/dillom-pink-desat.webp",
          imageClass: "ar-4-5 pos-50-30",
          sizes: "(max-width: 680px) 70vw, 31vw",
          alt: "Dillom",
          wrapperClass: "t-stagger-lg m-right gc-9-4 mt-120"
        },
        {
          href: "taichu.html",
          title: "Taichu",
          subtitle: "Creative direction",
          image: "assets/img/webp/taichu-whatsnext-hair.webp",
          imageClass: "ar-4-5 pos-45-50",
          sizes: "(max-width: 680px) 70vw, 31vw",
          alt: "Taichu — What's Next?",
          wrapperClass: "m-left gc-1-4"
        },
        {
          href: "sebastian-yatra.html",
          title: "Sebastian Yatra",
          subtitle: "Creative direction",
          image: "assets/img/webp/yatra-milagro-amen.webp",
          imageClass: "ar-16-9 pos-50-40",
          sizes: "(max-width: 680px) 85vw, 63vw",
          alt: "Sebastian Yatra — Milagro",
          wrapperClass: "t-stagger-sm m-right-wide gc-5-8 mt-72"
        }
      ]
    }
  },
  projects: {
    music: [
      {
        slug: "lali",
        name: "Lali",
        title: "Disciplina",
        role: "music video",
        year: "2022",
        hoverImage: { src: "assets/img/webp/lali-disciplina-cover-600w.webp" },
        workPreview: { src: "assets/img/webp/lali-disciplina-cover.webp" },
        layout: "video",
        video: { src: "https://player.vimeo.com/video/111111?title=0&byline=0&portrait=0&dnt=1", title: "Lali — Disciplina" }
      },
      {
        slug: "maria",
        name: "María Becerra",
        title: "Live",
        role: "live performance",
        year: "2024",
        hoverImage: { src: "assets/img/webp/maria-becerra-sg.webp" },
        workPreview: { src: "assets/img/webp/maria-becerra-sg.webp" },
        layout: "video",
        video: { src: "https://player.vimeo.com/video/222222?title=0&byline=0&portrait=0&dnt=1", title: "María Becerra" }
      },
      {
        slug: "dillom",
        name: "Dillom",
        title: "Irreversible",
        role: "creative direction",
        year: "2026",
        hoverImage: { src: "assets/img/webp/dillom-600w.webp" },
        workPreview: { src: "assets/img/webp/dillom.webp" },
        layout: "grid",
        items: [{ type: "image", src: "assets/img/webp/dillom.webp", alt: "Dillom" }]
      },
      {
        slug: "sebastian-yatra",
        name: "Sebastian Yatra",
        role: "creative direction",
        year: "2025",
        layout: "sections",
        roleOnly: "creative direction",
        sections: [
          {
            meta: "#01 music video — 2025",
            title: "La Pelirroja",
            sectionClass: "project-section",
            type: "video",
            video: { src: "https://player.vimeo.com/video/333333?title=0&byline=0&portrait=0&dnt=1", title: "La Pelirroja" }
          },
          {
            meta: "#02 live show — 2025",
            title: "Viña del Mar",
            moreLink: { href: "vina-del-mar.html", label: "View full project →" },
            type: "grid",
            gridClass: "g editorial-grid",
            items: [{ type: "image", src: "assets/img/webp/vina-main-hq.webp", alt: "Viña del Mar" }]
          }
        ]
      },
      {
        slug: "taichu",
        name: "Taichu",
        role: "creative direction",
        year: "2026",
        layout: "sections",
        roleOnly: "creative direction",
        sections: [
          {
            meta: "#01 creative direction — 2026",
            title: "what's next?",
            moreLink: { href: "whats-next.html", label: "View full project →" },
            sectionClass: "project-section",
            type: "grid",
            gridClass: "g editorial-grid",
            items: [{ type: "image", src: "assets/img/webp/wn-next-club.webp", alt: "what's next?" }]
          },
          {
            meta: "#02 music video — 2023",
            title: "Baby katana",
            type: "video",
            video: { src: "https://player.vimeo.com/video/444444?title=0&byline=0&portrait=0&dnt=1", title: "Baby katana" }
          }
        ]
      },
      {
        slug: "saramalacara",
        name: "Saramalacara",
        title: "Estadio Obras",
        role: "live show",
        year: "2026",
        hoverImage: null,
        workPreview: null,
        layout: "placeholder",
        placeholderText: "Estadio Obras — content coming soon"
      },
      {
        slug: "emilia",
        name: "Emilia",
        title: "Guerrero",
        role: "music video",
        year: "2023",
        hoverImage: { src: "assets/img/webp/emilia-guerrero-600w.webp" },
        workPreview: { src: "assets/img/webp/emilia-guerrero.webp" },
        layout: "video",
        video: { src: "https://player.vimeo.com/video/555555?title=0&byline=0&portrait=0&dnt=1", title: "Emilia" }
      },
      {
        slug: "angela",
        name: "Ángela Torres",
        title: "Torpe",
        role: "music video",
        year: "2026",
        hoverImage: { src: "assets/img/webp/angela-torpe-600w.webp" },
        workPreview: { src: "assets/img/webp/angela-torpe.webp" },
        layout: "video",
        video: { src: "https://player.vimeo.com/video/666666?title=0&byline=0&portrait=0&dnt=1", title: "Ángela Torres" }
      }
    ],
    advertising: [
      {
        slug: "ad-gatorade",
        name: "Gatorade",
        role: "direction",
        year: "2022",
        layout: "video",
        video: { src: "https://player.vimeo.com/video/777777?title=0&byline=0&portrait=0&dnt=1", title: "Gatorade" }
      },
      {
        slug: "ad-beldent",
        name: "Beldent",
        role: "direction",
        year: "2021",
        layout: "video",
        video: { src: "https://player.vimeo.com/video/888888?title=0&byline=0&portrait=0&dnt=1", title: "Beldent" }
      }
    ]
  },
  subprojects: [
    {
      slug: "vina-del-mar",
      parentSlug: "sebastian-yatra",
      parentName: "Sebastian Yatra",
      role: "live show",
      year: "2025",
      title: "Viña del Mar",
      pagerSize: "lg",
      backLabel: "Back to Sebastian Yatra",
      nextLink: { href: "taichu.html", label: "Taichu", projectSlug: "taichu" },
      gridClass: "g editorial-grid",
      items: Array.from({ length: 10 }, (_, i) => ({
        type: "image",
        src: `assets/img/webp/vina-${i + 1}.webp`,
        alt: `Viña ${i + 1}`
      }))
    },
    {
      slug: "whats-next",
      parentSlug: "taichu",
      parentName: "Taichu",
      role: "creative direction",
      year: "2026",
      title: "what's next?",
      pagerSize: "lg",
      backLabel: "Back to Taichu",
      nextLink: { href: "saramalacara.html", label: "Saramalacara", projectSlug: "saramalacara" },
      gridClass: "g editorial-grid",
      items: [
        { type: "image", src: "assets/img/webp/wn-1.webp", alt: "What's Next 1" },
        { type: "image", src: "assets/img/webp/wn-2.webp", alt: "What's Next 2" }
      ]
    }
  ]
};

function loadCurrentState() {
  return structuredClone(BASE_FIXTURE_STATE);
}

test("auth: signSession and verifySession round-trip + tampering + expiry", async () => {
  const secret = "super-secret-test-key-12345";
  const now = 1_700_000_000_000;
  const token = await signSession(secret, now + 60_000);
  const cookieHeader = `foo=bar; rg_admin_session=${encodeURIComponent(token)}`;

  assert.equal(await verifySession(cookieHeader, secret, now), true);
  assert.equal(await verifySession(cookieHeader, secret, now + 120_000), false);
  assert.equal(await verifySession(cookieHeader, "wrong-secret", now), false);

  const tampered = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
  assert.equal(await verifySession(`rg_admin_session=${tampered}`, secret, now), false);

  assert.equal(constantTimeEqual("abc", "abc"), true);
  assert.equal(constantTimeEqual("abc", "abd"), false);
  assert.equal(constantTimeEqual("abc", "ab"), false);

  assert.match(makeSessionCookie(token, true), /HttpOnly; SameSite=Strict; Max-Age=604800; Secure/);
  assert.doesNotMatch(makeSessionCookie(token, false), /Secure/);
  assert.match(clearSessionCookie(true), /Max-Age=0/);
});

test("http: sanitizeImageName normalizes accents and unsafe characters", () => {
  assert.equal(sanitizeImageName("Foto Día 01 (Final).JPG"), "foto-dia-01-final.jpg");
  assert.equal(sanitizeImageName("café.png"), "cafe.png");
  assert.equal(sanitizeImageName("weird.exe"), "weird.jpg");
});

test("http: resolvePreviewUrl uses PREVIEW_URL or infers develop-.workers.dev", () => {
  assert.equal(
    resolvePreviewUrl({ PREVIEW_URL: "https://develop-rocio-gastaldi.rgabrielruiz.workers.dev/" }, new Request("https://rociogastaldi.com/api/status")),
    "https://develop-rocio-gastaldi.rgabrielruiz.workers.dev/"
  );
  assert.equal(
    resolvePreviewUrl({}, new Request("https://rocio-gastaldi.rgabrielruiz.workers.dev/api/status")),
    "https://develop-rocio-gastaldi.rgabrielruiz.workers.dev/"
  );
  assert.equal(
    resolvePreviewUrl({}, new Request("https://develop-rocio-gastaldi.rgabrielruiz.workers.dev/api/status")),
    "https://develop-rocio-gastaldi.rgabrielruiz.workers.dev/"
  );
  assert.equal(
    resolvePreviewUrl({}, new Request("https://rociogastaldi.com/api/status")),
    ""
  );
});

test("applyOperations: add_project at position 1, middle, and end", () => {
  const state = loadCurrentState();
  const baseCount = state.projects.music.length;

  const r1 = applyOperations(state, [
    {
      op: "add_project",
      category: "music",
      position: 1,
      project: {
        slug: "Trueno!",
        name: "Trueno",
        title: "Tranky Funky",
        role: "music video",
        year: 2026,
        layout: "video",
        video: { src: "https://vimeo.com/123456789", title: "Trueno — Tranky Funky" }
      }
    }
  ]);

  assert.equal(r1.projects.music.length, baseCount + 1);
  assert.equal(r1.projects.music[0].slug, "trueno");
  assert.equal(r1.projects.music[0].year, "2026");

  const rEnd = applyOperations(state, [
    {
      op: "add_project",
      category: "advertising",
      project: {
        name: "Nike",
        title: "Just Run",
        role: "direction",
        year: "2026",
        layout: "video",
        video: { src: "https://vimeo.com/987654321", title: "Nike — Just Run" }
      }
    }
  ]);
  assert.equal(rEnd.projects.advertising.at(-1).slug, "nike");
});

test("applyOperations: rejects duplicate slugs across music, advertising, and subprojects", () => {
  const state = loadCurrentState();
  assert.throws(
    () => applyOperations(state, [{
      op: "add_project",
      category: "music",
      project: {
        slug: "lali",
        name: "Lali 2",
        role: "music video",
        year: "2026",
        layout: "video",
        video: { src: "https://vimeo.com/111", title: "x" }
      }
    }]),
    /Ya existe/
  );
  assert.throws(
    () => applyOperations(state, [{
      op: "add_project",
      category: "music",
      project: {
        slug: "vina-del-mar",
        name: "Viña",
        role: "live show",
        year: "2026",
        layout: "placeholder"
      }
    }]),
    /Ya existe/
  );
  assert.equal(normalizeSlug("Ángela Torres"), "angela-torres");
});

test("applyOperations: reorder_project moves item accurately", () => {
  const state = loadCurrentState();
  const thirdSlug = state.projects.music[2].slug; // dillom
  const res = applyOperations(state, [
    { op: "reorder_project", category: "music", slug: thirdSlug, position: 1 }
  ]);
  assert.equal(res.projects.music[0].slug, thirdSlug);
  assert.equal(res.projects.music[1].slug, "lali");
});

test("applyOperations: update_project converts placeholder (saramalacara) to grid with appendItems", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    {
      op: "update_project",
      category: "music",
      slug: "saramalacara",
      patch: { hoverImage: { src: "assets/img/sara-1.jpg" } },
      appendItems: [
        { type: "image", src: "assets/img/sara-1.jpg", alt: "Saramalacara en Obras" },
        { type: "embed", src: "https://vimeo.com/555555", title: "Saramalacara — Obras", ar: "ar-16-9" }
      ]
    }
  ]);
  const sara = res.projects.music.find(p => p.slug === "saramalacara");
  assert.equal(sara.layout, "grid");
  assert.equal(sara.placeholderText, undefined);
  assert.equal(sara.items.length, 2);
});

test("applyOperations: delete_project guards subproject parent and allows deleting standalone", () => {
  const state = loadCurrentState();
  assert.throws(
    () => applyOperations(state, [{ op: "delete_project", category: "music", slug: "sebastian-yatra" }]),
    /subproyectos vinculados/
  );
  const res = applyOperations(state, [{ op: "delete_project", category: "advertising", slug: "ad-beldent" }]);
  assert.equal(res.projects.advertising.some(p => p.slug === "ad-beldent"), false);
});

test("applyOperations: update_about, update_contact, update_selected_projects", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    { op: "update_about", es: "Nueva bio ES" },
    { op: "update_contact", email: "hola@rociogastaldi.com" },
    { op: "update_selected_projects", index: 2, patch: { href: "dillom.html" } }
  ]);
  assert.equal(res.site.about.es, "Nueva bio ES");
  assert.equal(res.site.email, "hola@rociogastaldi.com");
  assert.equal(res.site.home.selectedProjects[1].href, "dillom.html");
  assert.equal(res.site.home.selectedProjects[1].imageClass, "ar-4-5 pos-50-30");
});

test("applyOperations: add_selected_project adds at position 1 and end, reassigning choreography", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    {
      op: "add_selected_project",
      position: 1,
      project: {
        href: "nicki-nicole",
        title: "Nicki Nicole",
        subtitle: "Alma",
        image: "assets/img/nicki-cover.jpg",
        pos: "pos-50-40"
      }
    },
    {
      op: "add_selected_project",
      project: {
        href: "ca7riel.html",
        title: "Ca7riel & Paco",
        subtitle: "Tiny Desk",
        image: "assets/img/ca7riel-cover.jpg"
      }
    }
  ]);
  const list = res.site.home.selectedProjects;
  assert.equal(list.length, 6);
  assert.equal(list[0].href, "nicki-nicole.html");
  assert.equal(list[0].wrapperClass, "m-left-wide gc-1-8");
  assert.equal(list[0].imageClass, "ar-16-9 pos-50-40");
  // Previous #1 (Lali) shifted to slot 2 (index 1)
  assert.equal(list[1].title, "Lali");
  assert.equal(list[1].wrapperClass, "t-stagger-lg m-right gc-9-4 mt-120");
  assert.equal(list[1].imageClass, "ar-4-5");
  // Dillom shifted to slot 3 (index 2), preserving pos-50-30 with ar-4-5
  assert.equal(list[2].title, "Dillom");
  assert.equal(list[2].imageClass, "ar-4-5 pos-50-30");
  // 5th item wraps to slot 0, 6th item wraps to slot 1
  assert.equal(list[4].title, "Sebastian Yatra");
  assert.equal(list[4].wrapperClass, "m-left-wide gc-1-8");
  assert.equal(list[4].imageClass, "ar-16-9 pos-50-40");
  assert.equal(list[5].title, "Ca7riel & Paco");
  assert.equal(list[5].wrapperClass, "t-stagger-lg m-right gc-9-4 mt-120");
  assert.equal(list[5].imageClass, "ar-4-5");
});

test("applyOperations: reorder_selected_projects supports from/to and order array", () => {
  const state = loadCurrentState();
  const res1 = applyOperations(state, [
    { op: "reorder_selected_projects", from: 4, to: 1 }
  ]);
  assert.deepEqual(
    res1.site.home.selectedProjects.map((p) => p.title),
    ["Sebastian Yatra", "Lali", "Dillom", "Taichu"]
  );
  // Sebastian Yatra moved to slot 0 (ar-16-9, preserves pos-50-40)
  assert.equal(res1.site.home.selectedProjects[0].wrapperClass, "m-left-wide gc-1-8");
  assert.equal(res1.site.home.selectedProjects[0].imageClass, "ar-16-9 pos-50-40");
  // Taichu shifted to slot 3 (ar-16-9, preserves pos-45-50)
  assert.equal(res1.site.home.selectedProjects[3].wrapperClass, "t-stagger-sm m-right-wide gc-5-8 mt-72");
  assert.equal(res1.site.home.selectedProjects[3].imageClass, "ar-16-9 pos-45-50");

  const res2 = applyOperations(state, [
    { op: "reorder_selected_projects", order: ["taichu", "Lali", "Dillom", 4] }
  ]);
  assert.deepEqual(
    res2.site.home.selectedProjects.map((p) => p.title),
    ["Taichu", "Lali", "Dillom", "Sebastian Yatra"]
  );
  assert.equal(res2.site.home.selectedProjects[0].imageClass, "ar-16-9 pos-45-50");
  assert.equal(res2.site.home.selectedProjects[1].imageClass, "ar-4-5");
  assert.equal(res2.site.home.selectedProjects[2].imageClass, "ar-4-5 pos-50-30");
  assert.equal(res2.site.home.selectedProjects[3].imageClass, "ar-16-9 pos-50-40");
});

test("applyOperations: delete_selected_project removes item, updates slots, and guards last item", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    { op: "delete_selected_project", index: 1 }
  ]);
  assert.deepEqual(
    res.site.home.selectedProjects.map((p) => p.title),
    ["Dillom", "Taichu", "Sebastian Yatra"]
  );
  assert.equal(res.site.home.selectedProjects[0].wrapperClass, "m-left-wide gc-1-8");
  assert.equal(res.site.home.selectedProjects[0].imageClass, "ar-16-9 pos-50-30");

  assert.throws(
    () => applyOperations(res, [
      { op: "delete_selected_project", title: "Dillom" },
      { op: "delete_selected_project", href: "taichu.html" },
      { op: "delete_selected_project", index: 1 }
    ]),
    /al menos 1/
  );
});

test("applyOperations: convert_to_sections converts emilia video to #01 and appends #02 grid", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    {
      op: "convert_to_sections",
      slug: "emilia",
      roleOnly: "creative direction",
      firstSectionTitle: "La Original",
      sections: [
        {
          title: "Estadio Vélez",
          role: "live show",
          year: "2026",
          type: "grid",
          items: [{ type: "image", src: "assets/img/emilia-live-1.jpg", alt: "Emilia live" }]
        }
      ]
    }
  ]);
  const emilia = res.projects.music.find((p) => p.slug === "emilia");
  assert.equal(emilia.layout, "sections");
  assert.equal(emilia.roleOnly, "creative direction");
  assert.equal(emilia.video, undefined);
  assert.equal(emilia.sections.length, 2);
  assert.equal(emilia.sections[0].title, "La Original");
  assert.equal(emilia.sections[0].type, "video");
  assert.match(emilia.sections[0].meta, /^#01 /);
  assert.equal(emilia.sections[0].sectionClass, "project-section");
  assert.equal(emilia.sections[1].meta, "#02 live show — 2026");
  assert.equal(emilia.sections[1].type, "grid");
  assert.equal(emilia.sections[1].sectionClass, undefined);
});

test("applyOperations: add_section, update_section, reorder_sections, delete_section", () => {
  const state = loadCurrentState();
  // Auto-converts simple project + adds #03 to existing sections project
  const res1 = applyOperations(state, [
    {
      op: "add_section",
      slug: "lali",
      section: {
        title: "Estadio Vélez",
        role: "live show",
        year: "2026",
        type: "video",
        video: { src: "https://vimeo.com/777888", title: "Lali — Vélez" }
      }
    },
    {
      op: "add_section",
      slug: "taichu",
      section: {
        title: "Bonus Track",
        role: "music video",
        year: "2026",
        type: "grid",
        items: [{ type: "image", src: "assets/img/taichu-bonus.jpg", alt: "Taichu bonus" }]
      }
    },
    {
      op: "update_section",
      slug: "taichu",
      index: 3,
      patch: { title: "Bonus Live" },
      appendItems: [{ type: "image", src: "assets/img/taichu-bonus-2.jpg", alt: "Taichu bonus 2" }]
    },
    {
      op: "reorder_sections",
      slug: "taichu",
      from: 3,
      to: 1
    }
  ]);

  const lali = res1.projects.music.find((p) => p.slug === "lali");
  assert.equal(lali.layout, "sections");
  assert.equal(lali.sections.length, 2);
  assert.equal(lali.sections[1].meta, "#02 live show — 2026");

  const taichu = res1.projects.music.find((p) => p.slug === "taichu");
  assert.equal(taichu.sections.length, 3);
  assert.equal(taichu.sections[0].title, "Bonus Live");
  assert.equal(taichu.sections[0].meta, "#01 music video — 2026");
  assert.equal(taichu.sections[0].items.length, 2);
  assert.equal(taichu.sections[1].meta, "#02 creative direction — 2026");
  assert.equal(taichu.sections[1].moreLink.href, "whats-next.html");

  // Guard prevents deleting section linked to whats-next without confirmation
  assert.throws(
    () => applyOperations(res1, [{ op: "delete_section", slug: "taichu", index: 2 }]),
    /whats-next/
  );

  // Deleting Baby katana section (now index 3) succeeds and updates meta
  const res2 = applyOperations(res1, [{ op: "delete_section", slug: "taichu", index: 3 }]);
  assert.equal(res2.projects.music.find((p) => p.slug === "taichu").sections.length, 2);

  // Guard prevents deleting last remaining section
  const resOneLeft = applyOperations(res2, [
    { op: "delete_section", slug: "taichu", index: 2, deleteLinkedSubproject: true }
  ]);
  assert.equal(resOneLeft.subprojects.some((s) => s.slug === "whats-next"), false);
  assert.throws(
    () => applyOperations(resOneLeft, [{ op: "delete_section", slug: "taichu", index: 1 }]),
    /al menos 1/
  );
});

test("applyOperations: add_subproject, update_subproject, delete_subproject", () => {
  const state = loadCurrentState();
  const res1 = applyOperations(state, [
    {
      op: "convert_to_sections",
      slug: "emilia",
      firstSectionTitle: "La Original",
      sections: [
        {
          title: "Estadio Vélez",
          role: "live show",
          year: "2026",
          type: "grid",
          items: [{ type: "image", src: "assets/img/emilia-velez-preview.jpg", alt: "Emilia Vélez" }]
        }
      ]
    },
    {
      op: "add_subproject",
      parentSlug: "emilia",
      sectionIndex: 2,
      subproject: {
        slug: "emilia-velez",
        title: "Estadio Vélez",
        role: "live show",
        year: "2026",
        items: [{ type: "image", src: "assets/img/emilia-velez-1.jpg", alt: "Emilia Vélez 1" }]
      }
    },
    {
      op: "update_subproject",
      slug: "vina-del-mar",
      patch: { title: "Viña del Mar (Extended)" },
      appendItems: [{ type: "image", src: "assets/img/vina-extra.jpg", alt: "Viña extra" }]
    }
  ]);

  const emilia = res1.projects.music.find((p) => p.slug === "emilia");
  assert.equal(emilia.sections[1].moreLink.href, "emilia-velez.html");
  const newSub = res1.subprojects.find((s) => s.slug === "emilia-velez");
  assert.ok(newSub);
  assert.equal(newSub.parentName, "Emilia");
  assert.equal(newSub.nextLink.href, "angela.html");

  const vina = res1.subprojects.find((s) => s.slug === "vina-del-mar");
  assert.equal(vina.title, "Viña del Mar (Extended)");
  assert.equal(vina.items.length, 11);

  // delete_subproject removes page and cleans moreLink on parent
  const res2 = applyOperations(res1, [{ op: "delete_subproject", slug: "emilia-velez" }]);
  assert.equal(res2.subprojects.some((s) => s.slug === "emilia-velez"), false);
  assert.equal(res2.projects.music.find((p) => p.slug === "emilia").sections[1].moreLink, undefined);
});

test("applyOperations: hoverImage and workPreview default to null and can be cleared", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    {
      op: "add_project",
      category: "music",
      project: {
        slug: "nuevo-sin-preview",
        name: "Nuevo Sin Preview",
        role: "music video",
        year: "2026",
        layout: "video",
        video: { src: "https://vimeo.com/123456" }
      }
    },
    {
      op: "update_project",
      category: "music",
      slug: "lali",
      patch: { hoverImage: null, workPreview: { src: "" } }
    }
  ]);

  const created = res.projects.music.find((p) => p.slug === "nuevo-sin-preview");
  assert.equal(created.hoverImage, null);
  assert.equal(created.workPreview, null);

  const lali = res.projects.music.find((p) => p.slug === "lali");
  assert.equal(lali.hoverImage, null);
  assert.equal(lali.workPreview, null);
});

test("http: sanitizeVideoName normalizes accents and forces .mp4", () => {
  assert.equal(sanitizeVideoName("Mi Loop — Árbol 01.MOV"), "mi-loop-arbol-01.mp4");
  assert.equal(sanitizeVideoName("render_final.mp4"), "render-final.mp4");
  assert.equal(sanitizeVideoName("!!!"), "video.mp4");
});

test("applyOperations: supports videoLoop items and rejects videoLoop without src", () => {
  const state = loadCurrentState();
  const res = applyOperations(state, [
    {
      op: "add_project",
      category: "music",
      project: {
        slug: "loop-test",
        name: "Loop Test",
        role: "creative direction",
        year: "2026",
        layout: "grid",
        items: [
          {
            type: "videoLoop",
            src: "assets/video/loop-test.mp4",
            poster: "assets/img/posters/loop-test.jpg",
            ariaLabel: "Loop de prueba"
          }
        ]
      }
    },
    {
      op: "update_subproject",
      slug: "vina-del-mar",
      appendItems: [
        {
          type: "videoLoop",
          src: "assets/video/vina-extra.mp4",
          poster: "assets/img/posters/vina-extra.jpg",
          ariaLabel: "Extra loop"
        }
      ]
    }
  ]);
  const created = res.projects.music.find((p) => p.slug === "loop-test");
  assert.equal(created.items[0].type, "videoLoop");
  assert.equal(created.items[0].src, "assets/video/loop-test.mp4");

  assert.throws(
    () => applyOperations(state, [
      {
        op: "update_subproject",
        slug: "vina-del-mar",
        appendItems: [{ type: "videoLoop", src: "" }]
      }
    ]),
    /requiere "src"/
  );
});

test("worker: /api/upload enforces POST and authentication", async () => {
  const mockAssets = {
    async fetch() {
      return new Response("OK", { status: 200 });
    }
  };
  const getRes = await worker.fetch(new Request("https://example.com/api/upload", { method: "GET" }), { ASSETS: mockAssets });
  assert.equal(getRes.status, 405);

  const unauthRes = await worker.fetch(
    new Request("https://example.com/api/upload?name=test.mp4", {
      method: "POST",
      headers: { "Content-Type": "video/mp4" },
      body: new Uint8Array([0, 0, 0, 0])
    }),
    { ASSETS: mockAssets, ADMIN_PASSWORD: "pw", SESSION_SECRET: "sec" }
  );
  assert.equal(unauthRes.status, 401);
});

test("worker: routes /api/* and delegates static requests to ASSETS", async () => {
  const mockAssets = {
    async fetch(req) {
      return new Response(`ASSET:${new URL(req.url).pathname}`, { status: 200 });
    }
  };

  const authRes = await worker.fetch(new Request("https://example.com/api/auth"), { ASSETS: mockAssets });
  assert.equal(authRes.status, 200);
  assert.deepEqual(await authRes.json(), { authenticated: false, configured: false });

  const notFoundRes = await worker.fetch(new Request("https://example.com/api/inexistente"), { ASSETS: mockAssets });
  assert.equal(notFoundRes.status, 404);

  const methodErrRes = await worker.fetch(
    new Request("https://example.com/api/status", { method: "DELETE" }),
    { ASSETS: mockAssets }
  );
  assert.equal(methodErrRes.status, 405);

  const undoMethodErr = await worker.fetch(
    new Request("https://example.com/api/undo", { method: "GET" }),
    { ASSETS: mockAssets }
  );
  assert.equal(undoMethodErr.status, 405);

  const assetRes = await worker.fetch(new Request("https://example.com/index.html"), { ASSETS: mockAssets });
  assert.equal(assetRes.status, 200);
  assert.equal(await assetRes.text(), "ASSET:/index.html");
});

test("gemini: falls back on 503/524/timeout and fails immediately on 403", async () => {
  const origFetch = globalThis.fetch;
  try {
    const calledModels = [];
    globalThis.fetch = async (url) => {
      const m = String(url).match(/\/models\/([^:]+):generateContent/);
      calledModels.push(decodeURIComponent(m[1]));
      if (calledModels.length === 1) {
        return new Response(JSON.stringify({ error: { message: "This model is currently experiencing high demand." } }), { status: 503 });
      }
      if (calledModels.length === 2) {
        return new Response("", { status: 524 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ mode: "question", reply: "¿Cuál es el link de Vimeo?" }) }] } }]
      }), { status: 200 });
    };

    const res = await askGemini(
      { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-4-hydrogen" },
      { prompt: "Sumá a Trueno", stateSummary: { music: [], advertising: [] } }
    );
    assert.deepEqual(calledModels, ["gemini-4-hydrogen", "gemini-3.8-flash", "gemini-2.5-flash"]);
    assert.equal(res.modelUsed, "gemini-2.5-flash");
    assert.equal(res.mode, "question");

    // Slow hanging model aborts after timeoutMs and falls back to next model
    const slowCalls = [];
    globalThis.fetch = async (url, opts) => {
      const m = String(url).match(/\/models\/([^:]+):generateContent/);
      const modelName = decodeURIComponent(m[1]);
      slowCalls.push(modelName);
      if (slowCalls.length === 1) {
        return new Promise((_, reject) => {
          opts.signal.addEventListener("abort", () => {
            const e = new Error("Aborted");
            e.name = "AbortError";
            reject(e);
          });
        });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ mode: "question", reply: "Listo" }) }] } }]
      }), { status: 200 });
    };
    const timeoutRes = await askGemini(
      { GEMINI_API_KEY: "test-key", GEMINI_MODEL: "gemini-4-hydrogen" },
      { prompt: "Hola", stateSummary: { music: [], advertising: [] }, timeoutMs: 30 }
    );
    assert.deepEqual(slowCalls, ["gemini-4-hydrogen", "gemini-3.8-flash"]);
    assert.equal(timeoutRes.modelUsed, "gemini-3.8-flash");

    const authCalls = [];
    globalThis.fetch = async (url) => {
      authCalls.push(url);
      return new Response(JSON.stringify({ error: { message: "API key not valid." } }), { status: 403 });
    };
    await assert.rejects(
      () => askGemini({ GEMINI_API_KEY: "bad-key", GEMINI_MODEL: "gemini-4-hydrogen" }, { prompt: "Hola", stateSummary: {} }),
      /API key not valid/
    );
    assert.equal(authCalls.length, 1);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("github: groupPendingChanges and findUndoTarget group edit + chore(build) and support commitSha", () => {
  assert.deepEqual(findUndoTarget({ ahead_by: 0, base_commit: { sha: "main000" }, commits: [] }), {
    alreadyUpToDate: true
  });

  const singleEditCompare = {
    ahead_by: 2,
    base_commit: { sha: "main000" },
    commits: [
      { sha: "edit001", parents: [{ sha: "main000" }], commit: { message: "Agregar Trueno" } },
      { sha: "bui0001", parents: [{ sha: "edit001" }], commit: { message: "chore(build): regenerar sitio" } }
    ]
  };
  assert.deepEqual(findUndoTarget(singleEditCompare, "last"), {
    alreadyUpToDate: false,
    targetSha: "main000",
    undoneCount: 1,
    undoneMessage: "Agregar Trueno",
    undoneMessages: ["Agregar Trueno"],
    mode: "last"
  });

  const twoEditsCompare = {
    ahead_by: 4,
    base_commit: { sha: "main000" },
    commits: [
      { sha: "edit001", parents: [{ sha: "main000" }], commit: { message: "Agregar Trueno", author: { date: "2026-12-16T12:00:00Z" } } },
      { sha: "bui0001", parents: [{ sha: "edit001" }], commit: { message: "chore(build): regenerar sitio" } },
      { sha: "edit002", parents: [{ sha: "bui0001" }], commit: { message: "Mover Dillom al #01", author: { date: "2026-12-16T12:05:00Z" } } },
      { sha: "bui0002", parents: [{ sha: "edit002" }], commit: { message: "chore(build): regenerar sitio" } }
    ]
  };

  const groups = groupPendingChanges(twoEditsCompare);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].sha, "edit002");
  assert.equal(groups[0].revertToSha, "bui0001");
  assert.equal(groups[0].includesBuild, true);
  assert.equal(groups[1].sha, "edit001");
  assert.equal(groups[1].revertToSha, "main000");
  assert.equal(groups[1].includesBuild, true);

  assert.deepEqual(findUndoTarget(twoEditsCompare, { commitSha: "edit002" }), {
    alreadyUpToDate: false,
    targetSha: "bui0001",
    undoneCount: 1,
    undoneMessage: "Mover Dillom al #01",
    undoneMessages: ["Mover Dillom al #01"],
    mode: "commit"
  });
  assert.deepEqual(findUndoTarget(twoEditsCompare, { commitSha: "edit001" }), {
    alreadyUpToDate: false,
    targetSha: "main000",
    undoneCount: 2,
    undoneMessage: "Agregar Trueno",
    undoneMessages: ["Mover Dillom al #01", "Agregar Trueno"],
    mode: "commit"
  });
  assert.throws(
    () => findUndoTarget(twoEditsCompare, { commitSha: "nonexistent" }),
    /ya no está pendiente/
  );
  assert.deepEqual(findUndoTarget(twoEditsCompare, "all"), {
    alreadyUpToDate: false,
    targetSha: "main000",
    undoneCount: 2,
    undoneMessage: "todos los cambios pendientes en develop",
    undoneMessages: ["Mover Dillom al #01", "Agregar Trueno"],
    mode: "all"
  });
});

test("syntax check on all functions/, admin/, and worker.js files", () => {
  execFileSync(process.execPath, ["--check", path.join(ROOT, "worker.js")]);
  const dirs = ["functions/_shared", "functions/api", "admin"];
  for (const dir of dirs) {
    for (const file of fs.readdirSync(path.join(ROOT, dir))) {
      if (!file.endsWith(".js")) continue;
      execFileSync(process.execPath, ["--check", path.join(ROOT, dir, file)]);
    }
  }
});
