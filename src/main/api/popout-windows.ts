import path from 'path';
import { app, BrowserWindow } from 'electron';
import log from 'electron-log';
import { CONSTANTS, isPopOutId, PopOutId } from '@constants';
import { resolveHtmlPath } from '../util';

/**
 * Live modules in windows of their own.
 *
 * Each pop-out is the same renderer loaded with `?popout=<id>`, which mounts one
 * module in place of the whole app. It polls the game itself, exactly as the main
 * window does, so neither depends on the other being open — and closing a pop-out
 * costs the main window nothing.
 *
 * Main owns the windows because it is the only place that sees them close. The
 * list is pushed to every window on each change, so a card swaps back into the
 * page the instant its window goes, whether the steward closed it from the card,
 * the window's own close button, or by quitting the app.
 */

/** Opening size per module: enough to read it without resizing. */
const SIZES: Record<PopOutId, { width: number; height: number }> = {
  'track-map': { width: 760, height: 780 },
  'car-state': { width: 980, height: 720 },
  alerts: { width: 560, height: 720 },
  'flag-status': { width: 900, height: 280 },
  telemetry: { width: 820, height: 760 },
  'timing-table': { width: 1180, height: 820 },
  'pressure-monitor': { width: 640, height: 520 },
};

const windows = new Map<PopOutId, BrowserWindow>();

/** A pop-out is for reading beside the game, so it does not need to be tiny. */
const MIN_WIDTH = 360;
const MIN_HEIGHT = 200;

export const listPopOuts = (): PopOutId[] => [...windows.keys()];

/** Tells every window which modules are out, main window and pop-outs alike. */
const broadcast = () => {
  const open = listPopOuts();
  BrowserWindow.getAllWindows().forEach((window) => {
    if (!window.isDestroyed()) {
      window.webContents.send(CONSTANTS.API.PUSH_POPOUTS, open);
    }
  });
};

export const openPopOut = (id: unknown, title?: unknown) => {
  if (!isPopOutId(id)) {
    log.warn(`popout: refused to open unknown module ${String(id)}`);
    return;
  }

  const existing = windows.get(id);
  if (existing && !existing.isDestroyed()) {
    // Already out: bring it forward rather than opening a second copy.
    if (existing.isMinimized()) {
      existing.restore();
    }
    existing.focus();
    return;
  }

  const resources = app.isPackaged
    ? path.join(process.resourcesPath, 'assets')
    : path.join(__dirname, '../../assets');

  const window = new BrowserWindow({
    ...SIZES[id],
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: typeof title === 'string' && title ? title : 'LMU Steward',
    icon: path.join(resources, 'icon.png'),
    backgroundColor: '#0B1218',
    autoHideMenuBar: true,
    webPreferences: {
      preload: app.isPackaged
        ? path.join(__dirname, 'preload.js')
        : path.join(__dirname, '../../.erb/dll/preload.js'),
    },
  });

  window.setMenuBarVisibility(false);
  // A pop-out never opens anything further, and never navigates away.
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  window.loadURL(`${resolveHtmlPath('index.html')}?popout=${id}`);

  window.on('closed', () => {
    // Only drop the entry if it is still this window: a fast close-and-reopen
    // must not delete the new one.
    if (windows.get(id) === window) {
      windows.delete(id);
    }
    broadcast();
  });

  windows.set(id, window);
  broadcast();
};

export const closePopOut = (id: unknown) => {
  if (!isPopOutId(id)) {
    return;
  }
  const window = windows.get(id);
  if (window && !window.isDestroyed()) {
    // `closed` does the bookkeeping, so there is one path for every way out.
    window.close();
  }
};

export const closeAllPopOuts = () => {
  [...windows.values()].forEach((window) => {
    if (!window.isDestroyed()) {
      window.close();
    }
  });
};

/** Channel handlers, in the shape the IPC table wants. */
export const handlePopOutOpen = (
  _event: Electron.IpcMainEvent,
  payload: { id?: unknown; title?: unknown } | undefined,
) => {
  openPopOut(payload?.id, payload?.title);
};

export const handlePopOutClose = (
  _event: Electron.IpcMainEvent,
  payload: { id?: unknown } | undefined,
) => {
  closePopOut(payload?.id);
};

export const getPopOuts = (event: Electron.IpcMainEvent) => {
  event.reply(CONSTANTS.API.GET_POPOUTS, listPopOuts());
};
