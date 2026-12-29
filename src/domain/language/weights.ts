/**
 * The form in which the numbers of a net travel. One signed byte per number makes a file four times
 * smaller, and because every row of a matrix has a scale of its own, no measured share moves by more
 * than a few thousandths. A row begins with its scale, four bytes with the lowest one first.
 */
import { listMatrices, type NetPlan } from "./nets.ts";

const SCALE_BYTES = 4;
const LARGEST = 127;

const countBytes = (plan: NetPlan): number =>
  listMatrices(plan).reduce((sum, { rows, columns }) => sum + rows * (columns + SCALE_BYTES), 0);

export function packNumbers(plan: NetPlan, numbers: Float32Array): ArrayBuffer {
  const packed = new ArrayBuffer(countBytes(plan));
  const view = new DataView(packed);
  let from = 0;
  let to = 0;
  for (const { rows, columns } of listMatrices(plan)) {
    for (let row = 0; row < rows; row += 1) {
      const values = numbers.subarray(from, from + columns);
      const largest = values.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
      // Rows of zeros need any scale but 0.
      const scale = Math.fround(largest / LARGEST) || 1;
      view.setFloat32(to, scale, true);
      to += SCALE_BYTES;
      for (const value of values) {
        view.setInt8(to, Math.max(-LARGEST, Math.min(LARGEST, Math.round(value / scale))));
        to += 1;
      }
      from += columns;
    }
  }
  return packed;
}

/** Throws if the file does not belong to this net. */
export function unpackNumbers(plan: NetPlan, packed: ArrayBuffer): Float32Array {
  if (packed.byteLength !== countBytes(plan)) {
    throw new RangeError(`Expected ${countBytes(plan)} bytes, got ${packed.byteLength}`);
  }
  const view = new DataView(packed);
  const matrices = listMatrices(plan);
  const numbers = new Float32Array(
    matrices.reduce((sum, { rows, columns }) => sum + rows * columns, 0),
  );
  let from = 0;
  let to = 0;
  for (const { rows, columns } of matrices) {
    for (let row = 0; row < rows; row += 1) {
      const scale = view.getFloat32(from, true);
      from += SCALE_BYTES;
      for (let column = 0; column < columns; column += 1) {
        numbers[to] = view.getInt8(from) * scale;
        from += 1;
        to += 1;
      }
    }
  }
  return numbers;
}
