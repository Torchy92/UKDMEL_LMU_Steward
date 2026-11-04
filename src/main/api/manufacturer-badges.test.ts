/**
 * @jest-environment node
 */
import { createWriteStream, mkdirSync, mkdtempSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';
import { ZipFile } from 'yazl';

const mockResize = jest.fn(() => ({
  toDataURL: () => 'data:image/png;base64,RESIZED',
}));
const mockCreateFromBuffer = jest.fn((_buffer: Buffer) => ({
  isEmpty: () => false,
  resize: mockResize,
}));

jest.mock('electron', () => ({
  nativeImage: {
    createFromBuffer: (buffer: Buffer) => mockCreateFromBuffer(buffer),
  },
}));

jest.mock('electron-log', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

let mockExecutable: string | null = null;
jest.mock('./lmu-launch', () => ({
  getConfiguredLmuExecutablePath: async () => mockExecutable,
}));

const FOLDER = 'start/images/manufacturer/';

const svg = (label: string, padding = 0) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><title>${label}</title>${' '.repeat(padding)}</svg>`,
  );

const decode = (uri: string): string =>
  Buffer.from(uri.split(',')[1], 'base64').toString('utf8');

/** Writes a zip shaped like the game's UI package. */
const buildPackage = (
  destination: string,
  files: Record<string, Buffer>,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const zip = new ZipFile();
    Object.entries(files).forEach(([name, contents]) =>
      zip.addBuffer(contents, name),
    );
    const out = createWriteStream(destination);
    out.on('close', resolve);
    out.on('error', reject);
    zip.outputStream.pipe(out);
    zip.end();
  });

let directory: string;

// eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
const load = () =>
  require('./manufacturer-badges') as typeof import('./manufacturer-badges');

beforeEach(() => {
  jest.resetModules();
  jest.clearAllMocks();
  directory = mkdtempSync(path.join(os.tmpdir(), 'lmu-badges-'));
  mockExecutable = null;
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const zipAt = async (files: Record<string, Buffer>) => {
  const zipPath = path.join(directory, 'UI.zip');
  await buildPackage(zipPath, files);
  return zipPath;
};

describe('readManufacturerBadges', () => {
  it('should return each make as an image data URI', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Toyota.svg`]: svg('toyota'),
      [`${FOLDER}Brand=BMW.svg`]: svg('bmw'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(Object.keys(badges).sort()).toEqual(['BMW', 'Toyota']);
    expect(badges.BMW.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(decode(badges.BMW)).toContain('<title>bmw</title>');
  });

  it('should keep the make name exactly as the file spells it', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Mercedes-AMG.svg`]: svg('amg'),
      [`${FOLDER}Brand=Aston Martin.svg`]: svg('am'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(Object.keys(badges).sort()).toEqual([
      'Aston Martin',
      'Mercedes-AMG',
    ]);
  });

  it('should prefer the plain badge, which is drawn for a dark background', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=BMW.svg`]: svg('plain'),
      [`${FOLDER}Brand=BMW Dark.svg`]: svg('dark'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(decode(badges.BMW)).toContain('plain');
    expect(Object.keys(badges)).toEqual(['BMW']);
  });

  it('should fall back to the dark badge when a make has no other', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Lexus Dark.svg`]: svg('lexus-dark'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(decode(badges.Lexus)).toContain('lexus-dark');
  });

  it('should use a shrunken PNG instead of a very heavy vector', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Porsche.svg`]: svg('heavy', 200 * 1024),
      [`${FOLDER}Brand=Porsche.png`]: Buffer.from('png-bytes'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(badges.Porsche).toBe('data:image/png;base64,RESIZED');
    expect(mockResize).toHaveBeenCalledWith({ height: 96 });
  });

  it('should still use a heavy vector when there is no PNG to use instead', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Lamborghini.svg`]: svg('heavy', 200 * 1024),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(decode(badges.Lamborghini)).toContain('heavy');
  });

  it('should ignore anything outside the manufacturer folder', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Ford.svg`]: svg('ford'),
      'start/images/team/Brand=Rogue.svg': svg('rogue'),
      'start/assets/Brand=Other.svg': svg('other'),
      [`${FOLDER}readme.txt`]: Buffer.from('not a badge'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(Object.keys(badges)).toEqual(['Ford']);
  });

  it('should refuse a file too large to be a badge', async () => {
    const zipPath = await zipAt({
      [`${FOLDER}Brand=Huge.svg`]: svg('huge', 3 * 1024 * 1024),
      [`${FOLDER}Brand=Ford.svg`]: svg('ford'),
    });

    const badges = await load().readManufacturerBadges(zipPath);

    expect(Object.keys(badges)).toEqual(['Ford']);
  });

  it('should return nothing for a package with no badges', async () => {
    const zipPath = await zipAt({ 'start/index.html': Buffer.from('<html>') });

    expect(await load().readManufacturerBadges(zipPath)).toEqual({});
  });

  it('should reject a file that is not a zip', async () => {
    const notZip = path.join(directory, 'UI.zip');
    await buildPackage(path.join(directory, 'other.zip'), {});
    // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
    require('fs').writeFileSync(notZip, 'definitely not a zip file');

    await expect(load().readManufacturerBadges(notZip)).rejects.toThrow();
  });
});

describe('getManufacturerBadges', () => {
  /** An install laid out as the game's is, with `Bin/UI.zip` beside the exe. */
  const install = async (files: Record<string, Buffer>) => {
    const root = path.join(directory, 'Le Mans Ultimate');
    mkdirSync(path.join(root, 'Bin'), { recursive: true });
    await buildPackage(path.join(root, 'Bin', 'UI.zip'), files);
    mockExecutable = path.join(root, 'Le Mans Ultimate.exe');
  };

  it('should find the package beside the configured game executable', async () => {
    await install({ [`${FOLDER}Brand=Ford.svg`]: svg('ford') });

    const badges = await load().getManufacturerBadges();

    expect(Object.keys(badges)).toEqual(['Ford']);
  });

  it('should have no badges when no game is configured', async () => {
    mockExecutable = null;

    expect(await load().getManufacturerBadges()).toEqual({});
  });

  it('should have no badges when the game is not installed there', async () => {
    mockExecutable = path.join(directory, 'nowhere', 'Le Mans Ultimate.exe');

    expect(await load().getManufacturerBadges()).toEqual({});
  });

  it('should read the package once and then answer from memory', async () => {
    await install({ [`${FOLDER}Brand=Ford.svg`]: svg('ford') });
    const badges = load();

    const first = await badges.getManufacturerBadges();
    rmSync(path.join(directory, 'Le Mans Ultimate'), {
      recursive: true,
      force: true,
    });
    const second = await badges.getManufacturerBadges();

    expect(second).toBe(first);
  });

  it('should look again next time when the package had no badges in it', async () => {
    await install({ 'start/index.html': Buffer.from('<html>') });
    const badges = load();
    expect(await badges.getManufacturerBadges()).toEqual({});

    await install({ [`${FOLDER}Brand=Ford.svg`]: svg('ford') });

    expect(Object.keys(await badges.getManufacturerBadges())).toEqual(['Ford']);
  });

  it('should answer a request over the channel', async () => {
    await install({ [`${FOLDER}Brand=Ford.svg`]: svg('ford') });
    const event = { reply: jest.fn() };

    await load().getManufacturerBadgesHandler(event as never);

    expect(event.reply).toHaveBeenCalledWith(
      'get.manufacturer-badges',
      expect.objectContaining({
        status: 'success',
        data: expect.objectContaining({ Ford: expect.any(String) }),
      }),
    );
  });
});
