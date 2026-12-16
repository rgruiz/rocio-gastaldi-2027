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

export async function commitFilesToBranch(env, { branch = "develop", message, textFiles = [], binaryFiles = [] }) {
  const ref = await ghFetch(env, `/git/ref/heads/${encodeURIComponent(branch)}`);
  const parentSha = ref.object.sha;
  const parentCommit = await ghFetch(env, `/git/commits/${parentSha}`);
  const baseTreeSha = parentCommit.tree.sha;

  const blobJobs = [
    ...textFiles.map(async f => {
      const blob = await ghFetch(env, "/git/blobs", {
        method: "POST",
        body: JSON.stringify({
          content: encodeUtf8Base64(f.content),
          encoding: "base64"
        })
      });
      return { path: f.path, mode: "100644", type: "blob", sha: blob.sha };
    }),
    ...binaryFiles.map(async f => {
      const blob = await ghFetch(env, "/git/blobs", {
        method: "POST",
        body: JSON.stringify({
          content: f.base64,
          encoding: "base64"
        })
      });
      return { path: f.path, mode: "100644", type: "blob", sha: blob.sha };
    })
  ];

  const treeEntries = await Promise.all(blobJobs);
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

export function findUndoTarget(compare, mode = "last") {
  const commits = Array.isArray(compare?.commits) ? compare.commits : [];
  if (!compare?.ahead_by || commits.length === 0 || !compare?.base_commit?.sha) {
    return { alreadyUpToDate: true };
  }

  if (mode === "all") {
    return {
      alreadyUpToDate: false,
      targetSha: compare.base_commit.sha,
      undoneMessage: "todos los cambios pendientes en develop",
      mode: "all"
    };
  }

  for (let i = commits.length - 1; i >= 0; i--) {
    const c = commits[i];
    if (!isAutoBuildCommit(c)) {
      const targetSha = c?.parents?.[0]?.sha || compare.base_commit.sha;
      return {
        alreadyUpToDate: false,
        targetSha,
        undoneMessage: firstLine(c?.commit?.message) || c.sha.slice(0, 7),
        mode: "last"
      };
    }
  }

  return {
    alreadyUpToDate: false,
    targetSha: compare.base_commit.sha,
    undoneMessage: firstLine(commits[commits.length - 1]?.commit?.message) || "último build",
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
  const userCommits = allCommits.filter(c => !isAutoBuildCommit(c));
  const lastUserRaw = userCommits[userCommits.length - 1] || allCommits[allCommits.length - 1] || null;

  return {
    aheadBy: compare.ahead_by || 0,
    behindBy: compare.behind_by || 0,
    userCommitsCount: userCommits.length,
    lastUserCommit: lastUserRaw ? {
      sha: lastUserRaw.sha.slice(0, 7),
      message: firstLine(lastUserRaw.commit?.message)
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

export async function undoDevelopChanges(env, mode = "last") {
  const compare = await ghFetch(env, "/compare/main...develop");
  const plan = findUndoTarget(compare, mode);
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
    undoneMessage: plan.undoneMessage,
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
