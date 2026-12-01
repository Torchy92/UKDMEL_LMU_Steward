import { dialog, shell } from 'electron';
import { existsSync, readFileSync } from 'fs';
import { spawn } from 'child_process';
import path from 'path';
import { CONSTANTS } from '@constants';
import {
  getLmuExecutablePathValidationError,
  readUserSettings,
} from './user-settings';

const LMU_EXECUTABLE_KEYS = [
  'lmuExecutablePath',
  'lmuPath',
  'executablePath',
] as const;
const LMU_EXECUTABLE_FILE_NAME = 'Le Mans Ultimate.exe';

const toErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  const normalized = String(error ?? '').trim();
  return normalized || fallback;
};

const normalizeExecutablePath = (candidatePath: string): string => {
  const trimmedPath = String(candidatePath ?? '').trim();
  if (!trimmedPath) {
    return '';
  }

  if (/\.exe$/i.test(trimmedPath)) {
    return trimmedPath;
  }

  return path.join(trimmedPath, LMU_EXECUTABLE_FILE_NAME);
};

export const getConfiguredLmuExecutablePath = async (): Promise<
  string | null
> => {
  const settings = await readUserSettings();

  for (const key of LMU_EXECUTABLE_KEYS) {
    const value = settings[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return normalizeExecutablePath(value);
    }
  }

  return normalizeExecutablePath(CONSTANTS.LMU_DEFAULT_EXECUTABLE_PATH);
};

/**
 * How the game was started.
 *
 * Only the first two go through the game's anti-cheat, which online play
 * requires: the game refuses to join a server unless EasyAntiCheat started it.
 * Running `Le Mans Ultimate.exe` directly skips that, which is why a game opened
 * that way works offline and nowhere else.
 */
export type LmuLaunchMethod =
  /** Through Steam, exactly as its Play button does. */
  | 'steam'
  /** Through the game's own anti-cheat starter, `start_protected_game.exe`. */
  | 'protected-launcher'
  /** The bare executable. No anti-cheat. */
  | 'direct';

const PROTECTED_LAUNCHER_FILE_NAME = 'start_protected_game.exe';

/** The shown-to-the-player warning for the one launch that cannot go online. */
export const NO_ANTI_CHEAT_WARNING =
  'LMU was started without its anti-cheat, so online play will not work. Start it from Steam to play online.';

/**
 * The game's Steam app id, from the `steam_appid.txt` it ships beside its
 * executable. Checked to be digits only before it is put into a URL.
 */
export const readSteamAppId = (gameDirectory: string): string | undefined => {
  try {
    const text = readFileSync(
      path.join(gameDirectory, 'steam_appid.txt'),
      'utf8',
    ).trim();
    return /^\d{1,12}$/.test(text) ? text : undefined;
  } catch {
    return undefined;
  }
};

