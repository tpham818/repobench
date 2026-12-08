'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, screen, nativeTheme } = require('electron');

const git = require('./git');
const store = require('./store');

const userDataOverride = process.env.REPOBENCH_USER_DATA

if (userDataOverride) {
  app.setPath('userData', userDataOverride);
}

let mainWindow = null;

const DEFAULT_WINDOW = { width: 1180, height: 760 };

function resolveWindowBounds() {
  const saved = store.getWindowState();
  const width = Math.max(
    900,
    Math.min(Number(saved && saved.width) || DEFAULT_WINDOW.width, 2600),
  );
  const height = Math.max(
    600,
    Math.min(Number(saved && saved.height) || DEFAULT_WINDOW.height, 1700),
  );

  let x = saved && Number.isFinite(saved.x) ? saved.x : undefined;
  let y = saved && Number.isFinite(saved.y) ? saved.y : undefined;

  if (x !== undefined && y !== undefined) {
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      return (
        x < area.x + area.width &&
        x + width > area.x &&
        y < area.y + area.height &&
        y + height > area.y
      );
    });
    if (!visible) {
      x = undefined;
      y = undefined;
    }
  } else {
    x = undefined;
    y = undefined;
  }

  return { width, height, x, y };
}

const REPO_FN = {
  'repo:status': (repo) => git.getStatus(repo),
  'repo:branches': (repo) => git.getBranches(repo),
  'repo:log': (repo, limit, ref) => git.getLog(repo, limit || 300, ref || 'HEAD'),
  'repo:tags': (repo) => git.getTags(repo),
  'repo:remotes': (repo) => git.getRemotes(repo),
  'repo:identity': (repo) => git.getIdentity(repo),
  'repo:pinnedBranches': (repo) => store.getPinnedBranches(repo),
  'repo:setBranchPinned': (repo, name, pinned) => store.setBranchPinned(repo, name, pinned),
  'repo:fileDiff': (repo, filePath, untracked) => git.getFileDiff(repo, filePath, untracked),
  'repo:commitDiff': (repo, hash) => git.getCommitDiff(repo, hash),
  'repo:stashDiff': (repo, ref) => git.getStashDiff(repo, ref),
  'repo:stage': (repo, paths) => git.stage(repo, paths),
  'repo:stageAll': (repo) => git.stageAll(repo),
  'repo:unstage': (repo, paths) => git.unstage(repo, paths),
  'repo:unstageAll': (repo) => git.unstageAll(repo),
  'repo:discard': (repo, entries) => git.discard(repo, entries),
  'repo:applyHunk': (repo, patch, mode) => git.applyHunk(repo, patch, mode),
  'repo:commit': (repo, message, amend, signOff) =>
    git.commit(repo, message, amend, signOff === true),
  'repo:amendMessage': (repo, message) => git.amendMessage(repo, message),
  'repo:push': (repo) => git.push(repo),
  'repo:pull': (repo) => git.pull(repo),
  'repo:fetch': (repo) => git.fetchRemotes(repo),
  'repo:stashList': (repo) => git.stashList(repo),
  'repo:stashSave': (repo, message, includeUntracked) =>
    git.stashSave(repo, message, includeUntracked !== false),
  'repo:stashPop': (repo, ref) => git.stashPop(repo, ref),
  'repo:stashApply': (repo, ref, options) => git.stashApply(repo, ref, options),
  'repo:stashDrop': (repo, ref) => git.stashDrop(repo, ref),
  'repo:merge': (repo, branch, options) => git.merge(repo, branch, options),
  'repo:squash': (repo, count, message) => git.squash(repo, count, message),
  'repo:squashRange': (repo, oldest, newest, message) =>
    git.squashRange(repo, oldest, newest, message),
  'repo:editCommitMessage': (repo, hash, message) => git.editCommitMessage(repo, hash, message),
  'repo:resetToCommit': (repo, hash, mode) => git.resetToCommit(repo, hash, mode),
  'repo:revertCommits': (repo, hashes, options) => git.revertCommits(repo, hashes, options),
  'repo:undoLastCommit': (repo) => git.undoLastCommit(repo),
  'repo:createBranchAt': (repo, name, ref, options) =>
    git.createBranchAt(repo, name, ref, options),
  'repo:createTagAt': (repo, name, ref) => git.createTagAt(repo, name, ref),
  'repo:deleteTag': (repo, name) => git.deleteTag(repo, name),
  'repo:addRemote': (repo, name, url) => git.addRemote(repo, name, url),
  'repo:removeRemote': (repo, name) => git.removeRemote(repo, name),
  'repo:setRemoteUrl': (repo, name, url) => git.setRemoteUrl(repo, name, url),
  'repo:sync': (repo) => git.sync(repo),
  'repo:forcePush': (repo) => git.forcePush(repo),
  'repo:checkout': (repo, name, remote) => git.checkout(repo, name, remote),
  'repo:createBranch': (repo, name) => git.createBranch(repo, name),
  'repo:deleteBranch': (repo, name, options) => git.deleteBranch(repo, name, options),
  'repo:pullBranch': (repo, name) => git.pullBranch(repo, name),
  'repo:pushBranch': (repo, name) => git.pushBranch(repo, name),
  'repo:forcePushBranch': (repo, name) => git.forcePushBranch(repo, name),
  'repo:renameBranch': (repo, name, nextName) => git.renameBranch(repo, name, nextName),
  'repo:createPullRequest': async (repo, name, remote) => {
    const result = await git.pullRequestUrl(repo, name, remote);
    if (!result.ok) return result;
    try {
      await shell.openExternal(result.url);
      return { ok: true, message: `Opened ${result.url}` };
    } catch (error) {
      return { ok: false, message: String(error?.message || error) };
    }
  },
  'repo:openFolder': (repo) => shell.openPath(repo).then(() => ({ ok: true, message: '' })),
};

