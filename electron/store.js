'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');
const { isRepo, discoverRepos } = require('./git');

function storeFile() {
  return path.join(app.getPath('userData'), 'repobench.json');
}

function makeRepository(repoPath) {
  const resolved = path.resolve(repoPath);
  return {
    id: crypto.randomUUID(),
    name: path.basename(resolved) || resolved,
    path: resolved,
    addedAt: new Date().toISOString(),
  };
}

function writeStore(data) {
  const file = storeFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

/**
 * Normalize both the current repository format and the older parent-folder
 * ("projects") format into a single repository list.
 */
function normalizeStore(data) {
  if (!data || typeof data !== 'object') return null;

  if (Array.isArray(data.repositories)) {
    return {
      repositories: data.repositories,
      windowState: data.windowState || null,
    };
  }

  if (Array.isArray(data.projects)) {
    const paths = new Set();
    for (const project of data.projects) {
      const projectPath = project && project.path;
      if (!projectPath || !fs.existsSync(projectPath)) continue;

      if (isRepo(projectPath)) {
        paths.add(path.resolve(projectPath));
        continue;
      }
      try {
        for (const repoPath of discoverRepos(projectPath)) {
          paths.add(path.resolve(repoPath));
        }
      } catch {
        /* skip unreadable folders */
      }
    }
    return {
      repositories: [...paths].map(makeRepository),
      windowState: data.windowState || null,
    };
  }

  return null;
}

function readStore() {
  try {
    const raw = fs.readFileSync(storeFile(), 'utf8');
    const normalized = normalizeStore(JSON.parse(raw));
    if (normalized) return normalized;
  } catch {
    /* fall through to the empty store */
  }

  return { repositories: [], windowState: null };
}

function listRepositories() {
  const data = readStore();
  return data.repositories
    .map((repository) => ({
      ...repository,
      exists: fs.existsSync(repository.path) && isRepo(repository.path),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function addRepository(dir) {
  const resolved = path.resolve(dir);

  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    return { ok: false, message: 'That path is not a folder.' };
  }

  if (!isRepo(resolved)) {
    return {
      ok: false,
      message:
        "That folder isn't a Git repository. Choose the repository's root folder (the folder that contains .git).",
    };
  }

  const data = readStore();
  const existing = data.repositories.find((repository) => repository.path === resolved);
  if (existing) {
    return { ok: true, repository: existing };
  }

  const repository = makeRepository(resolved);
  data.repositories.push(repository);
  writeStore(data);
  return { ok: true, repository };
}

function removeRepository(id) {
  const data = readStore();
  writeStore({
    ...data,
    repositories: data.repositories.filter((repository) => repository.id !== id),
  });
  return { ok: true };
}

function getWindowState() {
  return readStore().windowState || null;
}

function setWindowState(bounds) {
  if (!bounds) return;
  const data = readStore();
  data.windowState = {
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
  };
  writeStore(data);
}

function isRepoPath(p) {
  return typeof p === 'string' && isRepo(p);
}

module.exports = {
  listRepositories,
  addRepository,
  removeRepository,
  getWindowState,
  setWindowState,
  isRepoPath,
};
