/**
 * @jest-environment node
 */
import { buildLd } from './ldFixture';
import { parseLd } from './ld-parser';

describe('parseLd', () => {
  it('should read the venue, date and time from the header', () => {
    const ld = parseLd(
      buildLd([{ name: 'Gear', freq: 10, raw: [1, 2, 3] }], 'Spa'),
    );

    expect(ld).toMatchObject({
      venue: 'Spa',
      date: '30/11/2026',
      time: '21:37:31',
    });
  });

  it('should read every channel by name with its rate and unit', () => {
    const ld = parseLd(
      buildLd([
        { name: 'Ground Speed', unit: 'km/h', freq: 10, raw: [1, 2] },
        { name: 'Engine RPM', unit: 'rpm', freq: 25, raw: [3] },
      ]),
    )!;

    expect([...ld.channels.keys()]).toEqual(['Ground Speed', 'Engine RPM']);
    expect(ld.channels.get('Ground Speed')).toMatchObject({
      unit: 'km/h',
      freq: 10,
    });
    expect(ld.channels.get('Engine RPM')?.freq).toBe(25);
  });

  it('should convert a stored integer with raw × mul / scale × 10^-dec + shift', () => {
    // Throttle as the game stores it: 0..100 % in a 0.002 step, no shift.
    // 25000 raw × 2 / 1 × 10^-3 + 50 = 100.
    const ld = parseLd(
      buildLd([
        {
          name: 'Throttle Pos',
          freq: 10,
          raw: [-25000, 0, 25000],
          mul: 2,
          scale: 1,
          dec: 3,
          shift: 50,
        },
      ]),
    )!;

    expect([...ld.channels.get('Throttle Pos')!.values]).toEqual([0, 50, 100]);
  });

  it('should read signed bytes, so reverse gear is -1', () => {
    const ld = parseLd(
      buildLd([{ name: 'Gear', freq: 10, raw: [-1, 0, 6], size: 1 }]),
    )!;

    expect([...ld.channels.get('Gear')!.values]).toEqual([-1, 0, 6]);
  });

  it('should read 32-bit integers', () => {
    const ld = parseLd(
      buildLd([
        { name: 'Big', freq: 5, raw: [-100069015, 2000000000], size: 4 },
      ]),
    )!;

    expect([...ld.channels.get('Big')!.values]).toEqual([
      -100069015, 2000000000,
    ]);
  });

  it('should leave stored floats as they are', () => {
    const ld = parseLd(
      buildLd([
        {
          name: 'F',
          freq: 5,
          raw: [1.5, -2.25],
          float: true,
          mul: 9,
          shift: 7,
        },
      ]),
    )!;

    expect([...ld.channels.get('F')!.values]).toEqual([1.5, -2.25]);
  });

  it('should apply the position offset the logger stores for GPS', () => {
    // 1e-7 degrees per count, offset by 10: raw -100069015 is about -0.0069.
    const ld = parseLd(
      buildLd([
        {
          name: 'GPS Latitude',
          freq: 5,
          raw: [-100069015],
          size: 4,
          dec: 7,
          shift: 10,
        },
      ]),
    )!;

    expect(ld.channels.get('GPS Latitude')!.values[0]).toBeCloseTo(
      -0.0069015,
      7,
    );
  });

  it('should read what is there of a file still being written', () => {
    const whole = buildLd([
      { name: 'Gear', freq: 10, raw: [1, 2, 3, 4, 5, 6] },
    ]);
    // Cut two samples (4 bytes) off the end of the channel's data.
    const ld = parseLd(whole.subarray(0, whole.length - 4))!;

    expect(ld.channels.get('Gear')!.values.length).toBe(4);
  });

  it('should not be fooled by something that is not an .ld file', () => {
    expect(parseLd(Buffer.alloc(10))).toBeNull();
    expect(parseLd(Buffer.alloc(4000))).toBeNull();
  });

  it('should survive a channel list that points back at itself', () => {
    const buffer = buildLd([{ name: 'Gear', freq: 10, raw: [1, 2] }]);
    // next pointer of the only record -> itself
    buffer.writeUInt32LE(2048, 2048 + 4);

    const ld = parseLd(buffer)!;

    expect(ld.channels.size).toBe(1);
  });

  it('should skip a channel with a zero scale rather than divide by it', () => {
    const ld = parseLd(
      buildLd([
        { name: 'Bad', freq: 10, raw: [1], scale: 0 },
        { name: 'Good', freq: 10, raw: [1] },
      ]),
    )!;

    expect([...ld.channels.keys()]).toEqual(['Good']);
  });
});
