const state = {
  catalog: { music: [], advertising: [], selected: [], subprojects: [] },
  activeCategory: "music",
  history: [],
  attachments: [], // { name, base64, dataUrl, width, height }
  pendingProposal: null,
  statusData: null,
  pollTimer: null
};

const el = (id) => document.getElementById(id);

function sanitizeFilename(name) {
  const raw = String(name || "foto.jpg").trim().toLowerCase();
  const dot = raw.lastIndexOf(".");
  const ext = dot > 0 ? raw.slice(dot + 1) : "jpg";
  const base = (dot > 0 ? raw.slice(0, dot) : raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "foto";
  const validExt = ["jpg", "jpeg", "png", "webp"].includes(ext) ? ext : "jpg";
  return { base, ext: validExt, name: `${base}.${validExt}` };
}

const MAX_VIDEO_BYTES = 15 * 1024 * 1024;

function sanitizeVideoFilename(name) {
  const raw = String(name || "video.mp4").trim().toLowerCase();
  const dot = raw.lastIndexOf(".");
  const base = (dot > 0 ? raw.slice(0, dot) : raw)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "video";
  return { base, name: `${base}.mp4`, posterName: `${base}.jpg` };
}

async function processVideoFile(file) {
  if (file.size === 0) {
    throw new Error("El archivo de video está vacío.");
  }
  if (file.size > MAX_VIDEO_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`Pesa ${mb} MB y el máximo permitido para loops .mp4 es 15 MB.`);
  }
  const clean = sanitizeVideoFilename(file.name);
  const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
  const objectUrl = URL.createObjectURL(file);

  let width = null;
  let height = null;
  let posterBase64 = null;
  let dataUrl = null;

  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = objectUrl;

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 8000);
      video.onloadedmetadata = () => {
        width = video.videoWidth || null;
        height = video.videoHeight || null;
        const targetTime = video.duration && video.duration > 0.2 ? 0.1 : 0;
        try {
          video.currentTime = targetTime;
        } catch {
          clearTimeout(timer);
          resolve();
        }
      };
      video.onseeked = () => {
        clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        clearTimeout(timer);
        reject(new Error("video error"));
      };
    });

    if (width && height) {
      const maxDim = 1200;
      let targetW = width;
      let targetH = height;
      if (targetW >= targetH && targetW > maxDim) {
        targetH = Math.round((targetH * maxDim) / targetW);
        targetW = maxDim;
      } else if (targetH > targetW && targetH > maxDim) {
        targetW = Math.round((targetW * maxDim) / targetH);
        targetH = maxDim;
      }
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0, targetW, targetH);
      dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      posterBase64 = dataUrl.split(",")[1];
    }
  } catch {
    // Browser could not decode first frame; GitHub Actions ffmpeg will generate poster fallback
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  return {
    kind: "video",
    name: clean.name,
    file,
    sizeMB,
    width,
    height,
    posterName: clean.posterName,
    posterBase64,
    dataUrl
  };
}

async function resizeImageFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("No se pudo leer la imagen."));
    reader.readAsDataURL(file);
  });

  const img = await new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("Formato de imagen inválido."));
    i.src = dataUrl;
  });

  const clean = sanitizeFilename(file.name);
  const maxDim = 2000;
  let targetW = img.naturalWidth;
  let targetH = img.naturalHeight;

  const needsResize = targetW > maxDim || targetH > maxDim || file.size > 1_500_000;
  if (!needsResize) {
    const base64 = String(dataUrl).split(",")[1];
    return { kind: "image", name: clean.name, base64, dataUrl, width: targetW, height: targetH };
  }

  if (targetW >= targetH && targetW > maxDim) {
    targetH = Math.round((targetH * maxDim) / targetW);
    targetW = maxDim;
  } else if (targetH > targetW && targetH > maxDim) {
    targetW = Math.round((targetW * maxDim) / targetH);
    targetH = maxDim;
  }

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const outDataUrl = canvas.toDataURL("image/jpeg", 0.88);
  const base64 = outDataUrl.split(",")[1];
  return {
    kind: "image",
    name: `${clean.base}.jpg`,
    base64,
    dataUrl: outDataUrl,
    width: targetW,
    height: targetH
  };
}

