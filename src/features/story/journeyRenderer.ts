import { geoGraticule10, geoOrthographic, geoPath } from "d3-geo";
import {
  EARTH_RADIUS,
  EARTHLY_LANDMARKS,
  MOON_DISTANCE,
  MOON_RADIUS,
  PLANETS,
  STARS,
  SUN_RADIUS,
  VOYAGER_DISTANCE,
} from "../../domain/landmarks";
import { MODELS } from "../../domain/models";
import { getReachAt, getRecordAt } from "../../domain/records";
import { ASTRONOMICAL_UNIT, LIGHT_DAY, LIGHT_YEAR, metresToDecades } from "../../domain/scale";
import { WORLD_COASTS, WORLD_SHAPES } from "../../domain/worldGeometry";
import { interpolateStops, type ColorStops } from "../../lib/color";
import { formatDistance } from "../../lib/format";
import { createBody, createFace } from "./figures";
import { connectNeighbours, noise } from "./shapeGeometry";
import type { StoryFrame } from "./storyTimeline";

export interface JourneyRenderer {
  readonly resize: () => void;
  readonly draw: (frame: StoryFrame, seconds: number) => void;
  /** Index of the model whose light is at this place, or -1. */
  readonly findModel: (x: number, y: number) => number;
}

/** What people make and are is warm, what machines do is cool. The same holds for the whole app. */
const WARM = "255 180 94";
const COOL = "96 208 240";
const INK = "233 238 250";
const QUIET_INK = "178 190 216";
/** From the oldest to the newest model. */
const AGE_STOPS: ColorStops = ["#ffb45e", "#ffdcae", "#dcecff", "#7fdcf6", "#3fb9e6"];

const MAX_PIXEL_RATIO = 2;
const GLOW_SIZE = 64;
/** How much larger a light is than its core. */
const LIGHT_EXTENT = 5;
/** Shades between the oldest and the newest model. Nobody could tell more of them apart. */
const AGE_SHADES = 32;
const FULL_TURN = 2 * Math.PI;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const FONT = '"DM Sans Variable", system-ui, sans-serif';
const DUST_COUNT = 260;
/** Dust drifts by over this many powers of ten and then starts again outside. */
const DUST_SPAN = 2.3;
const HUMAN_HEIGHT = 1.7;
/** Millimetres. */
const RULER = { length: 300, height: 32 } as const;
const COIN_RADIUS = 11.625;
/** Round numbers in the unit that fits: metres and kilometres first, then the travel of light. */
const RINGS: readonly number[] = [
  ...Array.from({ length: 17 }, (_, power) => 10 ** (power - 3)),
  ...[1, 10, 100].map((days) => days * LIGHT_DAY),
  ...[1, 10, 100].map((years) => years * LIGHT_YEAR),
];
/** Buffalo in the state of New York, where the Perceptron was built. We look straight down on it. */
const BUFFALO = [-78.9, 42.9] as const;
const SUN_ANGLE = -48;
const MOON_ANGLE = -18;
const VOYAGER_ANGLE = 62;
const EARTH_UNIT = 1000;
const POINTER_REACH = 18;
/** Share of the last leg during which a light may wait before it sets off. */
const LONGEST_WAIT = 0.35;

/** Named in the texts, so their lights carry a label as well. */
const NAMED_MODELS = new Set([
  "Perceptron Mark I",
  "Zip CNN",
  "Neural LM",
  "AlexNet",
  "AlphaGo Lee",
  "AlphaFold 2",
  "GPT-3 175B (davinci)",
  "GPT-3.5 (davinci-002)",
  "GPT-4 (Mar 2023)",
]);

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** Rises smoothly from 0 at `from` to 1 at `to`, or falls when `to` is smaller. */
function ramp(value: number, from: number, to: number): number {
  const progress = clamp((value - from) / (to - from));
  return progress * progress * (3 - 2 * progress);
}
const easeInOut = (progress: number) =>
  progress < 0.5 ? 4 * progress ** 3 : 1 - (2 - 2 * progress) ** 3 / 2;
const shortenName = (name: string) => name.replace(/ \(.*\)$/, "").replace(" 175B", "");

