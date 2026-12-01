/**
 * @jest-environment node
 */
import { mkdtempSync, readdirSync, rmSync } from 'fs';
import os from 'os';
import path from 'path';
import {
  captureTrackHeights,
  extractHeightPoints,
  loadTrackHeights,
  saveTrackHeights,
  trackSlug,
} from './track-heights';

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'lmu-heights-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

const line = (count = 80) =>
  Array.from({ length: count }, (_, i) => ({
    type: 0,
    x: i * 1.234567,
    y: 10 + i * 0.05,
    z: -i,
  }));

describe('trackSlug', () => {
  it.each([
    ['Circuit de Spa-Francorchamps', 'circuit-de-spa-francorchamps'],
    ['WeatherTech Raceway Laguna Seca', 'weathertech-raceway-laguna-seca'],
    ['  Autódromo José Carlos Pace ', 'autodromo-jose-carlos-pace'],
  ])('should turn %p into a safe file name', (name, slug) => {
    expect(trackSlug(name)).toBe(slug);
  });

  it('should never let a track name leave the folder', () => {
    expect(trackSlug('../../etc/passwd')).toBe('etc-passwd');
  });

  it('should give nothing for a name with nothing in it', () => {
    expect(trackSlug('///')).toBe('');
  });
});

describe('extractHeightPoints', () => {
  it('should keep only the racing line', () => {
    const points = extractHeightPoints([
      ...line(3),
      { type: 1, x: 1, y: 1, z: 1 },
    ]);

    expect(points).toHaveLength(3);
  });

  it('should round to a tenth of a metre', () => {
    expect(
      extractHeightPoints([{ type: 0, x: 1.2345, y: 2.3456, z: 3.4567 }]),
    ).toEqual([{ x: 1.2, y: 2.3, z: 3.5 }]);
  });

  it.each([null, 'text', 7, {}, [null], [{ type: 0, x: 'a', y: 1, z: 1 }]])(
    'should give nothing for %p',
    (reply) => {
      expect(extractHeightPoints(reply)).toEqual([]);
    },
  );

  it('should drop a point that is not a finite number', () => {
    expect(
      extractHeightPoints([{ type: 0, x: NaN, y: 1, z: 1 }, ...line(1)]),
    ).toHaveLength(1);
  });
});

describe('saveTrackHeights and loadTrackHeights', () => {
  it('should store a track and read it back', async () => {
    const points = extractHeightPoints(line());

    expect(await saveTrackHeights(directory, 'Monza', points)).toBe(true);

    expect(await loadTrackHeights(directory, 'Monza')).toEqual(points);
  });

  it('should find the track whatever its capitalisation', async () => {
    await saveTrackHeights(directory, 'Monza', extractHeightPoints(line()));

    expect(await loadTrackHeights(directory, 'MONZA')).not.toBeNull();
  });

  it('should not store a line too short to be a circuit', async () => {
    expect(
      await saveTrackHeights(directory, 'Monza', extractHeightPoints(line(10))),
    ).toBe(false);
    expect(readdirSync(directory)).toEqual([]);
  });

  it('should not store a track with no usable name', async () => {
    expect(
      await saveTrackHeights(directory, '///', extractHeightPoints(line())),
    ).toBe(false);
  });

  it('should answer nothing for a track it has not seen', async () => {
    expect(await loadTrackHeights(directory, 'Imola')).toBeNull();
  });
});

describe('captureTrackHeights', () => {
  const reply = (body: unknown, ok = true) =>
    ({ ok, json: async () => body }) as Response;

  it('should name the track and store the map the game is showing', async () => {
    const fetchMock = jest.fn(async (url: string) =>
      url.endsWith('sessionInfo')
        ? reply({ trackName: 'Monza' })
        : reply(line()),
    );

    const name = await captureTrackHeights(
      directory,
      'http://game',
      fetchMock as unknown as typeof fetch,
    );

    expect(name).toBe('Monza');
    expect(await loadTrackHeights(directory, 'Monza')).toHaveLength(80);
  });

  it('should give nothing when the game is not running', async () => {
    const fetchMock = jest.fn(async () => {
      throw new Error('ECONNREFUSED');
    });

    expect(
      await captureTrackHeights(
        directory,
        'http://game',
        fetchMock as unknown as typeof fetch,
      ),
    ).toBeNull();
  });

  it('should give nothing when the game has no circuit loaded', async () => {
    const fetchMock = jest.fn(async () => reply({ trackName: '' }));

    expect(
      await captureTrackHeights(
        directory,
        'http://game',
        fetchMock as unknown as typeof fetch,
      ),
    ).toBeNull();
  });

  it('should give nothing when the game answers with an error', async () => {
    const fetchMock = jest.fn(async () => reply({}, false));

    expect(
      await captureTrackHeights(
        directory,
        'http://game',
        fetchMock as unknown as typeof fetch,
      ),
    ).toBeNull();
  });
});
