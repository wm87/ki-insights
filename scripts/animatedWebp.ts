/** A picture of an animation: a complete WebP file and how long it stays on screen. */
export interface AnimationFrame {
  readonly webp: Buffer;
  readonly milliseconds: number;
}

interface Chunk {
  readonly name: string;
  readonly data: Buffer;
}

const HEADER_LENGTH = 12;
/** The parts of a still WebP file that hold the picture itself. */
const PICTURE_CHUNKS = ["ALPH", "VP8 ", "VP8L"];
const HAS_ANIMATION = 0b10;
/** Every frame covers the whole picture, so nothing has to be mixed with the one before. */
const NO_BLENDING = 0b10;

/** Three bytes, as WebP stores sizes and durations. */
function toUint24(value: number): Buffer {
  const bytes = Buffer.alloc(3);
  bytes.writeUIntLE(value, 0, 3);
  return bytes;
}

function readChunks(webp: Buffer): readonly Chunk[] {
  const chunks: Chunk[] = [];
  for (let at = HEADER_LENGTH; at + 8 <= webp.length;) {
    const size = webp.readUInt32LE(at + 4);
    chunks.push({
      name: webp.toString("latin1", at, at + 4),
      data: webp.subarray(at + 8, at + 8 + size),
    });
    // Chunks begin at even places.
    at += 8 + size + (size % 2);
  }
  return chunks;
}

function writeChunk({ name, data }: Chunk): Buffer {
  const head = Buffer.alloc(8);
  head.write(name, 0, "latin1");
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data, Buffer.alloc(data.length % 2)]);
}

/** Joins still pictures of the same size to one that repeats forever, without encoding them again. */
export function createAnimatedWebp(
  width: number,
  height: number,
  frames: readonly AnimationFrame[],
): Buffer {
  const size = Buffer.concat([toUint24(width - 1), toUint24(height - 1)]);
  const body = [
    { name: "VP8X", data: Buffer.concat([Buffer.from([HAS_ANIMATION, 0, 0, 0]), size]) },
    // Black behind the picture, and zero for endless repetition.
    { name: "ANIM", data: Buffer.from([0, 0, 0, 255, 0, 0]) },
    ...frames.map(({ webp, milliseconds }) => ({
      name: "ANMF",
      data: Buffer.concat([
        toUint24(0),
        toUint24(0),
        size,
        toUint24(milliseconds),
        Buffer.from([NO_BLENDING]),
        ...readChunks(webp)
          .filter(({ name }) => PICTURE_CHUNKS.includes(name))
          .map(writeChunk),
      ]),
    })),
  ].map(writeChunk);
  const content = Buffer.concat([Buffer.from("WEBP", "latin1"), ...body]);
  return writeChunk({ name: "RIFF", data: content });
}
