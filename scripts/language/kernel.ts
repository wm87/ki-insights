/**
 * The one calculation that training consists of: a product of two matrices is added to a third one.
 * Written as WebAssembly that handles four numbers at once, because plain JavaScript would take
 * several times as long. It runs in Node only, the published page forbids WebAssembly.
 *
 * The module is put together byte by byte here, so that the project needs no compiler for it.
 */

/** Signs, element types and instructions that the module uses, see the WebAssembly specification. */
const I32 = 0x7f;
const F32 = 0x7d;
const V128 = 0x7b;
const FUNCTION = 0x60;
const NO_RESULT = 0x40;
const OP = {
  block: [0x02, NO_RESULT],
  loop: [0x03, NO_RESULT],
  end: [0x0b],
  add: [0x6a],
  multiply: [0x6c],
  and: [0x71],
  isLess: [0x48],
  isAtLeast: [0x4e],
  loadNumber: [0x2a, 2, 0],
  storeNumber: [0x38, 2, 0],
  addNumbers: [0x92],
  multiplyNumbers: [0x94],
  loadFour: [0xfd, 0, 2, 0],
  storeFour: [0xfd, 11, 2, 0],
  repeatFour: [0xfd, 19],
  /** a * b + c for four numbers at once, rounded once where the processor can do so. */
  multiplyAddFour: [0xfd, 0x85, 0x02],
} as const;

/** A whole number without a sign in the packed form of WebAssembly. */
function pack(value: number): number[] {
  const bytes: number[] = [];
  let rest = value;
  do {
    const low = rest & 127;
    rest >>>= 7;
    bytes.push(rest ? low | 128 : low);
  } while (rest);
  return bytes;
}

/** The same with a sign. */
function packSigned(value: number): number[] {
  const bytes: number[] = [];
  let rest = value;
  for (;;) {
    const low = rest & 127;
    rest >>= 7;
    if ((rest === 0 && !(low & 64)) || (rest === -1 && low & 64)) return [...bytes, low];
    bytes.push(low | 128);
  }
}

const list = (items: readonly (readonly number[])[]): number[] => [
  ...pack(items.length),
  ...items.flat(),
];
const section = (id: number, body: readonly number[]): number[] => [
  id,
  ...pack(body.length),
  ...body,
];
const text = (value: string): number[] => [
  ...pack(value.length),
  ...Array.from(value, (sign) => sign.charCodeAt(0)),
];

const get = (local: number): number[] => [0x20, ...pack(local)];
const set = (local: number): number[] => [0x21, ...pack(local)];
const keep = (local: number): number[] => [0x22, ...pack(local)];
const constant = (value: number): number[] => [0x41, ...packSigned(value)];
/** Leaves the block or repeats the loop so many levels further out. */
const jump = (levels: number): number[] => [0x0c, levels];
const jumpIf = (levels: number): number[] => [0x0d, levels];

/** Parameters, in bytes where they are addresses or distances. */
const SUM = 0;
const LEFT = 1;
const LEFT_ROW = 2;
const LEFT_COLUMN = 3;
const RIGHT = 4;
const ROWS = 5;
const SHARED = 6;
const COLUMNS = 7;
/** Local variables. */
const ROW = 8;
const TERM = 9;
const AT = 10;
const LEFT_AT = 11;
const RIGHT_ROWS = 12;
const SUM_ROW = 20;
const WIDTH = 21;
const WIDTH_IN_FOURS = 22;
const REPEATED = 23;
const FACTORS = 31;
const TOTAL = 39;

/** So many rows of the right matrix are added in one go. */
const BUNDLE = 8;

