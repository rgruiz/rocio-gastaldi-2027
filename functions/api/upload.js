import {
  bytesToBase64,
  json,
  MAX_VIDEO_BYTES,
  requireSameOrigin,
  sanitizeVideoName
} from "../_shared/http.js";
import { requireAuth } from "../_shared/auth.js";
import { createGitBlob } from "../_shared/github.js";

function isMp4Header(bytes) {
  if (!bytes || bytes.byteLength < 12) return false;
  return (
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70    // p
  );
}

export async function onRequestPost({ request, env }) {
  const originErr = requireSameOrigin(request);
  if (originErr) return originErr;

  const authErr = await requireAuth(request, env);
  if (authErr) return authErr;

  const url = new URL(request.url);
  const rawName = url.searchParams.get("name") || request.headers.get("X-Filename") || "video.mp4";
  const safeName = sanitizeVideoName(rawName);
  const filePath = `assets/video/${safeName}`;

  const lenHeader = request.headers.get("Content-Length");
  if (lenHeader && Number(lenHeader) > MAX_VIDEO_BYTES) {
    return json({ error: "El video supera el máximo permitido de 15 MB." }, 413);
  }

  try {
    const buffer = await request.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength === 0) {
      return json({ error: "El archivo de video está vacío." }, 400);
    }
    if (bytes.byteLength > MAX_VIDEO_BYTES) {
      return json({ error: "El video supera el máximo permitido de 15 MB." }, 413);
    }
    if (!isMp4Header(bytes)) {
      return json({ error: "El archivo no parece ser un video .mp4 válido." }, 400);
    }

    const sha = await createGitBlob(env, bytesToBase64(bytes));
    return json({
      ok: true,
      name: safeName,
      path: filePath,
      sha,
      bytes: bytes.byteLength
    });
  } catch (e) {
    return json({ error: e.message || "Error al subir el video a GitHub." }, e.status || 500);
  }
}
