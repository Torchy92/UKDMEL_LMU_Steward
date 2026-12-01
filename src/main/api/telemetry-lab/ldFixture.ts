/**
 * Builds small `.ld` files for tests, byte for byte in the layout the parser
 * reads: a header, then a linked list of 124-byte channel records, then the
 * samples. No real telemetry (and no driver's name) is needed to test a parser.
 */

export interface FixtureChannel {
  name: string;
  unit?: string;
  freq: number;
  /** Raw stored integers (or floats when `float` is set). */
  raw: number[];
  size?: 1 | 2 | 4 | 8;
  float?: boolean;
  shift?: number;
  mul?: number;
  scale?: number;
  dec?: number;
}

const HEADER_BYTES = 2048;
const RECORD_BYTES = 124;

export const buildLd = (
  channels: FixtureChannel[],
  venue = 'Test Circuit',
): Buffer => {
  const sizeOf = (channel: FixtureChannel) =>
    channel.size ?? (channel.float ? 4 : 2);
  const recordsEnd = HEADER_BYTES + channels.length * RECORD_BYTES;
  const total =
    recordsEnd +
    channels.reduce(
      (sum, channel) => sum + channel.raw.length * sizeOf(channel),
      0,
    );
  const buffer = Buffer.alloc(total);

  buffer.writeUInt32LE(0x40, 0);
  buffer.writeUInt32LE(channels.length > 0 ? HEADER_BYTES : 0, 8);
  buffer.writeUInt32LE(recordsEnd, 12);
  buffer.writeUInt32LE(channels.length, 86);
  buffer.write('30/11/2026', 94, 'latin1');
  buffer.write('21:37:31', 126, 'latin1');
  buffer.write(venue, 350, 'latin1');

  let dataPointer = recordsEnd;
  channels.forEach((channel, index) => {
    const record = HEADER_BYTES + index * RECORD_BYTES;
    const size = sizeOf(channel);
    const next = index === channels.length - 1 ? 0 : record + RECORD_BYTES;
    buffer.writeUInt32LE(index === 0 ? 0 : record - RECORD_BYTES, record);
    buffer.writeUInt32LE(next, record + 4);
    buffer.writeUInt32LE(dataPointer, record + 8);
    buffer.writeUInt32LE(channel.raw.length, record + 12);
    buffer.writeUInt16LE(channel.float ? 7 : 3, record + 18);
    buffer.writeUInt16LE(size, record + 20);
    buffer.writeUInt16LE(channel.freq, record + 22);
    buffer.writeInt16LE(channel.shift ?? 0, record + 24);
    buffer.writeInt16LE(channel.mul ?? 1, record + 26);
    buffer.writeInt16LE(channel.scale ?? 1, record + 28);
    buffer.writeInt16LE(channel.dec ?? 0, record + 30);
    buffer.write(channel.name, record + 32, 'latin1');
    buffer.write(channel.unit ?? '', record + 72, 'latin1');

    channel.raw.forEach((value, i) => {
      const at = dataPointer + i * size;
      if (channel.float) {
        if (size === 8) {
          buffer.writeDoubleLE(value, at);
        } else {
          buffer.writeFloatLE(value, at);
        }
      } else if (size === 1) {
        buffer.writeInt8(value, at);
      } else if (size === 2) {
        buffer.writeInt16LE(value, at);
      } else {
        buffer.writeInt32LE(value, at);
      }
    });
    dataPointer += channel.raw.length * size;
  });

  return buffer;
};

const repeat = (value: number, times: number): number[] =>
  new Array<number>(times).fill(value);

/**
 * A three-lap stint round a 1000 m circuit: lap 1 takes 20 s, lap 2 takes 19 s,
 * and the file ends five seconds into lap 3, as a file the game is still
 * writing does. Speed is 100 km/h on lap 1 and 120 on lap 2; position runs
 * along a straight line so distance and x agree.
 */
export const buildStint = (): Buffer => {
  const lapNumber = [...repeat(1, 1000), ...repeat(2, 950), ...repeat(3, 250)];
  const distance: number[] = [];
  for (let i = 0; i < 100; i += 1) {
    distance.push(i * 10);
  }
  for (let i = 0; i < 95; i += 1) {
    distance.push(Math.round(i * (1000 / 95)));
  }
  for (let i = 0; i < 25; i += 1) {
    distance.push(i * 10);
  }
  const speed = [...repeat(100, 200), ...repeat(120, 190), ...repeat(90, 50)];
  const inPits = repeat(0, distance.length);

  return buildLd([
    { name: 'Lap Number', freq: 50, raw: lapNumber },
    { name: 'Lap Distance', unit: 'm', freq: 5, raw: distance },
    { name: 'Ground Speed', unit: 'km/h', freq: 10, raw: speed },
    {
      name: 'Throttle Pos',
      unit: '%',
      freq: 10,
      raw: repeat(80, speed.length),
    },
    { name: 'Brake Pos', unit: '%', freq: 10, raw: repeat(0, speed.length) },
    { name: 'In Pits', freq: 5, raw: inPits },
    { name: 'GPS Longitude', freq: 5, raw: distance },
    { name: 'GPS Latitude', freq: 5, raw: repeat(0, distance.length) },
    { name: 'Tyre Temp FL Outer', unit: 'C', freq: 4, raw: repeat(80, 120) },
    { name: 'Tyre Temp FL Centre', unit: 'C', freq: 4, raw: repeat(90, 120) },
    { name: 'Tyre Temp FL Inner', unit: 'C', freq: 4, raw: repeat(100, 120) },
  ]);
};
