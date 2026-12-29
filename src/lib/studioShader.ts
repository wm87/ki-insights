/**
 * The light of the studio and the look of the film, as pieces of GLSL for every solid thing in the
 * app. Whoever uses them gets the same lamps in every reflection and the same dark and bright tones.
 */

/** Turns light, which knows no upper limit, into what a screen can show. */
export const DEVELOP = `
vec3 develop(vec3 light) {
  light *= 0.92;
  vec3 film = light * (2.51 * light + 0.03) / (light * (2.43 * light + 0.59) + 0.14);
  return pow(clamp(film, 0.0, 1.0), vec3(1.0 / 2.2));
}
`;

/**
 * The last step of a surface. In front of the film of `film.ts` it has to be light, because the film
 * develops the whole picture at once. Then the caller sets `raw` to 1. Without a film it is 0, which
 * is also what the uniform is if nobody sets it.
 */
export const EXPOSE = `${DEVELOP}
uniform float raw;
vec3 expose(vec3 light) {
  return raw > 0.5 ? light : develop(light);
}
`;

/**
 * Large lamps that are only described and not drawn. Expects `uniform float day` before it: 0 at
 * night, 1 in a bright studio.
 */
export const STUDIO = `
/** A lamp with four soft edges. */
float panel(vec2 point, vec2 extent, float blur) {
  vec2 edge = smoothstep(vec2(blur), vec2(-blur), abs(point) - extent);
  return edge.x * edge.y;
}

/** What comes from a direction of the studio. Rough surfaces see it blurred. */
vec3 studio(vec3 to, float rough) {
  float blur = 0.03 + rough * 1.1;
  float height = smoothstep(-0.55, 0.9, to.y);
  vec3 night = mix(vec3(0.010, 0.020, 0.038), vec3(0.045, 0.085, 0.13), height);
  vec3 bright = mix(vec3(0.46, 0.49, 0.53), vec3(0.95, 0.98, 1.0), height);
  vec3 light = mix(night, bright, day);
  if (to.y > 0.02) {
    vec2 above = to.xz / to.y;
    light += panel(above - vec2(-0.35, 0.75), vec2(0.85, 0.5), blur) * mix(4.6, 2.2, day);
  }
  if (to.x < -0.02) {
    vec2 left = to.zy / -to.x;
    light += panel(left - vec2(0.55, 0.25), vec2(0.2, 1.25), blur) * mix(vec3(0.7, 2.7, 3.6), vec3(0.9), day);
  }
  if (to.x > 0.02) {
    vec2 right = to.zy / to.x;
    light += panel(right - vec2(0.35, 0.15), vec2(0.14, 1.1), blur) * mix(vec3(3.1, 1.6, 0.7), vec3(0.9), day);
  }
  return light;
}
`;