function addMessage(kind, text) {
  const box = el("chat-messages");
  const div = document.createElement("div");
  div.className = `msg msg--${kind}`;
  const p = document.createElement("p");
  p.textContent = text;
  div.appendChild(p);
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

function showThinkingMessage(label = "Analizando pedido…") {
  const box = el("chat-messages");
  const div = document.createElement("div");
  div.className = "msg msg--ai msg--thinking";
  div.setAttribute("role", "status");

  const dots = document.createElement("span");
  dots.className = "typing-dots";
  dots.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 3; i++) {
    dots.appendChild(document.createElement("span"));
  }

  const span = document.createElement("span");
  span.textContent = label;

  div.append(dots, span);
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;

  return () => {
    if (div.parentNode) div.parentNode.removeChild(div);
  };
}

function renderAttachments() {
  const list = el("attachments-list");
  list.innerHTML = "";
  if (state.attachments.length === 0) {
    list.hidden = true;
    return;
  }
  list.hidden = false;
  state.attachments.forEach((att, idx) => {
    const item = document.createElement("div");
    item.className = "att-item";
    if (att.dataUrl) {
      const img = document.createElement("img");
      img.src = att.dataUrl;
      img.alt = att.name;
      item.appendChild(img);
    } else {
      const badge = document.createElement("span");
      badge.className = "att-badge";
      badge.textContent = "MP4";
      item.appendChild(badge);
    }
    const span = document.createElement("span");
    span.textContent = att.kind === "video"
      ? `${att.name} (${att.sizeMB} MB · MP4)`
      : `${att.name} (${att.width}×${att.height})`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "att-remove";
    btn.setAttribute("aria-label", `Quitar ${att.name}`);
    btn.textContent = "×";
    btn.addEventListener("click", () => {
      state.attachments.splice(idx, 1);
      renderAttachments();
    });
    item.append(span, btn);
    list.appendChild(item);
  });
}

async function handleFiles(fileList) {
  for (const file of Array.from(fileList || [])) {
    const isImage = file.type.startsWith("image/");
    const isMp4 = file.type === "video/mp4" || /\.mp4$/i.test(file.name);
    if (!isImage && !isMp4) {
      addMessage("error", `Formato no compatible (${file.name}). Subí imágenes JPG/PNG/WebP o loops .mp4.`);
      continue;
    }
    try {
      const processed = isMp4 ? await processVideoFile(file) : await resizeImageFile(file);
      // Avoid duplicate filenames in the same batch
      if (!state.attachments.some(a => a.name === processed.name)) {
        state.attachments.push(processed);
      }
    } catch (err) {
      addMessage("error", `No se pudo cargar ${file.name}: ${err.message}`);
    }
  }
  renderAttachments();
}

function renderCatalog() {
  const list = el("catalog-list");
  list.innerHTML = "";
  const items = state.catalog[state.activeCategory] || [];
  for (const item of items) {
    const li = document.createElement("li");
    li.className = "catalog-row";

    const num = document.createElement("span");
    num.className = "mono muted";
    num.textContent = item.num;

    const info = document.createElement("div");
    const name = document.createElement("div");
    name.className = "catalog-name";
    name.textContent = item.title ? `${item.name} — ${item.title}` : item.name;
    const meta = document.createElement("div");
    meta.className = "catalog-meta";
    meta.textContent = item.layout === "home"
      ? item.slug
      : item.layout === "subproject"
        ? item.role
        : `${item.role} · ${item.layout}`;
    info.append(name, meta);

    if (Array.isArray(item.sections) && item.sections.length > 0) {
      const secList = document.createElement("ul");
      secList.className = "catalog-sections";
      for (const sec of item.sections) {
        const secLi = document.createElement("li");
        secLi.textContent = sec.moreLink
          ? `#${sec.num} ${sec.title} · ${sec.type} → ${sec.moreLink}`
          : `#${sec.num} ${sec.title} · ${sec.type}`;
        secList.appendChild(secLi);
      }
      info.appendChild(secList);
    }

    const year = document.createElement("span");
    year.className = "mono muted";
    year.textContent = item.year || "";

    li.append(num, info, year);
    list.appendChild(li);
  }
}