function openTerminal(target) {
  if (!target) return { ok: false, message: 'No folder to open.' };

  if (process.platform === 'darwin') {
    spawn('open', ['-a', 'Terminal', target], { detached: true, stdio: 'ignore' }).unref();
    return { ok: true, message: '' };
  }

  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', 'cmd', '/K', 'cd', '/d', target], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
    return { ok: true, message: '' };
  }

  spawn('x-terminal-emulator', ['-e', `cd '${String(target).replace(/'/g, `'\\''`)}' && exec bash`], {
    detached: true,
    stdio: 'ignore',
  }).unref();
  return { ok: true, message: '' };
}

const handlers = {
  'repos:list': () => store.listRepositories(),
  'repos:add': async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Add Git Repository',
      properties: ['openDirectory'],
      message: "Choose the repository's root folder (the folder that contains .git).",
    });
    if (res.canceled || !res.filePaths[0]) return { ok: false, canceled: true };
    return store.addRepository(res.filePaths[0]);
  },
  'repos:remove': (id) => store.removeRepository(id),
  'dialog:directory': async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    return res.canceled ? null : res.filePaths[0];
  },
  'repos:clone': async (url, parentDir, name) => {
    const result = await git.cloneRepository(url, parentDir, name);
    if (!result.ok) return result;
    const added = store.addRepository(result.path);
    return { ...result, repository: added.repository };
  },
  'app:platform': () => process.platform,
  'app:openPath': async (target) => {
    if (!target) return { ok: false, message: 'No folder to open.' };
    const error = await shell.openPath(target);
    return error ? { ok: false, message: error } : { ok: true, message: '' };
  },
  'app:openTerminal': (target) => openTerminal(target),
};

ipcMain.handle('api', async (_event, channel, args) => {
  const callArgs = Array.isArray(args) ? args : [];

  if (channel in REPO_FN) {
    const repo = callArgs[0];
    if (!store.isRepoPath(repo)) {
      throw new Error('Not a git repository: ' + String(repo));
    }
    return REPO_FN[channel](repo, ...callArgs.slice(1));
  }

  if (channel in handlers) {
    return handlers[channel](...callArgs);
  }

  throw new Error('Unknown IPC channel: ' + String(channel));
});

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const bounds = resolveWindowBounds();

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    center: bounds.x === undefined || bounds.y === undefined,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1f22' : '#ffffff',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 16, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  let saveTimer = null;
  const saveBoundsSoon = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isMaximized() || mainWindow.isFullScreen()) return;
      store.setWindowState(mainWindow.getBounds());
    }, 350);
  };

  mainWindow.on('resize', saveBoundsSoon);
  mainWindow.on('move', saveBoundsSoon);
  mainWindow.on('close', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (saveTimer) clearTimeout(saveTimer);
    if (!mainWindow.isMaximized() && !mainWindow.isFullScreen()) {
      store.setWindowState(mainWindow.getBounds());
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  buildMenu();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
