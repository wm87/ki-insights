/**
 * How far the light of the largest training has come, as GLSL for everything that it can reach: the
 * roofs of the city, the ground of the Earth and the shell in space. One rule for all of them, so
 * that the front does not jump where one layer hands it over to the next.
 *
 * `share` is the distance from O divided by `view.reach`, both in the unit of the layer. `pixel` is
 * how much `share` changes from one pixel to the next, usually `fwidth(share)`. A program for the
 * corners of a shape, which has no `fwidth`, passes the size of the thing that it lights.
 */
export const REACH = `
/** The cool colour of the machine as light. */
const vec3 FRONT_COLOR = vec3(0.117, 0.631, 0.871);

/** 1 where the light has arrived, 0 beyond. The middle of the edge lies exactly at the reach. */
float reachLight(float share, float pixel) {
  float edge = max(pixel, 0.002);
  return 1.0 - smoothstep(1.0 - edge, 1.0 + edge, share);
}

/**
 * The bright band right behind the front, three hundredths of the reach wide. Once it is thinner
 * than a pixel, it becomes weaker instead of thinner. Otherwise it would flicker.
 */
float reachFront(float share, float pixel) {
  float width = max(0.03, pixel);
  float near = clamp(1.0 - (1.0 - share) / width, 0.0, 1.0);
  return near * near * reachLight(share, pixel) * 0.03 / width;
}
`;