function renderBranchStatus(data) {
  state.statusData = data;
  const pill = el("status-pill");
  const previewLink = el("preview-link");
  const undoBtn = el("undo-btn");
  const publishBtn = el("publish-btn");
  const commitsBox = el("commits-box");
  const commitsList = el("commits-list");

  const wf = data.branch?.latestWorkflow;
  const aheadBy = data.branch?.aheadBy || 0;
  const changeCount = data.branch?.pendingChangesCount ?? aheadBy;
  const isRunning = wf && (wf.status === "queued" || wf.status === "in_progress");
  const isFailed = wf && wf.status === "completed" && wf.conclusion && wf.conclusion !== "success";

  pill.className = "status-pill";
  if (isRunning) {
    pill.textContent = "Compilando preview…";
    pill.classList.add("status-pill--building");
    schedulePoll();
  } else if (isFailed) {
    pill.textContent = "Error en el build de develop";
    pill.classList.add("status-pill--error");
    clearPoll();
  } else if (aheadBy > 0) {
    pill.textContent = `Preview lista (${changeCount} ${changeCount === 1 ? "cambio" : "cambios"} sin publicar)`;
    pill.classList.add("status-pill--ready");
    clearPoll();
  } else {
    pill.textContent = "Al día con producción";
    clearPoll();
  }

  if (typeof data.previewUrl === "string" && /^https?:\/\//i.test(data.previewUrl)) {
    previewLink.href = data.previewUrl;
    previewLink.hidden = false;
  } else {
    previewLink.removeAttribute("href");
    previewLink.hidden = true;
  }

  undoBtn.disabled = !(aheadBy > 0 && !isRunning);
  publishBtn.disabled = !(aheadBy > 0 && !isRunning && !isFailed);

  const pendingChanges = data.branch?.pendingChanges;
  const listItems = Array.isArray(pendingChanges) && pendingChanges.length > 0
    ? pendingChanges
    : (data.branch?.commits || []);

  if (listItems.length > 0) {
    commitsBox.hidden = false;
    commitsList.innerHTML = "";
    for (const c of listItems) {
      const li = document.createElement("li");
      li.textContent = `${c.shortSha || c.sha} — ${c.message}`;
      commitsList.appendChild(li);
    }
  } else {
    commitsBox.hidden = true;
  }
}

function schedulePoll() {
  if (state.pollTimer) return;
  state.pollTimer = setTimeout(async () => {
    state.pollTimer = null;
    await refreshStatus();
  }, 4500);
}

function clearPoll() {
  if (state.pollTimer) {
    clearTimeout(state.pollTimer);
    state.pollTimer = null;
  }
}

async function refreshStatus() {
  try {
    const res = await fetch("/api/status");
    if (res.status === 401) {
      showLogin();
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error al consultar estado.");
    state.catalog = data.catalog;
    renderCatalog();
    renderBranchStatus(data);
  } catch (err) {
    addMessage("error", err.message);
  }
}

function showProposal(proposal) {
  state.pendingProposal = proposal;
  const list = el("proposal-list");
  list.innerHTML = "";
  for (const line of proposal.summary || []) {
    const li = document.createElement("li");
    li.textContent = line;
    list.appendChild(li);
  }
  el("proposal-commit").textContent = `Commit en develop: "${proposal.commitMessage}"`;
  el("proposal-box").hidden = false;
}

function hideProposal() {
  state.pendingProposal = null;
  el("proposal-box").hidden = true;
}

function showLogin(msg = "") {
  clearPoll();
  el("app-view").hidden = true;
  el("login-view").hidden = false;
  const errEl = el("login-error");
  if (msg) {
    errEl.textContent = msg;
    errEl.hidden = false;
  } else {
    errEl.hidden = true;
  }
}

async function showApp() {
  el("login-view").hidden = true;
  el("app-view").hidden = false;
  await refreshStatus();
}

async function init() {
  try {
    const res = await fetch("/api/auth");
    const data = await res.json();
    if (!data.configured) {
      showLogin("Falta configurar ADMIN_PASSWORD y SESSION_SECRET en Cloudflare Pages.");
      return;
    }
    if (data.authenticated) {
      await showApp();
    } else {
      showLogin();
    }
  } catch {
    showLogin("No se pudo conectar con /api/auth.");
  }
}

// Login submit
el("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = el("login-btn");
  const pwd = el("password-input").value;
  btn.disabled = true;
  el("login-error").hidden = true;
  try {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pwd })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error al iniciar sesión.");
    el("password-input").value = "";
    await showApp();
  } catch (err) {
    showLogin(err.message);
  } finally {
    btn.disabled = false;
  }
});

// Logout
el("logout-btn").addEventListener("click", async () => {
  await fetch("/api/auth", { method: "DELETE" });
  showLogin();
});

// Catalog tabs & refresh
document.querySelectorAll(".cat-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".cat-tab").forEach(t => {
      t.classList.remove("is-active");
      t.setAttribute("aria-selected", "false");
    });
    tab.classList.add("is-active");
    tab.setAttribute("aria-selected", "true");
    state.activeCategory = tab.dataset.cat;
    renderCatalog();
  });
});