function addRows(count: number): number[] {
  const rows = Array.from({ length: count }, (_, index) => index);
  const { block, loop, end, add, multiply, isLess, isAtLeast } = OP;
  return [
    ...rows.flatMap((row) => [
      ...get(LEFT_AT),
      ...(row ? [...get(LEFT_COLUMN), ...constant(row), ...multiply, ...add] : []),
      ...OP.loadNumber,
      ...keep(FACTORS + row),
      ...OP.repeatFour,
      ...set(REPEATED + row),
    ]),
    ...rows.flatMap((row) => [
      ...get(RIGHT),
      ...get(TERM),
      ...constant(row),
      ...add,
      ...get(WIDTH),
      ...multiply,
      ...add,
      ...set(RIGHT_ROWS + row),
    ]),
    ...constant(0),
    ...set(AT),
    // Four columns at once.
    ...block,
    ...get(AT),
    ...get(WIDTH_IN_FOURS),
    ...isAtLeast,
    ...jumpIf(0),
    ...loop,
    ...get(SUM_ROW),
    ...get(AT),
    ...add,
    ...get(SUM_ROW),
    ...get(AT),
    ...add,
    ...OP.loadFour,
    ...set(TOTAL),
    ...rows.flatMap((row) => [
      ...get(RIGHT_ROWS + row),
      ...get(AT),
      ...add,
      ...OP.loadFour,
      ...get(REPEATED + row),
      ...get(TOTAL),
      ...OP.multiplyAddFour,
      ...set(TOTAL),
    ]),
    ...get(TOTAL),
    ...OP.storeFour,
    ...get(AT),
    ...constant(16),
    ...add,
    ...keep(AT),
    ...get(WIDTH_IN_FOURS),
    ...isLess,
    ...jumpIf(0),
    ...end,
    ...end,
    // The columns that are left, one by one.
    ...block,
    ...get(AT),
    ...get(WIDTH),
    ...isAtLeast,
    ...jumpIf(0),
    ...loop,
    ...get(SUM_ROW),
    ...get(AT),
    ...add,
    ...get(SUM_ROW),
    ...get(AT),
    ...add,
    ...OP.loadNumber,
    ...rows.flatMap((row) => [
      ...get(RIGHT_ROWS + row),
      ...get(AT),
      ...add,
      ...OP.loadNumber,
      ...get(FACTORS + row),
      ...OP.multiplyNumbers,
      ...OP.addNumbers,
    ]),
    ...OP.storeNumber,
    ...get(AT),
    ...constant(4),
    ...add,
    ...keep(AT),
    ...get(WIDTH),
    ...isLess,
    ...jumpIf(0),
    ...end,
    ...end,
  ];
}

/** Adds bundles of `count` rows as long as there are enough of them. */
function addBundles(count: number): number[] {
  const { block, loop, end, add, multiply, isAtLeast } = OP;
  return [
    ...block,
    ...loop,
    ...get(TERM),
    ...constant(count - 1),
    ...add,
    ...get(SHARED),
    ...isAtLeast,
    ...jumpIf(1),
    ...addRows(count),
    ...get(TERM),
    ...constant(count),
    ...add,
    ...set(TERM),
    ...get(LEFT_AT),
    ...get(LEFT_COLUMN),
    ...constant(count),
    ...multiply,
    ...add,
    ...set(LEFT_AT),
    ...jump(0),
    ...end,
    ...end,
  ];
}

function buildModule(): Uint8Array<ArrayBuffer> {
  const { block, loop, end, add, multiply, isLess, isAtLeast } = OP;
  const code = [
    ...get(COLUMNS),
    ...constant(4),
    ...multiply,
    ...set(WIDTH),
    ...get(WIDTH),
    ...constant(-16),
    ...OP.and,
    ...set(WIDTH_IN_FOURS),
    ...constant(0),
    ...set(ROW),
    ...block,
    ...get(ROW),
    ...get(ROWS),
    ...isAtLeast,
    ...jumpIf(0),
    ...loop,
    ...get(SUM),
    ...get(ROW),
    ...get(WIDTH),
    ...multiply,
    ...add,
    ...set(SUM_ROW),
    ...get(LEFT),
    ...get(ROW),
    ...get(LEFT_ROW),
    ...multiply,
    ...add,
    ...set(LEFT_AT),
    ...constant(0),
    ...set(TERM),
    ...addBundles(BUNDLE),
    ...addBundles(1),
    ...get(ROW),
    ...constant(1),
    ...add,
    ...keep(ROW),
    ...get(ROWS),
    ...isLess,
    ...jumpIf(0),
    ...end,
    ...end,
    ...end,
  ];
  const locals = list([
    [...pack(15), I32],
    [...pack(8), V128],
    [...pack(8), F32],
    [...pack(1), V128],
  ]);
  const body = [...locals, ...code];
  const parameters = Array.from({ length: 8 }, () => I32);
  return new Uint8Array([
    ...[0, 0x61, 0x73, 0x6d],
    ...[1, 0, 0, 0],
    ...section(1, list([[FUNCTION, ...pack(parameters.length), ...parameters, 0]])),
    ...section(
      2,
      list([[...text("page"), ...text("memory"), 2, 1, ...pack(1), ...pack(MOST_PAGES)]]),
    ),
    ...section(3, list([[0]])),
    ...section(7, list([[...text("addProduct"), 0, 0]])),
    ...section(10, list([[...pack(body.length), ...body]])),
  ]);
}

/** A page of WebAssembly memory has 64 kB. */
export const MOST_PAGES = 16_384;

/**
 * sum[rows x columns] += left[rows x shared] * right[shared x columns]. All addresses and distances
 * count in bytes. The two distances of `left` allow it to be read as if it lay on its side.
 */
type AddProduct = (
  sum: number,
  left: number,
  leftRow: number,
  leftColumn: number,
  right: number,
  rows: number,
  shared: number,
  columns: number,
) => void;

let compiled: WebAssembly.Module | null = null;

export function createKernel(memory: WebAssembly.Memory): AddProduct {
  compiled ??= new WebAssembly.Module(buildModule());
  const instance = new WebAssembly.Instance(compiled, { page: { memory } });
  return instance.exports["addProduct"] as AddProduct;
}
