const API_BASE = "https://api.github.com";

function getRepoPath(env) {
  const owner = env.GITHUB_OWNER || "rgruiz";
  const repo = env.GITHUB_REPO || "rocio-gastaldi-2027";
  return `${owner}/${repo}`;
}

function decodeBase64Utf8(b64) {
  const clean = String(b64).replace(/\s+/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

async function ghFetch(env, path, options = {}) {
  if (!env?.GITHUB_TOKEN) {
    throw new Error("Falta la variable GITHUB_TOKEN en Cloudflare.");
  }
  const url = `${API_BASE}/repos/${getRepoPath(env)}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
      "Accept": "application/vnd.github+json",
      "User-Agent": "rocio-gastaldi-admin",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    const err = new Error(data?.message || `GitHub API error (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function getFileFromBranch(env, filePath, branch = "develop") {
  const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
  const data = await ghFetch(env, `/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`);
  return decodeBase64Utf8(data.content);
}

export async function readContentState(env, branch = "develop") {
  const [siteRaw, projectsRaw, subprojectsRaw] = await Promise.all([
    getFileFromBranch(env, "content/site.json", branch),
    getFileFromBranch(env, "content/projects.json", branch),
    getFileFromBranch(env, "content/subprojects.json", branch)
  ]);
  return {
    site: JSON.parse(siteRaw),
    projects: JSON.parse(projectsRaw),
    subprojects: JSON.parse(subprojectsRaw)
  };
}

export async function createGitBlob(env, base64Content) {
  const blob = await ghFetch(env, "/git/blobs", {
    method: "POST",
    body: JSON.stringify({
      content: base64Content,
      encoding: "base64"
    })
  });
  return blob.sha;
}

export async function commitFilesToBranch(
  env,
  { branch = "develop", message, textFiles = [], binaryFiles = [], preUploadedBlobs = [] }
) {
  const ref = await ghFetch(env, `/git/ref/heads/${encodeURIComponent(branch)}`);
  const parentSha = ref.object.sha;
  const parentCommit = await ghFetch(env, `/git/commits/${parentSha}`);
  const baseTreeSha = parentCommit.tree.sha;

  const validatedPreUploaded = [];
  for (const b of preUploadedBlobs || []) {
    const filePath = String(b?.path || "").trim();
    const sha = String(b?.sha || "").trim();
    if (
      !/^[a-f0-9]{40}$/i.test(sha) ||
      (!filePath.startsWith("assets/video/") && !filePath.startsWith("assets/img/")) ||
      filePath.includes("..")
    ) {
      throw new Error(`Blob pre-subido inválido: "${filePath}".`);
    }
    validatedPreUploaded.push({ path: filePath, mode: "100644", type: "blob", sha });
  }

  const blobJobs = [
    ...textFiles.map(async f => {
      const sha = await createGitBlob(env, encodeUtf8Base64(f.content));
      return { path: f.path, mode: "100644", type: "blob", sha };
    }),
    ...binaryFiles.map(async f => {
      const sha = await createGitBlob(env, f.base64);
      return { path: f.path, mode: "100644", type: "blob", sha };
    })
  ];

  const treeEntries = [...(await Promise.all(blobJobs)), ...validatedPreUploaded];
  const newTree = await ghFetch(env, "/git/trees", {
    method: "POST",
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeEntries
    })
  });

  const newCommit = await ghFetch(env, "/git/commits", {
    method: "POST",
    body: JSON.stringify({
      message,
      tree: newTree.sha,
      parents: [parentSha]
    })
  });

  await ghFetch(env, `/git/refs/heads/${encodeURIComponent(branch)}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: newCommit.sha, force: false })
  });

  return newCommit.sha;
}

function firstLine(msg) {
  return String(msg || "").split("\n")[0];
}

function isAutoBuildCommit(c) {
  return firstLine(c?.commit?.message).startsWith("chore(build):");
}

export function groupPendingChanges(compare) {
  const commits = Array.isArray(compare?.commits) ? compare.commits : [];
  const baseSha = compare?.base_commit?.sha;
  if (!compare?.ahead_by || commits.length === 0 || !baseSha) {
    return [];
  }

  const chronological = [];
  for (const c of commits) {
    if (isAutoBuildCommit(c) && chronological.length > 0) {
      chronological[chronological.length - 1].includesBuild = true;
      continue;
    }
    chronological.push({
      sha: c.sha,
      shortSha: c.sha.slice(0, 7),
      message: firstLine(c?.commit?.message) || c.sha.slice(0, 7),
      date: c?.commit?.author?.date || null,
      revertToSha: chronological.length === 0 ? baseSha : (c?.parents?.[0]?.sha || baseSha),
      includesBuild: false
    });
  }

  return chronological.reverse();
}

export function findUndoTarget(compare, options = "last") {
  const groups = groupPendingChanges(compare);
  if (groups.length === 0) {
    return { alreadyUpToDate: true };
  }

  const opts = typeof options === "string" ? { mode: options } : (options || {});

  if (opts.commitSha) {
    const idx = groups.findIndex(g => g.sha === opts.commitSha);
    if (idx === -1) {
      throw new Error("Ese cambio ya no está pendiente en develop.");
    }
    return {
      alreadyUpToDate: false,
      targetSha: groups[idx].revertToSha,
      undoneCount: idx + 1,
      undoneMessage: groups[idx].message,
      undoneMessages: groups.slice(0, idx + 1).map(g => g.message),
      mode: "commit"
    };
  }

  if (opts.mode === "all") {
    return {
      alreadyUpToDate: false,
      targetSha: groups[groups.length - 1].revertToSha,
      undoneCount: groups.length,
      undoneMessage: "todos los cambios pendientes en develop",
      undoneMessages: groups.map(g => g.message),
      mode: "all"
    };
  }

  return {
    alreadyUpToDate: false,
    targetSha: groups[0].revertToSha,
    undoneCount: 1,
    undoneMessage: groups[0].message,
    undoneMessages: [groups[0].message],
    mode: "last"
  };
}

export async function getBranchStatus(env) {
  const [compare, runs] = await Promise.all([
    ghFetch(env, "/compare/main...develop"),
    ghFetch(env, "/actions/runs?branch=develop&per_page=3")
  ]);

  const latestBuild = (runs.workflow_runs || []).find(r =>
    String(r.path || "").includes("build-develop.yml") ||
    String(r.name || "").toLowerCase().includes("build develop")
  ) || (runs.workflow_runs || [])[0] || null;

  const allCommits = Array.isArray(compare.commits) ? compare.commits : [];
  const groups = groupPendingChanges(compare);
  const lastGroup = groups[0] || null;

  return {
    aheadBy: compare.ahead_by || 0,
    behindBy: compare.behind_by || 0,
    pendingChanges: groups.slice(0, 15),
    pendingChangesCount: groups.length,
    userCommitsCount: groups.length,
    lastUserCommit: lastGroup ? {
      sha: lastGroup.shortSha,
      message: lastGroup.message
    } : null,
    commits: allCommits.slice(-5).reverse().map(c => ({
      sha: c.sha.slice(0, 7),
      message: firstLine(c.commit?.message),
      date: c.commit?.author?.date || null
    })),
    latestWorkflow: latestBuild ? {
      name: latestBuild.name,
      status: latestBuild.status,
      conclusion: latestBuild.conclusion,
      updatedAt: latestBuild.updated_at
    } : null
  };
}

export async function undoDevelopChanges(env, options = { mode: "last" }) {
  const compare = await ghFetch(env, "/compare/main...develop");
  const plan = findUndoTarget(compare, options);
  if (plan.alreadyUpToDate) {
    return { alreadyUpToDate: true };
  }

  await ghFetch(env, "/git/refs/heads/develop", {
    method: "PATCH",
    body: JSON.stringify({ sha: plan.targetSha, force: true })
  });

  return {
    alreadyUpToDate: false,
    targetSha: plan.targetSha,
    undoneCount: plan.undoneCount,
    undoneMessage: plan.undoneMessage,
    undoneMessages: plan.undoneMessages,
    mode: plan.mode
  };
}

export async function mergeDevelopToMain(env) {
  try {
    const res = await ghFetch(env, "/merges", {
      method: "POST",
      body: JSON.stringify({
        base: "main",
        head: "develop",
        commit_message: "Publicar cambios aprobados desde develop"
      })
    });
    if (!res) {
      return { alreadyUpToDate: true, mergedSha: null };
    }
    return { alreadyUpToDate: false, mergedSha: res.sha };
  } catch (err) {
    if (err.status === 204 || err.status === 409) {
      throw err;
    }
    throw err;
  }
}