el("refresh-btn").addEventListener("click", () => refreshStatus());

// Example prompt chips
document.querySelectorAll(".chip").forEach(chip => {
  chip.addEventListener("click", () => {
    el("prompt-input").value = chip.dataset.prompt;
    el("prompt-input").focus();
  });
});

// Drag & drop + file picker
const dz = el("dropzone");
const fi = el("file-input");
dz.addEventListener("click", () => fi.click());
dz.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fi.click();
  }
});
dz.addEventListener("dragover", (e) => {
  e.preventDefault();
  dz.classList.add("is-dragover");
});
dz.addEventListener("dragleave", () => dz.classList.remove("is-dragover"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("is-dragover");
  handleFiles(e.dataTransfer?.files);
});
fi.addEventListener("change", () => {
  handleFiles(fi.files);
  fi.value = "";
});

// Chat submit
el("chat-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = el("prompt-input");
  const prompt = input.value.trim();
  if (!prompt) return;

  const sendBtn = el("send-btn");
  const origSendText = sendBtn.textContent;
  sendBtn.disabled = true;
  sendBtn.textContent = "Enviando…";
  hideProposal();

  addMessage("user", prompt + (state.attachments.length ? `\n[Adjuntos: ${state.attachments.map(a => a.name).join(", ")}]` : ""));
  input.value = "";
  const stopThinking = showThinkingMessage("Analizando pedido…");

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: prompt,
        history: state.history,
        uploadedFiles: state.attachments.map(a => (
          a.kind === "video"
            ? {
                kind: "video",
                name: a.name,
                width: a.width,
                height: a.height,
                path: `assets/video/${a.name}`,
                posterPath: a.posterBase64 ? `assets/img/posters/${a.posterName}` : null
              }
            : {
                kind: "image",
                name: a.name,
                width: a.width,
                height: a.height
              }
        ))
      })
    });
    if (res.status === 401) {
      showLogin();
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error al procesar el pedido.");

    addMessage("ai", data.reply);
    state.history.push({ role: "user", text: prompt }, { role: "model", text: data.reply });

    if (data.mode === "proposal") {
      showProposal(data);
    }
  } catch (err) {
    addMessage("error", err.message);
  } finally {
    stopThinking();
    sendBtn.disabled = false;
    sendBtn.textContent = origSendText;
  }
});

// Apply proposal to develop
el("apply-btn").addEventListener("click", async () => {
  if (!state.pendingProposal) return;
  const applyBtn = el("apply-btn");
  const origApplyText = applyBtn.textContent;
  applyBtn.disabled = true;
  applyBtn.textContent = "Guardando…";

  try {
    const videoAttachments = state.attachments.filter(a => a.kind === "video");
    const preUploadedBlobs = [];
    for (let i = 0; i < videoAttachments.length; i++) {
      const att = videoAttachments[i];
      applyBtn.textContent = `Subiendo video ${i + 1}/${videoAttachments.length}…`;
      const upRes = await fetch(`/api/upload?name=${encodeURIComponent(att.name)}`, {
        method: "POST",
        headers: { "Content-Type": "video/mp4" },
        body: att.file
      });
      if (upRes.status === 401) {
        showLogin();
        return;
      }
      const upData = await upRes.json();
      if (!upRes.ok) throw new Error(upData.error || `Error al subir ${att.name}.`);
      preUploadedBlobs.push({ path: upData.path, sha: upData.sha });
    }

    applyBtn.textContent = "Guardando…";
    const images = [];
    for (const a of state.attachments) {
      if (a.kind === "video") {
        if (a.posterBase64) {
          images.push({ name: a.posterName, base64: a.posterBase64, dir: "posters" });
        }
      } else if (a.base64) {
        images.push({ name: a.name, base64: a.base64 });
      }
    }

    const res = await fetch("/api/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commitMessage: state.pendingProposal.commitMessage,
        operations: state.pendingProposal.operations,
        images,
        preUploadedBlobs
      })
    });
    if (res.status === 401) {
      showLogin();
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error al guardar en develop.");

    hideProposal();
    state.attachments = [];
    renderAttachments();

    addMessage("system", `Guardado en develop (${data.commitSha.slice(0, 7)}). GitHub está compilando el sitio; en ~15 segundos se actualiza la preview.`);
    await refreshStatus();
    schedulePoll();
  } catch (err) {
    addMessage("error", err.message);
  } finally {
    applyBtn.disabled = false;
    applyBtn.textContent = origApplyText;
  }
});

