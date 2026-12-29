import * as auth from "./functions/api/auth.js";
import * as status from "./functions/api/status.js";
import * as chat from "./functions/api/chat.js";
import * as apply from "./functions/api/apply.js";
import * as upload from "./functions/api/upload.js";
import * as publish from "./functions/api/publish.js";
import * as undo from "./functions/api/undo.js";
import { json } from "./functions/_shared/http.js";

const API_ROUTES = {
  "/api/auth": auth,
  "/api/status": status,
  "/api/chat": chat,
  "/api/apply": apply,
  "/api/upload": upload,
  "/api/publish": publish,
  "/api/undo": undo
};

const METHOD_MAP = {
  GET: "onRequestGet",
  POST: "onRequestPost",
  DELETE: "onRequestDelete",
  PUT: "onRequestPut",
  PATCH: "onRequestPatch"
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (pathname.startsWith("/api/")) {
      const mod = API_ROUTES[pathname];
      if (!mod) {
        return json({ error: "Endpoint no encontrado." }, 404);
      }
      const handlerName = METHOD_MAP[request.method.toUpperCase()];
      const handler = (handlerName && mod[handlerName]) || mod.onRequest;
      if (typeof handler !== "function") {
        return json({ error: `Método ${request.method} no permitido.` }, 405);
      }
      return handler({ request, env, ctx });
    }

    if (!env?.ASSETS || typeof env.ASSETS.fetch !== "function") {
      return new Response("Missing ASSETS binding", { status: 500 });
    }
    return env.ASSETS.fetch(request);
  }
};
