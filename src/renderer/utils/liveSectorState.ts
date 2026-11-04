import { LiveHazard } from '@types';

/**
 * Which sectors are under yellow, and on whose word.
 *
 * Two independent sources, kept apart so the screen can say which one it is
 * relying on:
 *
 * - **The game**, through its per-sector flag state. LMU documents it as "local
 *   yellows" but it has only ever been seen at rest, so nothing is known about
 *   what it says during a yellow beyond "not at rest". The order of the three is
 *   the game's own and is taken as sector 1, 2, 3 — the SDK admits it is "not
 *   sure if sector 0 is first or last", so this is an assumption to confirm the
 *   first time a real yellow is seen, and the hazards below are the cross-check.
 * - **The app's own hazard detection**: a car off the track or stopped on it.
 *   That is evidence of a hazard, not a flag, and is labelled so.
 */

/** The values the game has been seen to report when nothing is wrong. */
const AT_REST = new Set(['', 'UNKNOWN', 'NONE', 'GREEN', 'CLEAR']);

export type SectorYellowSource = 'game' | 'detected';

export interface SectorYellow {
  sector: 1 | 2 | 3;
  /** The game's flag takes precedence over the app's own inference. */
  source: SectorYellowSource;
  /** Cars behind it, when any were detected there. */
  hazards: LiveHazard[];
}

/** Index 0 is sector 1. Undefined means the sector is clear. */
export type SectorYellows = [
  SectorYellow | undefined,
  SectorYellow | undefined,
  SectorYellow | undefined,
];

export const NO_SECTOR_YELLOWS: SectorYellows = [
  undefined,
  undefined,
  undefined,
];

export const deriveSectorYellows = (
  sectorFlagNames: string[] | undefined,
  activeHazards: LiveHazard[],
): SectorYellows => {
  const sectors = [1, 2, 3] as const;

  return sectors.map((sector): SectorYellow | undefined => {
    const name = sectorFlagNames?.[sector - 1];
    const gameFlag = name !== undefined && !AT_REST.has(name.toUpperCase());
    const hazards = activeHazards.filter((hazard) => hazard.sector === sector);

    if (gameFlag) {
      return { sector, source: 'game', hazards };
    }
    return hazards.length ? { sector, source: 'detected', hazards } : undefined;
  }) as SectorYellows;
};

export const anySectorYellow = (yellows: SectorYellows): boolean =>
  yellows.some((entry) => entry !== undefined);