el("cancel-proposal-btn").addEventListener("click", () => {
  hideProposal();
  addMessage("ai", "Propuesta cancelada. Decime qué querés ajustar.");
});

// Publish develop -> main modal
el("publish-btn").addEventListener("click", () => {
  const url = state.statusData?.prodUrl || "rociogastaldi.com";
  el("modal-prod-url").textContent = url.replace(/^https?:\/\//, "");
  el("publish-modal").hidden = false;
});

el("cancel-publish-btn").addEventListener("click", () => {
  el("publish-modal").hidden = true;
});

el("confirm-publish-btn").addEventListener("click", async () => {
  const btn = el("confirm-publish-btn");
  const origBtnText = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Publicando…";
  try {
    const res = await fetch("/api/publish", { method: "POST" });
    if (res.status === 401) {
      el("publish-modal").hidden = true;
      showLogin();
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error al publicar.");

    el("publish-modal").hidden = true;
    addMessage(
      "system",
      data.alreadyUpToDate
        ? "Producción ya estaba al día con develop."
        : `Publicado en producción (main). En unos segundos se verá reflejado en ${data.prodUrl}.`
    );
    await refreshStatus();
  } catch (err) {
    el("publish-modal").hidden = true;
    addMessage("error", err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = origBtnText;
  }
});

function formatShortDate(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("es-AR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "";
  }
}

// Undo develop changes modal
el("undo-btn").addEventListener("click", () => {
  const branch = state.statusData?.branch || {};
  const changes = Array.isArray(branch.pendingChanges) ? branch.pendingChanges : [];
  const totalPending = branch.pendingChangesCount || changes.length;
  const listEl = el("undo-list");
  listEl.innerHTML = "";

  if (changes.length === 0) {
    const li = document.createElement("li");
    li.className = "undo-row";
    li.textContent = "No hay cambios pendientes para deshacer.";
    listEl.appendChild(li);
    el("undo-modal").hidden = false;
    return;
  }

  changes.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "undo-row";

    const info = document.createElement("div");
    info.className = "undo-row-info";

    const title = document.createElement("div");
    title.className = "undo-row-title";
    title.textContent = item.message;

    const meta = document.createElement("div");
    meta.className = "undo-row-meta";
    const dateStr = formatShortDate(item.date);
    meta.textContent = [
      dateStr,
      item.shortSha,
      item.includesBuild ? "incluye compilación" : ""
    ].filter(Boolean).join(" · ");

    info.append(title, meta);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = idx === 0 ? "btn btn--primary undo-row-btn" : "btn undo-row-btn";
    if (idx === 0) {
      btn.textContent = "Deshacer";
    } else if (idx === changes.length - 1 && changes.length === totalPending) {
      btn.textContent = `Volver a producción (${idx + 1} cambios)`;
    } else {
      btn.textContent = `Volver hasta acá (${idx + 1} cambios)`;
    }
    btn.addEventListener("click", () => runUndo({ commitSha: item.sha }, btn));

    li.append(info, btn);
    listEl.appendChild(li);
  });

  el("undo-modal").hidden = false;
});

el("cancel-undo-btn").addEventListener("click", () => {
  el("undo-modal").hidden = true;
});

async function runUndo(payload, activeBtn) {
  const modalBtns = Array.from(el("undo-modal").querySelectorAll("button"));
  const origText = activeBtn.textContent;
  modalBtns.forEach(b => { b.disabled = true; });
  activeBtn.textContent = "Deshaciendo…";

  try {
    const res = await fetch("/api/undo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (res.status === 401) {
      el("undo-modal").hidden = true;
      showLogin();
      return;
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Error al deshacer cambios.");

    el("undo-modal").hidden = true;
    hideProposal();
    if (data.alreadyUpToDate) {
      addMessage("system", "La preview ya estaba igual que producción.");
    } else if (data.undoneCount > 1) {
      addMessage(
        "system",
        `Se revirtieron ${data.undoneCount} cambios en develop (hasta antes de "${data.undoneMessage}"). En unos segundos la preview vuelve al estado anterior.`
      );
    } else {
      addMessage(
        "system",
        `Se deshizo "${data.undoneMessage}" en develop. En unos segundos la preview vuelve al estado anterior.`
      );
    }
    await refreshStatus();
  } catch (err) {
    el("undo-modal").hidden = true;
    addMessage("error", err.message);
  } finally {
    modalBtns.forEach(b => { b.disabled = false; });
    activeBtn.textContent = origText;
  }
}

init();
