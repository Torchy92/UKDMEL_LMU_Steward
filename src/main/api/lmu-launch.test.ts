/**
 * @jest-environment node
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';

const mockOpenExternal = jest.fn();
const mockOpenPath = jest.fn();
jest.mock('electron', () => ({
  dialog: {},
  shell: {
    openExternal: (url: string) => mockOpenExternal(url),
    openPath: (target: string) => mockOpenPath(target),
  },
}));

const mockSpawn = jest.fn();
jest.mock('child_process', () => ({
  spawn: (...args: unknown[]) => mockSpawn(...args),
}));

jest.mock('./user-settings', () => ({
  getLmuExecutablePathValidationError: () => null,
  readUserSettings: async () => ({}),
}));

/**
 * What the game needs to be started online: Steam asked to run it, which runs the
 * game's anti-cheat first. `Le Mans Ultimate.exe` run on its own skips that, and
 * the game then refuses to join any server — the reported problem.
 */

let root: string;
let gameDirectory: string;
let executable: string;

// eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
const load = () => require('./lmu-launch') as typeof import('./lmu-launch');

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
  mockOpenExternal.mockResolvedValue(undefined);
  mockOpenPath.mockResolvedValue('');
  mockSpawn.mockReturnValue({ unref: jest.fn() });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);

  root = mkdtempSync(path.join(os.tmpdir(), 'lmu-launch-'));
  gameDirectory = path.join(root, 'Le Mans Ultimate');
  mkdirSync(gameDirectory);
  executable = path.join(gameDirectory, 'Le Mans Ultimate.exe');
  writeFileSync(executable, '');
});

afterEach(() => {
  jest.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

const withAppId = (id = '2399420') =>
  writeFileSync(path.join(gameDirectory, 'steam_appid.txt'), `${id}\n`);
const withProtectedLauncher = () =>
  writeFileSync(path.join(gameDirectory, 'start_protected_game.exe'), '');

describe('readSteamAppId', () => {
  it('should read the app id the game ships beside its executable', () => {
    withAppId('2399420');

    expect(load().readSteamAppId(gameDirectory)).toBe('2399420');
  });

  it('should find nothing when the file is not there', () => {
    expect(load().readSteamAppId(gameDirectory)).toBeUndefined();
  });

  it.each(['', 'abc', '123 && calc', '../../x', '12.5', '1'.repeat(30)])(
    'should not accept %p, which could end up in a URL',
    (contents) => {
      withAppId(contents);

      expect(load().readSteamAppId(gameDirectory)).toBeUndefined();
    },
  );
});

describe('launchLmu', () => {
  it('should start the game through Steam, which runs the anti-cheat', async () => {
    withAppId();

    const result = await load().launchLmu(executable);

    expect(mockOpenExternal).toHaveBeenCalledWith('steam://rungameid/2399420');
    expect(result).toEqual({ launchMethod: 'steam' });
  });

  it('should not run the bare executable when Steam took the request', async () => {
    withAppId();

    await load().launchLmu(executable);

    expect(mockSpawn).not.toHaveBeenCalled();
  });

  it('should carry no warning when the anti-cheat is kept', async () => {
    withAppId();

    expect((await load().launchLmu(executable)).warning).toBeUndefined();
  });

  it('should use the game’s own anti-cheat starter when Steam cannot be asked', async () => {
    withAppId();
    withProtectedLauncher();
    mockOpenExternal.mockRejectedValue(new Error('no protocol handler'));

    const result = await load().launchLmu(executable);

    expect(mockSpawn).toHaveBeenCalledWith(
      path.join(gameDirectory, 'start_protected_game.exe'),
      [],
      expect.objectContaining({ cwd: gameDirectory, detached: true }),
    );
    expect(result.launchMethod).toBe('protected-launcher');
    expect(result.warning).toBeUndefined();
  });

  it('should use the anti-cheat starter when there is no app id to give Steam', async () => {
    withProtectedLauncher();

    const result = await load().launchLmu(executable);

    expect(mockOpenExternal).not.toHaveBeenCalled();
    expect(result.launchMethod).toBe('protected-launcher');
  });

  it('should fall back to the bare executable, and say it cannot go online', async () => {
    const { launchLmu, NO_ANTI_CHEAT_WARNING } = load();

    const result = await launchLmu(executable);

    expect(mockSpawn).toHaveBeenCalledWith(
      executable,
      [],
      expect.objectContaining({ cwd: gameDirectory, detached: true }),
    );
    expect(result).toEqual({
      launchMethod: 'direct',
      warning: NO_ANTI_CHEAT_WARNING,
    });
    expect(NO_ANTI_CHEAT_WARNING).toMatch(/online/i);
  });

  it('should fall back to the bare executable when both anti-cheat routes fail', async () => {
    withAppId();
    withProtectedLauncher();
    mockOpenExternal.mockRejectedValue(new Error('no steam'));
    mockSpawn.mockImplementationOnce(() => {
      throw new Error('blocked');
    });

    const result = await load().launchLmu(executable);

    expect(result.launchMethod).toBe('direct');
    expect(result.warning).toBeTruthy();
  });

  it('should try the shell when even spawning the executable fails', async () => {
    mockSpawn.mockImplementation(() => {
      throw new Error('spawn failed');
    });

    const result = await load().launchLmu(executable);

    expect(mockOpenPath).toHaveBeenCalledWith(executable);
    expect(result.launchMethod).toBe('direct');
  });

  it('should fail when nothing at all can start the game', async () => {
    mockSpawn.mockImplementation(() => {
      throw new Error('spawn failed');
    });
    mockOpenPath.mockResolvedValue('Access denied');

    await expect(load().launchLmu(executable)).rejects.toThrow(
      /Failed to launch LMU/,
    );
  });
});

describe('postLaunchLmu', () => {
  it('should report how the game was started, and any warning', async () => {
    withAppId();
    const event = { reply: jest.fn() };
    // The configured path comes from settings; point it at this fake install.
    jest.doMock('./user-settings', () => ({
      getLmuExecutablePathValidationError: () => null,
      readUserSettings: async () => ({ lmuExecutablePath: executable }),
    }));

    await load().postLaunchLmu(event as never);

    expect(event.reply).toHaveBeenCalledWith(
      'post.launch-lmu',
      expect.objectContaining({
        status: 'success',
        data: expect.objectContaining({
          executablePath: executable,
          launchMethod: 'steam',
        }),
      }),
    );
  });
});