/** Drawn once and then stamped, which is much cheaper than a gradient per light and frame. */
function createGlow(color: string): HTMLCanvasElement {
  const glow = document.createElement("canvas");
  glow.width = GLOW_SIZE;
  glow.height = GLOW_SIZE;
  const context = glow.getContext("2d");
  if (context) {
    const middle = GLOW_SIZE / 2;
    const gradient = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
    gradient.addColorStop(0, `rgb(${color} / 90%)`);
    gradient.addColorStop(0.16, `rgb(${color} / 42%)`);
    gradient.addColorStop(0.5, `rgb(${color} / 10%)`);
    gradient.addColorStop(1, `rgb(${color} / 0%)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  }
  return glow;
}

/** Glow and core in one picture. The core takes up a fifth, see `LIGHT_EXTENT`. */
function createLight(core: string, glow: string): HTMLCanvasElement {
  const light = createGlow(glow);
  const context = light.getContext("2d");
  if (context) {
    context.fillStyle = core;
    context.beginPath();
    context.arc(GLOW_SIZE / 2, GLOW_SIZE / 2, GLOW_SIZE / 2 / LIGHT_EXTENT, 0, FULL_TURN);
    context.fill();
  }
  return light;
}

/** The Earth never turns under the camera, so its outlines are projected once and then scaled. */
function createEarth() {
  const projection = geoOrthographic()
    .rotate([-BUFFALO[0], -BUFFALO[1]])
    .scale(EARTH_UNIT)
    .translate([0, 0])
    .clipAngle(90);
  const toPath = geoPath(projection).digits(1);
  const land = new Path2D();
  for (const { geometry } of WORLD_SHAPES) land.addPath(new Path2D(toPath(geometry) ?? ""));
  return {
    land,
    coasts: new Path2D(toPath(WORLD_COASTS) ?? ""),
    graticule: new Path2D(toPath(geoGraticule10()) ?? ""),
  };
}

function createFaceWithLinks(count: number) {
  const places = createFace(count);
  const links = new Path2D();
  for (const [from, to] of connectNeighbours(places, 0.06)) {
    links.moveTo(...from);
    links.lineTo(...to);
  }
  return { places, links };
}

/** Prepares something shortly after the first picture, or at once if it is needed earlier. */
function prepareLater<Result>(create: () => Result, delay: number): () => Result {
  let result: Result | undefined;
  const get = () => (result ??= create());
  setTimeout(get, delay);
  return get;
}

type Alignment = "after" | "before" | "centered";

interface Label {
  readonly text: string;
  readonly detail?: string;
  readonly x: number;
  readonly y: number;
  /** Space between the mark and its label. */
  readonly gap: number;
  readonly alignment?: Alignment;
  readonly opacity: number;
  /** Lower numbers win where two labels need the same place. */
  readonly priority: number;
}

/** Returns `null` where the browser offers no canvas. The story still works as text. */
export function createJourneyRenderer(canvas: HTMLCanvasElement): JourneyRenderer | null {
  const context = canvas.getContext("2d");
  if (!context) return null;

  const coolGlow = createGlow(COOL);
  const warmGlow = createGlow(WARM);
  const whiteGlow = createGlow(INK);
  // One after the other, while the first chapter rests and nobody can notice a missing frame.
  const getBody = prepareLater(createBody, 300);
  const getEarth = prepareLater(createEarth, 600);
  const getFace = prepareLater(() => createFaceWithLinks(MODELS.length), 900);
  const personLight = createLight("#ffe0b8", WARM);
  const ageLights = Array.from({ length: AGE_SHADES }, (_, shade) =>
    createLight(
      interpolateStops(AGE_STOPS, shade / (AGE_SHADES - 1)),
      shade < AGE_SHADES / 2 ? WARM : COOL,
    ),
  );
  const getAgeLight = (index: number) =>
    ageLights[Math.floor((index / MODELS.length) * AGE_SHADES)] ?? coolGlow;
  /** Looked up in every frame, so it is worth remembering. */
  const noises = Float32Array.from({ length: MODELS.length * 2 }, (_, index) => noise(index * 0.5));
  const getNoise = (index: number, series: 0 | 1) => noises[index * 2 + series] ?? 0;
  const dust = Array.from({ length: DUST_COUNT }, (_, index) => {
    const angle = noise(index + 0.75) * FULL_TURN;
    return {
      start: noise(index + 0.25) * DUST_SPAN,
      x: Math.cos(angle),
      y: Math.sin(angle),
      strength: 0.22 + noise(index) * 0.5,
      size: 0.6 + noise(index + 0.4),
    };
  });
  /** Where every light was in the last picture: x and y, or NaN when it was not visible. */
  const places = new Float32Array(MODELS.length * 2).fill(NaN);

  let width = 0;
  let height = 0;
  let centerX = 0;
  let centerY = 0;
  let radius = 0;
  let isNarrow = false;
  let labels: Label[] = [];

  const stamp = (glow: HTMLCanvasElement, x: number, y: number, extent: number, alpha: number) => {
    if (alpha <= 0.01) return;
    context.globalAlpha = Math.min(1, alpha);
    context.drawImage(glow, x - extent, y - extent, extent * 2, extent * 2);
    context.globalAlpha = 1;
  };
  const traceCircle = (x: number, y: number, size: number) => {
    context.beginPath();
    context.arc(x, y, Math.max(0, size), 0, FULL_TURN);
  };
  const fillCircle = (x: number, y: number, size: number, color: string, alpha: number) => {
    context.globalAlpha = clamp(alpha);
    context.fillStyle = color;
    traceCircle(x, y, size);
    context.fill();
    context.globalAlpha = 1;
  };
  const findPlace = (distance: number, degrees: number, x = centerX, y = centerY) => {
    const angle = toRadians(degrees);
    return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance] as const;
  };

  /** Landmarks come in from outside, pass the circle and shrink into the middle. */
  const getPresence = (distance: number) =>
    ramp(distance / radius, 2.6, 1.7) * ramp(distance / radius, 0.07, 0.2);

  const drawDust = (decades: number, opacity: number) => {
    if (opacity <= 0) return;
    context.fillStyle = `rgb(${INK})`;
    for (const { start, x: shareX, y: shareY, strength, size } of dust) {
      const share = (((start - decades) % DUST_SPAN) + DUST_SPAN) % DUST_SPAN;
      const distance = radius * 10 ** (share - 1.35);
      const x = centerX + shareX * distance;
      const y = centerY + shareY * distance;
      if (x < 0 || x > width || y < 0 || y > height) continue;
      const edge = ramp(share, 0, 0.5) * ramp(share, DUST_SPAN, DUST_SPAN - 0.4);
      context.globalAlpha = opacity * edge * strength;
      context.fillRect(x, y, size, size);
    }
    context.globalAlpha = 1;
  };

  /** Fine circles at round distances make the zoom visible even where nothing else is. */
  const drawRings = (decades: number, opacity: number) => {
    context.lineWidth = 1;
    for (const metres of RINGS) {
      const distance = radius * 10 ** (metresToDecades(metres) - decades);
      const presence = getPresence(distance) * opacity;
      // The first ring is the circle itself.
      if (presence <= 0.01 || (metres === 1e-3 && decades < 0.5)) continue;
      context.strokeStyle = `rgb(${INK} / ${presence * 13}%)`;
      traceCircle(centerX, centerY, distance);
      context.stroke();
      const [x, y] = findPlace(distance, 90);
      labels.push({
        text: formatDistance(metres),
        x,
        y: y + 10,
        gap: 0,
        alignment: "centered",
        opacity: presence * 0.6,
        priority: 5,
      });
    }
  };

  /** A school ruler and a coin give the first millimetre a size that everybody knows. */
  const drawDesk = (decades: number, opacity: number) => {
    const unit = radius * 10 ** -decades;
    const presence = ramp((unit * RULER.length) / radius, 0.25, 0.8) * opacity;
    if (presence <= 0.01) return;
    context.save();
    context.globalAlpha = presence;
    const right = Math.min(width, centerX + RULER.length * unit);
    const wood = context.createLinearGradient(0, centerY, 0, centerY + RULER.height * unit);
    wood.addColorStop(0, `rgb(${WARM} / 15%)`);
    wood.addColorStop(1, `rgb(${WARM} / 5%)`);
    context.fillStyle = wood;
    context.fillRect(centerX, centerY, right - centerX, RULER.height * unit);
    context.strokeStyle = `rgb(${WARM} / 70%)`;
    context.lineWidth = 1.25;
    context.beginPath();
    context.moveTo(centerX, centerY + RULER.height * unit);
    context.lineTo(centerX, centerY);
    context.lineTo(right, centerY);
    context.stroke();

    context.fillStyle = `rgb(${WARM})`;
    context.textAlign = "center";
    context.textBaseline = "top";
    context.font = `600 ${Math.min(34, Math.max(9, unit * 3))}px ${FONT}`;
    // Fine marks only appear where they stay apart.
    const step = unit >= 4 ? 1 : unit * 5 >= 4 ? 5 : 10;
    for (let mark = 0; mark <= RULER.length; mark += step) {
      const x = centerX + mark * unit;
      if (x > width) break;
      const share = mark % 10 === 0 ? 7 : mark % 5 === 0 ? 5 : 3.2;
      context.globalAlpha = presence * (mark % 10 === 0 ? 0.9 : 0.5);
      context.beginPath();
      context.moveTo(x, centerY);
      context.lineTo(x, centerY + share * unit);
      context.stroke();
      if (mark % 10 === 0 && mark > 0 && unit >= 1.6) {
        context.fillText(String(mark / 10), x, centerY + 8.5 * unit);
      }
    }

    // The first millimetre itself, as long as it is large enough to be read.
    const highlight = presence * ramp(decades, 1.1, 0.5);
    if (highlight > 0.01) {
      context.globalAlpha = highlight;
      context.strokeStyle = `rgb(${COOL})`;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(centerX, centerY - 9);
      context.lineTo(centerX, centerY + 9);
      context.moveTo(centerX, centerY);
      context.lineTo(centerX + unit, centerY);
      context.moveTo(centerX + unit, centerY - 9);
      context.lineTo(centerX + unit, centerY + 9);
      context.stroke();
      context.fillStyle = "#ffffff";
      context.textBaseline = "alphabetic";
      context.font = `800 ${Math.min(44, unit * 0.2)}px "Manrope Variable", ${FONT}`;
      context.fillText("1 mm", centerX + unit / 2, centerY - 14);
    }

    const coin = COIN_RADIUS * unit;
    const [coinX, coinY] = [centerX - 16 * unit, centerY - 12 * unit];
    if (coin < radius * 2) {
      const metal = context.createLinearGradient(
        coinX - coin,
        coinY - coin,
        coinX + coin,
        coinY + coin,
      );
      metal.addColorStop(0, "#f3d28a");
      metal.addColorStop(1, "#8a6526");
      context.globalAlpha = presence * ramp(coin / radius, 2, 1.2);
      context.fillStyle = metal;
      traceCircle(coinX, coinY, coin);
      context.fill();
      context.fillStyle = "#c3cad6";
      traceCircle(coinX, coinY, coin * 0.7);
      context.fill();
      context.fillStyle = "#4b5566";
      context.textBaseline = "middle";
      context.font = `800 ${coin * 0.95}px ${FONT}`;
      context.fillText("1", coinX, coinY + coin * 0.05);
    }
    context.restore();
  };

  const drawHuman = (decades: number, opacity: number) => {
    const size = radius * 10 ** (metresToDecades(HUMAN_HEIGHT) - decades);
    const presence = ramp(size / radius, 7, 3) * ramp(size, 5, 16) * opacity;
    if (presence <= 0.01) return;
    const dot = Math.min(2.6, Math.max(0.6, size * 0.0042));
    getBody().forEach(([shareX, shareY], index) => {
      const x = centerX + shareX * size;
      const y = centerY + shareY * size;
      if (x < -20 || x > width + 20 || y < -20 || y > height + 20) return;
      stamp(personLight, x, y, dot * LIGHT_EXTENT, presence * (0.65 + getNoise(index, 0) * 0.35));
    });
    labels.push({
      text: "Mensch",
      detail: formatDistance(HUMAN_HEIGHT),
      x: centerX + size * 0.07,
      y: centerY - size * 0.44,
      gap: 10,
      opacity: presence * ramp(size / radius, 2.2, 1.7),
      priority: 1,
    });
  };

  const drawEarthlyLandmarks = (decades: number, opacity: number) => {
    for (const { label, metres, angle } of EARTHLY_LANDMARKS) {
      const distance = radius * 10 ** (metresToDecades(metres) - decades);
      const presence = getPresence(distance) * opacity;
      if (presence <= 0.01) continue;
      const [x, y] = findPlace(distance, angle);
      context.strokeStyle = `rgb(${WARM} / ${presence * 45}%)`;
      context.lineWidth = 1.25;
      context.beginPath();
      context.arc(centerX, centerY, distance, toRadians(angle - 16), toRadians(angle + 16));
      context.stroke();
      fillCircle(x, y, 3.5, `rgb(${WARM})`, presence);
      const detail = formatDistance(metres);
      labels.push({ text: label, detail, x, y, gap: 10, opacity: presence, priority: 2 });
    }
  };

  const drawEarthSurface = (size: number) => {
    const earth = getEarth();
    const scale = size / EARTH_UNIT;
    context.save();
    context.translate(centerX, centerY);
    context.scale(scale, scale);
    context.lineWidth = 0.5 / scale;
    context.strokeStyle = `rgb(${INK} / 10%)`;
    context.stroke(earth.graticule);
    context.fillStyle = "#2c6e6b";
    context.fill(earth.land);
    context.lineWidth = 0.9 / scale;
    context.strokeStyle = "rgb(150 226 214 / 70%)";
    context.stroke(earth.coasts);
    context.restore();
  };

  const drawEarth = (decades: number, opacity: number) => {
    const size = radius * 10 ** (metresToDecades(EARTH_RADIUS) - decades);
    const presence = ramp(Math.log10(size / radius), 1.7, 0.8) * ramp(size, 0.5, 3) * opacity;
    if (presence <= 0.01) return;
    context.save();
    context.globalAlpha = presence;
    // Seen from close by, the planet fills the picture and its edge is far away.
    if (size < radius * 6) {
      const halo = context.createRadialGradient(
        centerX,
        centerY,
        size * 0.96,
        centerX,
        centerY,
        size * 1.18,
      );
      halo.addColorStop(0, `rgb(${COOL} / 46%)`);
      halo.addColorStop(0.35, `rgb(${COOL} / 14%)`);
      halo.addColorStop(1, `rgb(${COOL} / 0%)`);
      context.fillStyle = halo;
      traceCircle(centerX, centerY, size * 1.18);
      context.fill();
    }
    const [lightX, lightY] = [centerX - size * 0.4, centerY - size * 0.45];
    const ocean = context.createRadialGradient(lightX, lightY, size * 0.05, centerX, centerY, size);
    ocean.addColorStop(0, "#1c4f7c");
    ocean.addColorStop(0.65, "#0d2b52");
    ocean.addColorStop(1, "#07152e");
    context.fillStyle = ocean;
    traceCircle(centerX, centerY, size);
    context.fill();
    if (size > 8) {
      drawEarthSurface(size);
      const shade = context.createRadialGradient(
        lightX,
        lightY,
        size * 0.3,
        centerX,
        centerY,
        size,
      );
      shade.addColorStop(0, "rgb(4 8 20 / 0%)");
      shade.addColorStop(0.7, "rgb(4 8 20 / 22%)");
      shade.addColorStop(1, "rgb(4 8 20 / 72%)");
      context.fillStyle = shade;
      traceCircle(centerX, centerY, size);
      context.fill();
    }
    context.restore();
    const [x, y] = findPlace(size, -140);
    labels.push({
      text: "Erde",
      x,
      y,
      gap: 10,
      alignment: "before",
      opacity: presence * ramp(size / radius, 1.3, 0.8) * ramp(size / radius, 0.012, 0.03),
      priority: 2,
    });
  };

  const drawPlanets = (toPixels: (metres: number) => number, opacity: number) => {
    const sunDistance = toPixels(ASTRONOMICAL_UNIT);
    const nearness = sunDistance / radius;
    const sun = ramp(nearness, 3.4, 1.8) * ramp(nearness, 0.004, 0.02) * opacity;
    if (sun <= 0.01) return;
    const [sunX, sunY] = findPlace(sunDistance, SUN_ANGLE);
    context.lineWidth = 1;
    for (const { label, metres, angle, color } of PLANETS) {
      const orbit = toPixels(metres);
      const presence = getPresence(orbit) * opacity;
      if (presence <= 0.01) continue;
      context.strokeStyle = `rgb(${INK} / ${presence * 20}%)`;
      traceCircle(sunX, sunY, orbit);
      context.stroke();
      const [x, y] = findPlace(orbit, angle, sunX, sunY);
      fillCircle(x, y, 4, color, presence);
      labels.push({ text: label, x, y, gap: 10, opacity: presence, priority: 3 });
    }
    const size = Math.max(4, toPixels(SUN_RADIUS));
    stamp(warmGlow, sunX, sunY, size * 7 + 12, sun);
    fillCircle(sunX, sunY, size, "#ffe9c4", sun);
    labels.push({
      text: "Sonne",
      x: sunX,
      y: sunY,
      gap: 14,
      opacity: sun * ramp(nearness, 0.05, 0.14),
      priority: 1,
    });
  };

  const drawSpace = (decades: number, opacity: number) => {
    const toPixels = (metres: number) => radius * 10 ** (metresToDecades(metres) - decades);

    const moonDistance = toPixels(MOON_DISTANCE);
    const moon = getPresence(moonDistance) * opacity;
    if (moon > 0.01) {
      const [x, y] = findPlace(moonDistance, MOON_ANGLE);
      context.strokeStyle = `rgb(${INK} / ${moon * 24}%)`;
      context.lineWidth = 1;
      traceCircle(centerX, centerY, moonDistance);
      context.stroke();
      fillCircle(x, y, Math.max(3.5, toPixels(MOON_RADIUS)), "#d6dae6", moon);
      const detail = formatDistance(MOON_DISTANCE);
      labels.push({ text: "Mond", detail, x, y, gap: 12, opacity: moon, priority: 1 });
    }

    drawPlanets(toPixels, opacity);

    const voyagerDistance = toPixels(VOYAGER_DISTANCE);
    const voyager = getPresence(voyagerDistance) * opacity;
    if (voyager > 0.01) {
      const [x, y] = findPlace(voyagerDistance, VOYAGER_ANGLE);
      context.strokeStyle = `rgb(${WARM} / ${voyager * 100}%)`;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(x - 5, y);
      context.lineTo(x + 5, y);
      context.moveTo(x, y - 5);
      context.lineTo(x, y + 5);
      context.stroke();
      const detail = formatDistance(VOYAGER_DISTANCE);
      const text = "Raumsonde Voyager 1";
      labels.push({ text, detail, x, y, gap: 11, opacity: voyager, priority: 1 });
    }

    for (const { label, metres, angle, color } of STARS) {
      const distance = toPixels(metres);
      const presence = getPresence(distance) * opacity;
      if (presence <= 0.01) continue;
      const [x, y] = findPlace(distance, angle);
      stamp(whiteGlow, x, y, 15, presence * 0.8);
      fillCircle(x, y, 2.4, color, presence);
      const detail = formatDistance(metres);
      labels.push({ text: label, detail, x, y, gap: 9, opacity: presence * 0.9, priority: 3 });
    }
  };

  const drawReach = (frame: StoryFrame, seconds: number, opacity: number) => {
    const reach = radius * 10 ** (getReachAt(frame.year) - frame.decades);
    if (opacity <= 0.01 || reach < 1) return;
    const wash = context.createRadialGradient(
      centerX,
      centerY,
      reach * 0.3,
      centerX,
      centerY,
      reach,
    );
    wash.addColorStop(0, `rgb(${COOL} / 0%)`);
    wash.addColorStop(1, `rgb(${COOL} / ${opacity * 11}%)`);
    context.fillStyle = wash;
    traceCircle(centerX, centerY, reach);
    context.fill();
    const pulse = 1 + 0.12 * Math.sin(seconds * 2.2);
    for (const [thickness, strength] of [
      [14 * pulse, 6],
      [7 * pulse, 13],
      [2, 95],
    ] as const) {
      context.lineWidth = thickness;
      context.strokeStyle = `rgb(${COOL} / ${opacity * strength}%)`;
      traceCircle(centerX, centerY, reach);
      context.stroke();
    }
  };

  const rememberPlace = (index: number, x: number, y: number) => {
    places[index * 2] = x;
    places[index * 2 + 1] = y;
  };

  /** While time passes: every model at its true distance, new ones flare up. */
  const drawModels = ({ decades, year }: StoryFrame) => {
    const record = getRecordAt(year)?.model;
    const turn = decades * 0.16;
    MODELS.forEach((model, index) => {
      rememberPlace(index, NaN, NaN);
      if (model.decades === null || model.year > year) return;
      const distance = radius * 10 ** (model.decades - decades);
      const presence = ramp(distance / radius, 0.008, 0.05);
      if (presence <= 0.01) return;
      const angle = index * GOLDEN_ANGLE + turn;
      const x = centerX + Math.cos(angle) * distance;
      const y = centerY + Math.sin(angle) * distance;
      const isRecord = model === record;
      const isNamed = isRecord || NAMED_MODELS.has(model.name);
      const flare = ramp(year - model.year, 0.9, 0);
      stamp(coolGlow, x, y, (isNamed ? 20 : 11) + flare * 16, presence * (0.45 + flare * 0.4));
      const color = isRecord ? "#ffffff" : "#c9f1fc";
      fillCircle(x, y, isRecord ? 4 : isNamed ? 3 : 1.9, color, presence);
      rememberPlace(index, x, y);
      if (isNamed) {
        const opacity = isRecord ? 1 : ramp(distance / radius, 0.12, 0.3);
        labels.push({ text: shortenName(model.name), x, y, gap: 11, opacity, priority: 0 });
      }
    });
  };

  /** The last chapter: all lights burst out of the middle and gather to a face. */
  const drawFace = ({ decades, gathering, year }: StoryFrame, seconds: number) => {
    const size = radius * (isNarrow ? 2.12 : 2.42);
    const middleY = centerY + radius * 0.05;
    const turn = decades * 0.16;
    const record = getRecordAt(year)?.model;

    const face = getFace();
    const links = ramp(gathering, 0.72, 1);
    if (links > 0) {
      context.save();
      context.translate(centerX, middleY);
      context.scale(size, size);
      context.lineWidth = 0.7 / size;
      context.strokeStyle = `rgb(${COOL} / ${links * 26}%)`;
      context.stroke(face.links);
      context.restore();
    }

    MODELS.forEach((model, index) => {
      const start = model.decades === null ? 0 : radius * 10 ** (model.decades - decades);
      const angle = index * GOLDEN_ANGLE + turn;
      const wait = getNoise(index, 1) * LONGEST_WAIT;
      const progress = easeInOut(clamp((gathering - wait) / (1 - LONGEST_WAIT)));
      const [targetX, targetY] = face.places[index] ?? [0, 0];
      const detour = Math.sin(progress * Math.PI) * radius * (0.35 + getNoise(index, 0) * 0.5);
      const outwards = start * (1 - progress) + detour;
      const x = centerX + targetX * size * progress + Math.cos(angle) * outwards;
      const y =
        centerY + (middleY - centerY + targetY * size) * progress + Math.sin(angle) * outwards;
      // A slow wave runs from the oldest to the newest, like a thought.
      const wave = Math.max(0, Math.sin(seconds * 1.5 - (index / MODELS.length) * 7)) ** 6;
      const dot = (isNarrow ? 0.95 : 1.35) + getNoise(index, 0) * 0.7 + wave * 0.9;
      stamp(getAgeLight(index), x, y, dot * LIGHT_EXTENT, progress * 3 * (0.8 + wave * 0.2));
      rememberPlace(index, x, y);
      if (model === record) {
        const opacity = ramp(gathering, 0.15, 0);
        labels.push({ text: shortenName(model.name), x, y, gap: 11, opacity, priority: 0 });
      }
    });
  };

  const drawCenter = (seconds: number, opacity: number) => {
    stamp(warmGlow, centerX, centerY, 26 + Math.sin(seconds * 2.2) * 3, opacity * 0.9);
    fillCircle(centerX, centerY, 3, "#fff0d6", opacity);
  };

  /** Important labels first. A label that would cover another one is left out. */
  const drawLabels = () => {
    const taken: (readonly [left: number, top: number, right: number, bottom: number])[] = [];
    const size = isNarrow ? 11 : 13;
    const strongFont = `600 ${size}px ${FONT}`;
    const plainFont = `500 ${size}px ${FONT}`;
    context.save();
    context.textBaseline = "middle";
    context.lineJoin = "round";
    context.lineWidth = 4;
    const visible = labels.filter(({ opacity }) => opacity > 0.05);
    visible.sort((a, b) => a.priority - b.priority);
    for (const { text, detail, x, y, gap, alignment = "after", opacity } of visible) {
      const extra = detail === undefined ? "" : `  ${detail}`;
      context.font = alignment === "centered" ? plainFont : strongFont;
      const nameWidth = context.measureText(text).width;
      context.font = plainFont;
      const total = nameWidth + (extra === "" ? 0 : context.measureText(extra).width);
      const isBefore = alignment === "before" || x + gap + total > width - 8;
      let left = x + gap;
      if (alignment === "centered") left = x - total / 2;
      else if (isBefore) left = x - gap - total;
      const [top, right, bottom] = [y - size * 0.8, left + total, y + size * 0.8];
      const isCovered = taken.some(
        (box) => left - 4 < box[2] && right + 4 > box[0] && top < box[3] && bottom > box[1],
      );
      if (isCovered || left < 4) continue;
      taken.push([left - 4, top, right + 4, bottom]);
      context.font = alignment === "centered" ? plainFont : strongFont;
      // A dark edge keeps the text readable on bright ground. A shadow would cost far more time.
      context.strokeStyle = `rgb(5 9 22 / ${opacity * 70}%)`;
      context.fillStyle = `rgb(${INK} / ${opacity * 100}%)`;
      context.strokeText(text, left, y);
      context.fillText(text, left, y);
      if (extra !== "") {
        context.font = plainFont;
        context.fillStyle = `rgb(${QUIET_INK} / ${opacity * 100}%)`;
        context.strokeText(extra, left + nameWidth, y);
        context.fillText(extra, left + nameWidth, y);
      }
    }
    context.restore();
  };

  return {
    resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      isNarrow = width < 768;
      if (isNarrow) {
        // The text stands below and takes about the same height on every phone and tablet.
        const free = Math.max(height * 0.3, height - (width < 576 ? 510 : 460));
        centerX = width / 2;
        centerY = 32 + free / 2;
        radius = Math.min(width * 0.38, free * 0.42);
      } else {
        centerX = width * 0.685;
        centerY = height * 0.405;
        radius = Math.min(width * 0.235, height * 0.33);
      }
    },
    draw(frame, seconds) {
      if (width === 0 || height === 0) return;
      labels = [];
      context.clearRect(0, 0, width, height);
      const { decades, gathering } = frame;
      const opacity = ramp(gathering, 0.4, 0);
      if (opacity > 0) {
        drawDust(decades, opacity);
        drawEarth(decades, opacity);
        drawDesk(decades, opacity);
        drawRings(decades, opacity);
        drawReach(frame, seconds, opacity);
        drawHuman(decades, opacity);
        drawSpace(decades, opacity);
        drawEarthlyLandmarks(decades, opacity);
        drawCenter(seconds, opacity);
      }
      if (gathering > 0) drawFace(frame, seconds);
      else drawModels(frame);
      drawLabels();
    },
    findModel(x, y) {
      let nearest = -1;
      let shortest = POINTER_REACH;
      for (let index = 0; index < MODELS.length; index += 1) {
        const distance = Math.hypot(
          (places[index * 2] ?? NaN) - x,
          (places[index * 2 + 1] ?? NaN) - y,
        );
        if (distance < shortest) {
          shortest = distance;
          nearest = index;
        }
      }
      return nearest;
    },
  };
}
