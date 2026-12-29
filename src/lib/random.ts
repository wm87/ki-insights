/** Always the same row of random numbers from 0 to 1 for the same seed. */
export function createRandom(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * A number of the bell curve with mean 0 and spread 1, after Box and Muller. It takes two numbers of
 * the row, first the one for the distance and then the one for the angle. The scripts that trained the
 * shipped machines use the same order, so the same seed leads to the same start.
 */
export function drawNormal(random: () => number): number {
  // From 1 downwards, because a row may contain 0 and the logarithm of 0 is no number.
  const distance = Math.sqrt(-2 * Math.log(1 - random()));
  return distance * Math.cos(2 * Math.PI * random());
}
