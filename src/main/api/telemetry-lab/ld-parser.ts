/**
 * A reader for the MoTeC `.ld` files Le Mans Ultimate writes to its `LOG`
 * folder, one per stint, with no setting to turn on.
 *
 * Layout, as found by reading real files (and matching the long-published
 * `ldparser` description of the format):
 *
 * - a header at offset 0 with the pointer to the first channel's metadata
 *   (offset 8), the channel count, and the venue / date / time text;
 * - a linked list of 124-byte channel records, each pointing at its next
 *   record and at its block of samples;
 * - samples are integers (or floats) at a fixed rate, converted to real
 *   units with `raw * mul / scale * 10^-dec + shift`.
 *
 * Nothing here touches the disk or the app: it takes a buffer and returns
 * numbers, so it can be tested with a few bytes.
 */

export interface LdChannel {
  name: string;
  unit: string;
  /** Samples per second. */
  freq: number;
  values: Float64Array;
}

export interface LdFile {
  venue: string;
  /** As written by the logger, `DD/MM/YYYY`. */
  date: string;
  /** As written by the logger, `HH:MM:SS`. */
  time: string;
  channels: Map<string, LdChannel>;
}

const HEADER_MIN_BYTES = 1600;
const CHANNEL_RECORD_BYTES = 124;
/** A guard against a corrupt pointer that loops back on itself. */
const MAX_CHANNELS = 2000;

const FLOAT_KIND = 7;

const readText = (buffer: Buffer, offset: number, length: number): string => {
  const text = buffer.toString('latin1', offset, offset + length);
  const end = text.indexOf('\0');
  return (end === -1 ? text : text.slice(0, end)).trim();
};

const readSample = (
  buffer: Buffer,
  offset: number,
  size: number,
  isFloat: boolean,
): number => {
  if (isFloat) {
    return size === 8
      ? buffer.readDoubleLE(offset)
      : buffer.readFloatLE(offset);
  }
  if (size === 1) {
    return buffer.readInt8(offset);
  }
  if (size === 2) {
    return buffer.readInt16LE(offset);
  }
  return buffer.readInt32LE(offset);
};

const isSupportedSize = (size: number, isFloat: boolean): boolean =>
  isFloat ? size === 4 || size === 8 : size === 1 || size === 2 || size === 4;

/**
 * Parse an `.ld` file. Returns `null` when the buffer is not one, or is too
 * short to hold even a header.
 *
 * A file the game is still writing ends part-way through a channel's samples;
 * those channels are read as far as they go rather than rejected.
 */
export const parseLd = (buffer: Buffer): LdFile | null => {
  if (buffer.length < HEADER_MIN_BYTES) {
    return null;
  }
  // Every file seen starts with the little-endian word 0x40.
  if (buffer.readUInt32LE(0) !== 0x40) {
    return null;
  }

  const channels = new Map<string, LdChannel>();
  let pointer = buffer.readUInt32LE(8);
  let guard = 0;

  while (
    pointer > 0 &&
    pointer + CHANNEL_RECORD_BYTES <= buffer.length &&
    guard < MAX_CHANNELS
  ) {
    guard += 1;
    const next = buffer.readUInt32LE(pointer + 4);
    const dataPointer = buffer.readUInt32LE(pointer + 8);
    const declaredCount = buffer.readUInt32LE(pointer + 12);
    const kind = buffer.readUInt16LE(pointer + 18);
    const size = buffer.readUInt16LE(pointer + 20);
    const freq = buffer.readUInt16LE(pointer + 22);
    const shift = buffer.readInt16LE(pointer + 24);
    const mul = buffer.readInt16LE(pointer + 26);
    const scale = buffer.readInt16LE(pointer + 28);
    const dec = buffer.readInt16LE(pointer + 30);
    const name = readText(buffer, pointer + 32, 32);
    const unit = readText(buffer, pointer + 72, 12);
    const isFloat = kind === FLOAT_KIND;

    if (
      name &&
      freq > 0 &&
      scale !== 0 &&
      isSupportedSize(size, isFloat) &&
      dataPointer > 0 &&
      dataPointer < buffer.length &&
      !channels.has(name)
    ) {
      const available = Math.floor((buffer.length - dataPointer) / size);
      const count = Math.min(declaredCount, available);
      const values = new Float64Array(count);
      const factor = (mul / scale) * 10 ** -dec;
      for (let i = 0; i < count; i += 1) {
        const raw = readSample(buffer, dataPointer + i * size, size, isFloat);
        // Floats are already real values; integers carry the conversion.
        values[i] = isFloat ? raw : raw * factor + shift;
      }
      channels.set(name, { name, unit, freq, values });
    }

    pointer = next;
  }

  return {
    venue: readText(buffer, 350, 64),
    date: readText(buffer, 94, 16),
    time: readText(buffer, 126, 16),
    channels,
  };
};