const spawnDetached = (target: string, cwd: string): void => {
  const child = spawn(target, [], {
    cwd,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
};

/**
 * Starts the game the way that keeps its anti-cheat, falling back only as far as
 * it must.
 *
 * 1. **Through Steam** (`steam://rungameid/<app id>`), which is what the Play
 *    button does and so what the game expects. Preferred because Steam also
 *    supplies the account the game signs in with.
 * 2. **Through `start_protected_game.exe`**, the game's own anti-cheat starter,
 *    when Steam cannot be asked.
 * 3. **The bare executable**, as this app always used to, with a warning that
 *    online play will not work — better a game that starts than none, but never
 *    silently.
 */
export const launchLmu = async (
  executablePath: string,
): Promise<{ launchMethod: LmuLaunchMethod; warning?: string }> => {
  const gameDirectory = path.dirname(executablePath);

  const steamAppId = readSteamAppId(gameDirectory);
  if (steamAppId) {
    try {
      await shell.openExternal(`steam://rungameid/${steamAppId}`);
      return { launchMethod: 'steam' };
    } catch (steamError) {
      console.warn('Could not start LMU through Steam.', steamError);
    }
  }

  const protectedLauncher = path.join(
    gameDirectory,
    PROTECTED_LAUNCHER_FILE_NAME,
  );
  if (existsSync(protectedLauncher)) {
    try {
      spawnDetached(protectedLauncher, gameDirectory);
      return { launchMethod: 'protected-launcher' };
    } catch (launcherError) {
      console.warn('Could not start the anti-cheat launcher.', launcherError);
    }
  }

  try {
    spawnDetached(executablePath, gameDirectory);
  } catch (spawnError) {
    const shellOpenError = await shell.openPath(executablePath);
    if (shellOpenError) {
      throw new Error(
        `Failed to launch LMU via spawn and shell fallback. ${shellOpenError}`,
      );
    }
    console.warn(
      'Spawn launch failed. LMU launched using shell.openPath fallback.',
      spawnError,
    );
  }

  return { launchMethod: 'direct', warning: NO_ANTI_CHEAT_WARNING };
};

export const postLaunchLmu = async (event: Electron.IpcMainEvent) => {
  try {
    const executablePath = await getConfiguredLmuExecutablePath();

    if (!executablePath) {
      event.reply(CONSTANTS.API.POST_LAUNCH_LMU, {
        status: 'error',
        message:
          'LMU executable path is not configured. Add it from settings and try again.',
      });
      return;
    }

    const executablePathValidationError =
      getLmuExecutablePathValidationError(executablePath);
    if (executablePathValidationError) {
      event.reply(CONSTANTS.API.POST_LAUNCH_LMU, {
        status: 'error',
        message: executablePathValidationError,
      });
      return;
    }

    if (!existsSync(executablePath)) {
      event.reply(CONSTANTS.API.POST_LAUNCH_LMU, {
        status: 'error',
        message:
          'Configured LMU executable path was not found. Update your path in settings.',
      });
      return;
    }

    const { launchMethod, warning } = await launchLmu(executablePath);

    event.reply(CONSTANTS.API.POST_LAUNCH_LMU, {
      status: 'success',
      data: {
        executablePath,
        launchMethod,
        warning,
      },
    });
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.POST_LAUNCH_LMU, {
      status: 'error',
      message: toErrorMessage(error, 'Unable to launch LMU.'),
    });
  }
};

export const closeLmu = async (): Promise<void> => {
  const response = await fetch(
    `${CONSTANTS.LMU_API_BASE_URL}/navigation/action/NAV_EXIT`,
    {
      method: 'POST',
    },
  );

  if (!response.ok) {
    throw new Error(`API responded with status ${response.status}`);
  }
};

export const postCloseLmu = async (event: Electron.IpcMainEvent) => {
  try {
    await closeLmu();

    event.reply(CONSTANTS.API.POST_CLOSE_LMU, {
      status: 'success',
    });
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.POST_CLOSE_LMU, {
      status: 'error',
      message: toErrorMessage(error, 'Unable to close LMU.'),
    });
  }
};

export const postOpenSettings = async (event: Electron.IpcMainEvent) => {
  event.reply(CONSTANTS.API.POST_OPEN_SETTINGS, {
    status: 'success',
    data: {
      openRoute: '/user-settings',
    },
  });
};

export const postSelectLmuExecutable = async (event: Electron.IpcMainEvent) => {
  try {
    const response = await dialog.showOpenDialog({
      title: 'Select Le Mans Ultimate executable',
      properties: ['openFile'],
      filters: [
        { name: 'Executable', extensions: ['exe'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });

    if (response.canceled || response.filePaths.length === 0) {
      event.reply(CONSTANTS.API.POST_SELECT_LMU_EXECUTABLE, {
        status: 'success',
        data: {
          canceled: true,
        },
      });
      return;
    }

    event.reply(CONSTANTS.API.POST_SELECT_LMU_EXECUTABLE, {
      status: 'success',
      data: {
        canceled: false,
        lmuExecutablePath: normalizeExecutablePath(response.filePaths[0]),
      },
    });
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.POST_SELECT_LMU_EXECUTABLE, {
      status: 'error',
      message: toErrorMessage(error, 'Unable to select LMU executable path.'),
    });
  }
};

export const postSelectLmuReplayDirectory = async (
  event: Electron.IpcMainEvent,
) => {
  try {
    const response = await dialog.showOpenDialog({
      title: 'Select Le Mans Ultimate replay directory',
      properties: ['openDirectory'],
    });

    if (response.canceled || response.filePaths.length === 0) {
      event.reply(CONSTANTS.API.POST_SELECT_LMU_REPLAY_DIRECTORY, {
        status: 'success',
        data: {
          canceled: true,
        },
      });
      return;
    }

    event.reply(CONSTANTS.API.POST_SELECT_LMU_REPLAY_DIRECTORY, {
      status: 'success',
      data: {
        canceled: false,
        lmuReplayDirectoryPath: response.filePaths[0],
      },
    });
  } catch (error: unknown) {
    event.reply(CONSTANTS.API.POST_SELECT_LMU_REPLAY_DIRECTORY, {
      status: 'error',
      message: toErrorMessage(error, 'Unable to select replay directory path.'),
    });
  }
};
