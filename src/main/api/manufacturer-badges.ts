import { existsSync } from 'fs';
import path from 'path';
import { nativeImage } from 'electron';
import log from 'electron-log';
import { Entry, open, ZipFile } from 'yauzl';
import { CONSTANTS } from '@constants';
import { getConfiguredLmuExecutablePath } from './lmu-launch';

/**
 * Manufacturer badges, read from the player's own copy of the game.
 *
 * Le Mans Ultimate ships one logo per make in its UI package
 * (`Bin/UI.zip`, under `start/images/manufacturer/`). They are the game's
 * assets and the makers' trademarks, so they are **not** copied into this app:
 * they are read from the installation on the player's machine when the live view
 * asks, held in memory, and never written anywhere. A machine without the game
 * has no badges, which is the right answer — and an app that shipped them would
 * be redistributing someone else's artwork.
 */

const BADGE_FOLDER = 'start/images/manufacturer/';
const UI_PACKAGE = path.join('Bin', 'UI.zip');

/**
 * `Brand=Aston Martin.svg`, `Brand=BMW Dark.svg`, `Brand=Porsche.png`.
 *
 * "Dark" is the variant drawn in dark ink for a light background. This app is
 * dark, so the plain one — drawn in white — is the one wanted, and "Dark" is
 * only a fallback for a make that has no other.
 */
const BADGE_FILE = /^Brand=(.+?)( Dark)?\.(svg|png)$/;

/**
 * The most a vector badge may weigh before its raster twin is used instead.
 *
 * Porsche's is 843 KB as an SVG against a size nobody draws above 24 pixels, and
 * it would cross the IPC boundary and sit in memory for every window. Its PNG is
 * shrunk to the size actually drawn.
 */
const MAX_SVG_BYTES = 150 * 1024;

/** Nothing in the folder is legitimately larger than this. */
const MAX_ENTRY_BYTES = 2 * 1024 * 1024;

/** Pixels tall. Twice the largest size drawn, so it stays sharp on a dense display. */
const RASTER_HEIGHT = 96;

interface BadgeSource {
  svg?: Entry;
  darkSvg?: Entry;
  png?: Entry;
}

/** Zip entries are sometimes stored with Windows separators. */
const normaliseName = (name: string): string => name.replace(/\\/g, '/');

const openZip = (zipPath: string): Promise<ZipFile> =>
  new Promise((resolve, reject) => {
    open(zipPath, { lazyEntries: true, autoClose: false }, (error, zip) => {
      if (error || !zip) {
        reject(error ?? new Error('Unable to open the UI package.'));
        return;
      }
      resolve(zip);
    });
  });

/** Every badge file in the package, grouped by make. */
const indexBadges = (zip: ZipFile): Promise<Map<string, BadgeSource>> =>
  new Promise((resolve, reject) => {
    const sources = new Map<string, BadgeSource>();

    zip.on('error', reject);
    zip.on('end', () => resolve(sources));
    zip.on('entry', (entry: Entry) => {
      const name = normaliseName(entry.fileName);

      if (
        name.startsWith(BADGE_FOLDER) &&
        entry.uncompressedSize <= MAX_ENTRY_BYTES
      ) {
        const match = path.posix.basename(name).match(BADGE_FILE);
        if (match) {
          const [, brand, dark, extension] = match;
          const source = sources.get(brand) ?? {};
          if (extension === 'png') {
            // Only the plain PNG is ever wanted, as the raster fallback.
            if (!dark) {
              source.png = entry;
            }
          } else if (dark) {
            source.darkSvg = entry;
          } else {
            source.svg = entry;
          }
          sources.set(brand, source);
        }
      }

      zip.readEntry();
    });

    zip.readEntry();
  });

const readEntry = (zip: ZipFile, entry: Entry): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    zip.openReadStream(entry, (error, stream) => {
      if (error || !stream) {
        reject(error ?? new Error('Unable to read a badge.'));
        return;
      }
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('error', reject);
      stream.on('end', () => resolve(Buffer.concat(chunks)));
    });
  });

const svgDataUri = (svg: Buffer): string =>
  `data:image/svg+xml;base64,${svg.toString('base64')}`;

/**
 * One make's badge as a data URI, or `undefined` if nothing usable is in the
 * package for it.
 *
 * A data URI because it goes straight into an `<img>`, where an SVG cannot run
 * script or fetch anything — which is also why the package's SVGs are safe to
 * hand over unmodified.
 */
const loadBadge = async (
  zip: ZipFile,
  source: BadgeSource,
): Promise<string | undefined> => {
  const light = source.svg;
  if (light && light.uncompressedSize <= MAX_SVG_BYTES) {
    return svgDataUri(await readEntry(zip, light));
  }

  if (source.png) {
    const image = nativeImage.createFromBuffer(
      await readEntry(zip, source.png),
    );
    if (!image.isEmpty()) {
      return image.resize({ height: RASTER_HEIGHT }).toDataURL();
    }
  }

  // A heavy vector with no raster twin is still better than nothing.
  if (light) {
    return svgDataUri(await readEntry(zip, light));
  }
  if (source.darkSvg) {
    return svgDataUri(await readEntry(zip, source.darkSvg));
  }
  return undefined;
};

/** Make name to data URI, for every make the package has a badge for. */
export const readManufacturerBadges = async (
  zipPath: string,
): Promise<Record<string, string>> => {
  const zip = await openZip(zipPath);
  const badges: Record<string, string> = {};

  try {
    const sources = await indexBadges(zip);
    for (const [brand, source] of sources) {
      try {
        // Sequential: yauzl reads one entry at a time from an open archive.
        // eslint-disable-next-line no-await-in-loop
        const uri = await loadBadge(zip, source);
        if (uri) {
          badges[brand] = uri;
        }
      } catch (error) {
        // One unreadable badge must not cost the rest.
        log.warn(`manufacturer-badges: skipped ${brand}`, error);
      }
    }
  } finally {
    zip.close();
  }

  return badges;
};

let cached: Record<string, string> | undefined;

/**
 * Looked up once and kept. A package with no badges in it is not kept, so a
 * player who installs or moves the game is picked up on the next ask.
 */
export const getManufacturerBadges = async (): Promise<
  Record<string, string>
> => {
  if (cached) {
    return cached;
  }

  const executable = await getConfiguredLmuExecutablePath();
  if (!executable) {
    return {};
  }

  const zipPath = path.join(path.dirname(executable), UI_PACKAGE);
  if (!existsSync(zipPath)) {
    return {};
  }

  try {
    const badges = await readManufacturerBadges(zipPath);
    if (Object.keys(badges).length > 0) {
      cached = badges;
    }
    return badges;
  } catch (error) {
    log.warn('manufacturer-badges: could not read the UI package', error);
    return {};
  }
};

export const resetManufacturerBadgeCache = () => {
  cached = undefined;
};

export const getManufacturerBadgesHandler = async (
  event: Electron.IpcMainEvent,
) => {
  event.reply(CONSTANTS.API.GET_MANUFACTURER_BADGES, {
    status: 'success',
    data: await getManufacturerBadges(),
  });
};
