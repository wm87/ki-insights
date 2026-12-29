import type { StageKind } from "../../domain/network";
import { formatNumber } from "../../lib/format";
import { noise } from "../story/shapeGeometry";
import type { Ride, RideFrame } from "./ride";

export interface HighwayRenderer {
  readonly resize: () => void;
  /** `steer` runs from -1 to 1 and moves the camera sideways. */
  readonly draw: (ride: Ride, frame: RideFrame, seconds: number, steer: number) => void;
}

type Rgb = readonly [red: number, green: number, blue: number];

/** Questions of people are warm, answers of machines are cool, as everywhere in the app. */
const WARM: Rgb = [255, 172, 84];
const COOL: Rgb = [84, 206, 246];
const WARM_CORE: Rgb = [255, 240, 214];
const COOL_CORE: Rgb = [226, 250, 255];

const MAX_PIXEL_RATIO = 1.6;
/** How far one can see. Everything fades into the haze before. */
const VIEW = 460;
const NEAR = 2.4;
const CAMERA_HEIGHT = 6.4;
/** We drive on the right-hand side, like everybody on a German Autobahn. */
const CAMERA_X = 6;
const LANES = [4, 8, 12] as const;
const ROAD_EDGE = 14.4;
const MEDIAN = 1.6;
const TUBE_RADIUS = 20;
const TUBE_CENTER = 3.4;
/** Where the road is measured to draw it as a smooth ribbon. */
const DEPTHS = [NEAR, 4, 6, 9, 13, 19, 28, 40, 58, 82, 115, 160, 220, 300, 380, VIEW] as const;
const SIGN_BLUE = "#0b4ea2";
const FONT = '"DM Sans Variable", system-ui, sans-serif';
const FULL_TURN = 2 * Math.PI;

interface Palette {
  readonly top: Rgb;
  readonly low: Rgb;
  readonly glow: Rgb;
  readonly road: Rgb;
  readonly rail: Rgb;
}

const PALETTES: Record<StageKind, Palette> = {
  city: {
    top: [7, 9, 30],
    low: [58, 34, 92],
    glow: [255, 138, 92],
    road: [16, 16, 34],
    rail: [255, 150, 90],
  },
  land: {
    top: [4, 10, 28],
    low: [18, 62, 98],
    glow: [96, 196, 210],
    road: [10, 18, 32],
    rail: [120, 220, 210],
  },
  hub: {
    top: [12, 8, 34],
    low: [70, 32, 120],
    glow: [210, 120, 255],
    road: [16, 13, 38],
    rail: [196, 130, 255],
  },
  sea: {
    top: [1, 26, 48],
    low: [4, 92, 124],
    glow: [70, 226, 226],
    road: [5, 26, 42],
    rail: [80, 236, 232],
  },
  data: {
    top: [3, 6, 22],
    low: [16, 44, 112],
    glow: [92, 158, 255],
    road: [7, 13, 34],
    rail: [92, 170, 255],
  },
};

type Load = "text" | "picture" | "film";
/** Length of the lights. Most of the traffic on the net is video, so films are frequent. */
const LOAD_LENGTH: Record<Load, number> = { text: 5, picture: 17, film: 62 };

interface Vehicle {
  readonly x: number;
  readonly isOurs: boolean;
  readonly start: number;
  readonly speed: number;
  readonly length: number;
  readonly width: number;
}

const VEHICLES: readonly Vehicle[] = Array.from({ length: 118 }, (_, index) => {
  const isOurs = index % 2 === 0;
  const lane = LANES[index % LANES.length] ?? 4;
  const pick = noise(index + 0.3);
  const load: Load = pick < 0.42 ? "text" : pick < 0.68 ? "picture" : "film";
  return {
    x: (isOurs ? 1 : -1) * (lane + (noise(index + 0.7) - 0.5) * 1.5),
    isOurs,
    start: noise(index) * (VIEW + 80),
    speed: isOurs ? 70 + noise(index + 0.5) * 130 : 330 + noise(index + 0.5) * 170,
    length: LOAD_LENGTH[load] * (0.8 + noise(index + 0.9) * 0.5),
    width: load === "text" ? 0.26 : 0.36,
  };
});

/** How much wider than the core, how strong, and how high above the road. */
const STREAK_LAYERS = [
  [7, 0.05, 0.02],
  [5.4, 0.05, 0.7],
  [3.6, 0.08, 0.7],
  [2.2, 0.18, 0.7],
  [1, 0.95, 0.7],
] as const;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const mixColor = (from: Rgb, to: Rgb, share: number): Rgb => [
  mix(from[0], to[0], share),
  mix(from[1], to[1], share),
  mix(from[2], to[2], share),
];
const toCss = ([red, green, blue]: Rgb, alpha = 1) =>
  `rgb(${Math.round(red)} ${Math.round(green)} ${Math.round(blue)} / ${(alpha * 100).toFixed(1)}%)`;

/** A front of windows or of blinking lights, painted once and then only scaled. */
function createFront(seed: number, isMachine: boolean): HTMLCanvasElement {
  const front = document.createElement("canvas");
  front.width = 192;
  front.height = 384;
  const painter = front.getContext("2d");
  if (!painter) return front;
  painter.scale(2, 2);
  painter.fillStyle = isMachine ? "#0a1530" : "#11122b";
  painter.fillRect(0, 0, 96, 192);
  const [columns, rows] = isMachine ? [6, 32] : [8, 20];
  const [cellWidth, cellHeight] = [96 / columns, 192 / rows];
  for (let index = 0; index < columns * rows; index += 1) {
    const light = noise(index * 1.7 + seed * 61);
    if (light < (isMachine ? 0.3 : 0.56)) continue;
    const tone = noise(index * 2.3 + seed * 17);
    if (isMachine) painter.fillStyle = tone < 0.72 ? "#54cef6" : tone < 0.9 ? "#7dffb8" : "#ffb45e";
    else painter.fillStyle = tone < 0.74 ? "#ffd9a0" : "#a8dcff";
    painter.globalAlpha = 0.25 + light * 0.7;
    const x = (index % columns) * cellWidth;
    const y = Math.floor(index / columns) * cellHeight;
    if (isMachine) painter.fillRect(x + 2, y + 2, cellWidth * (0.25 + tone * 0.6), 2);
    else painter.fillRect(x + 3, y + 3, cellWidth - 6, cellHeight - 5);
  }
  return front;
}

function createGlow([red, green, blue]: Rgb): HTMLCanvasElement {
  const glow = document.createElement("canvas");
  glow.width = 96;
  glow.height = 96;
  const painter = glow.getContext("2d");
  if (!painter) return glow;
  const gradient = painter.createRadialGradient(48, 48, 0, 48, 48, 48);
  gradient.addColorStop(0, `rgb(${red} ${green} ${blue} / 95%)`);
  gradient.addColorStop(0.18, `rgb(${red} ${green} ${blue} / 40%)`);
  gradient.addColorStop(0.5, `rgb(${red} ${green} ${blue} / 10%)`);
  gradient.addColorStop(1, `rgb(${red} ${green} ${blue} / 0%)`);
  painter.fillStyle = gradient;
  painter.fillRect(0, 0, 96, 96);
  return glow;
}

/** Returns `null` where the browser offers no canvas. The figures beside the road remain. */
export function createHighwayRenderer(canvas: HTMLCanvasElement): HighwayRenderer | null {
  const context = canvas.getContext("2d");
  if (!context) return null;

  const houses = [0, 1, 2, 3].map((seed) => createFront(seed, false));
  const racks = [0, 1, 2, 3, 4, 5].map((seed) => createFront(seed, true));
  const warmGlow = createGlow(WARM);
  const coolGlow = createGlow(COOL);
  const whiteGlow = createGlow([235, 244, 255]);

  let width = 0;
  let height = 0;
  let focal = 0;
  let centerX = 0;
  let horizon = 0;
  let cameraX = CAMERA_X;
  let bend = 0;
  let slope = 0;

  // The last projected point, in fields because thousands of them are needed in every picture.
  let screenX = 0;
  let screenY = 0;
  let scale = 0;
  const project = (x: number, y: number, z: number) => {
    scale = focal / z;
    screenX = centerX + (x - cameraX + bend * z * z) * scale;
    screenY = horizon - (y - CAMERA_HEIGHT + slope * z * z) * scale;
  };
  const getHaze = (z: number) => clamp(1 - (z / VIEW) ** 1.6);

  /** A ribbon along the road: `left` and `right` are the places of its edges. */
  const traceRibbon = (left: number, right: number, y: number, from: number, to: number) => {
    const depths = DEPTHS.filter((depth) => depth > from && depth < to);
    const all = [from, ...depths, to];
    context.beginPath();
    for (const depth of all) {
      project(left, y, depth);
      context.lineTo(screenX, screenY);
    }
    for (let index = all.length - 1; index >= 0; index -= 1) {
      project(right, y, all[index] ?? to);
      context.lineTo(screenX, screenY);
    }
    context.closePath();
  };

  /** Like a ribbon, but with a width of its own at each end. */
  const traceStreak = (
    x: number,
    nearWidth: number,
    farWidth: number,
    y: number,
    from: number,
    to: number,
  ) => {
    const all = [from, ...DEPTHS.filter((depth) => depth > from && depth < to), to];
    const getHalf = (depth: number) => mix(nearWidth, farWidth, (depth - from) / (to - from)) / 2;
    context.beginPath();
    for (const depth of all) {
      project(x - getHalf(depth), y, depth);
      context.lineTo(screenX, screenY);
    }
    for (const depth of all.reverse()) {
      project(x + getHalf(depth), y, depth);
      context.lineTo(screenX, screenY);
    }
    context.closePath();
  };

  const drawSky = (palette: Palette, kind: StageKind, seconds: number) => {
    const sky = context.createLinearGradient(0, 0, 0, horizon + height * 0.06);
    sky.addColorStop(0, toCss(palette.top));
    sky.addColorStop(0.72, toCss(palette.low));
    sky.addColorStop(1, toCss(mixColor(palette.low, palette.glow, 0.55)));
    context.fillStyle = sky;
    context.fillRect(-width, -height, width * 3, horizon + height * 1.1);

    if (kind !== "sea") {
      context.fillStyle = "#ffffff";
      for (let index = 0; index < 90; index += 1) {
        const y = noise(index + 0.6) ** 1.4 * horizon * 0.9;
        context.globalAlpha = (0.15 + noise(index) * 0.5) * (1 - y / horizon);
        const size = 0.7 + noise(index + 0.2) * 1.1;
        context.fillRect(noise(index + 0.4) * width, y, size, size);
      }
      context.globalAlpha = 1;
    } else {
      // Daylight from far above, broken by the waves.
      context.globalCompositeOperation = "lighter";
      for (let index = 0; index < 7; index += 1) {
        const x = width * (index / 6) + Math.sin(seconds * 0.35 + index * 2) * width * 0.05;
        const shaft = context.createLinearGradient(0, 0, 0, horizon * 1.1);
        shaft.addColorStop(0, "rgb(120 240 255 / 13%)");
        shaft.addColorStop(1, "rgb(120 240 255 / 0%)");
        context.fillStyle = shaft;
        context.beginPath();
        context.moveTo(x - width * 0.02, -height * 0.1);
        context.lineTo(x + width * 0.03, -height * 0.1);
        context.lineTo(x + width * 0.12, horizon * 1.1);
        context.lineTo(x - width * 0.05, horizon * 1.1);
        context.fill();
      }
      context.globalCompositeOperation = "source-over";
    }

    project(CAMERA_X * 0.4, 0, VIEW * 0.96);
    const [x, y] = [screenX, screenY];
    const sun = context.createRadialGradient(x, y, 0, x, y, width * 0.42);
    sun.addColorStop(0, toCss(palette.glow, 0.75));
    sun.addColorStop(0.3, toCss(palette.glow, 0.24));
    sun.addColorStop(1, toCss(palette.glow, 0));
    context.fillStyle = sun;
    context.fillRect(-width, -height, width * 3, height * 3);
  };

  const drawGround = (palette: Palette, position: number) => {
    project(0, 0, VIEW);
    const start = screenY - 1;
    const ground = context.createLinearGradient(0, start, 0, height);
    ground.addColorStop(0, toCss(mixColor(palette.low, palette.glow, 0.3)));
    ground.addColorStop(0.12, toCss(mixColor(palette.low, palette.road, 0.7)));
    ground.addColorStop(1, toCss(mixColor(palette.road, [0, 0, 0], 0.45)));
    context.fillStyle = ground;
    context.fillRect(-width, start, width * 3, height * 2);

    // The wet road mirrors the light at its end.
    for (const side of [-1, 1]) {
      traceRibbon(side * MEDIAN, side * ROAD_EDGE, 0, NEAR, VIEW);
      const surface = context.createLinearGradient(0, start, 0, height);
      surface.addColorStop(0, toCss(palette.glow, 0.7));
      surface.addColorStop(0.16, toCss(mixColor(palette.road, palette.glow, 0.24)));
      surface.addColorStop(0.55, toCss(palette.road));
      surface.addColorStop(1, toCss(mixColor(palette.road, [0, 0, 0], 0.3)));
      context.fillStyle = surface;
      context.fill();
    }

    // Broken lines between the lanes. They belong to the road, so they show its speed.
    const step = 20;
    for (let mark = Math.ceil(position / step) * step; mark < position + VIEW * 0.7; mark += step) {
      const z = mark - position;
      if (z < NEAR) continue;
      context.fillStyle = `rgb(235 242 255 / ${(getHaze(z) * 62).toFixed(1)}%)`;
      for (const x of [-10, -6, 6, 10]) {
        traceRibbon(x - 0.11, x + 0.11, 0.01, z, z + 8);
        context.fill();
      }
    }
  };

  /** Glowing rails on both sides, with brighter pieces that rush by. */
  const drawRails = (palette: Palette, position: number) => {
    context.globalCompositeOperation = "lighter";
    for (const x of [-ROAD_EDGE, -MEDIAN, MEDIAN, ROAD_EDGE]) {
      for (const [breadth, alpha] of [
        [1.3, 0.08],
        [0.4, 0.22],
        [0.1, 0.85],
      ] as const) {
        traceRibbon(x - breadth / 2, x + breadth / 2, 0.9, NEAR, VIEW * 0.9);
        context.fillStyle = toCss(palette.rail, alpha);
        context.fill();
      }
      const step = 46;
      for (let at = Math.floor(position / step) * step; at < position + VIEW * 0.6; at += step) {
        const z = at - position;
        if (z < 7) continue;
        traceRibbon(x - 0.16, x + 0.16, 0.92, z, z + 13);
        context.fillStyle = `rgb(255 255 255 / ${(getHaze(z) * clamp((z - 7) / 14) * 48).toFixed(1)}%)`;
        context.fill();
      }
    }
    context.globalCompositeOperation = "source-over";
  };

  /** A block with a painted front, and the long side that faces the road. */
  const drawBlock = (
    front: HTMLCanvasElement,
    side: number,
    inner: number,
    breadth: number,
    top: number,
    z: number,
    depth: number,
    isMachine: boolean,
    alpha: number,
  ) => {
    const x = side * inner;
    project(x, top, z);
    const [nearX, nearTop] = [screenX, screenY];
    project(x, 0, z);
    const nearBottom = screenY;
    const size = scale;
    project(x, top, z + depth);
    const [farX, farTop] = [screenX, screenY];
    project(x, 0, z + depth);
    const farBottom = screenY;

    context.globalAlpha = alpha;
    context.fillStyle = isMachine ? "#081126" : "#0d0e22";
    context.beginPath();
    context.moveTo(nearX, nearTop);
    context.lineTo(farX, farTop);
    context.lineTo(farX, farBottom);
    context.lineTo(nearX, nearBottom);
    context.fill();
    // Windows and lamps on the long side. Far away nobody could tell them from the haze.
    if (z < 210) {
      const [columns, rows] = isMachine ? [3, 14] : [4, Math.max(4, Math.round(top / 5))];
      for (let column = 0; column < columns; column += 1) {
        const from = z + (depth * (column + 0.2)) / columns;
        const to = z + (depth * (column + (isMachine ? 0.85 : 0.72))) / columns;
        project(x, 0, from);
        const [fromX, fromY, fromScale] = [screenX, screenY, scale];
        project(x, 0, to);
        for (let row = 1; row < rows; row += 1) {
          const light = noise(row * 3.1 + column * 5.7 + inner * 7 + top);
          if (light < (isMachine ? 0.35 : 0.5)) continue;
          const low = (top * row) / rows;
          const high = low + (top / rows) * (isMachine ? 0.22 : 0.56);
          context.fillStyle = isMachine
            ? light < 0.8
              ? "rgb(84 206 246 / 85%)"
              : light < 0.93
                ? "rgb(125 255 184 / 85%)"
                : "rgb(255 180 94 / 90%)"
            : light < 0.86
              ? "rgb(255 214 150 / 72%)"
              : "rgb(168 220 255 / 72%)";
          context.beginPath();
          context.moveTo(fromX, fromY - low * fromScale);
          context.lineTo(screenX, screenY - low * scale);
          context.lineTo(screenX, screenY - high * scale);
          context.lineTo(fromX, fromY - high * fromScale);
          context.fill();
        }
      }
    }
    const wide = breadth * size;
    context.drawImage(front, side > 0 ? nearX : nearX - wide, nearTop, wide, nearBottom - nearTop);
    context.globalAlpha = 1;
  };

  /** Dark hills with the lights of villages. They shift slowly while the road bends. */
  const drawHills = (palette: Palette, position: number, alpha: number) => {
    project(0, 0, VIEW);
    const base = screenY + 2;
    for (const [layer, tall, tone] of [
      [0, 0.12, 0.42],
      [1, 0.075, 0.7],
    ] as const) {
      const shift = bend * 90_000 * (0.4 + layer * 0.4) + position * 0.02 * (layer + 1);
      const getHill = (x: number) => {
        const at = (x + shift) / width;
        const wave =
          Math.sin(at * 5.1 + layer * 2) + 0.6 * Math.sin(at * 11.7 + 1) + 0.25 * Math.sin(at * 27);
        return base - height * tall * (0.55 + 0.28 * wave);
      };
      context.globalAlpha = alpha;
      context.fillStyle = toCss(mixColor(palette.low, palette.top, tone));
      context.beginPath();
      context.moveTo(-width * 0.1, base);
      for (let x = -width * 0.1; x <= width * 1.1; x += 14) context.lineTo(x, getHill(x));
      context.lineTo(width * 1.1, base);
      context.fill();
    }
    context.fillStyle = "#ffd9a0";
    for (let light = 0; light < 46; light += 1) {
      const x =
        (((noise(light) * width * 1.6 - position * 0.05) % (width * 1.2)) + width * 1.2) %
        (width * 1.2);
      context.globalAlpha = alpha * (0.35 + noise(light + 0.4) * 0.6);
      context.fillRect(x - width * 0.1, base - 3 - noise(light + 0.7) * height * 0.03, 1.8, 1.8);
    }
    context.globalAlpha = 1;
  };

  const drawTree = (x: number, z: number, seed: number, palette: Palette, alpha: number) => {
    const tall = 8 + noise(seed) * 9;
    project(x, 0, z);
    const [footX, footY, size] = [screenX, screenY, scale];
    context.globalAlpha = alpha;
    context.fillStyle = toCss(mixColor(palette.road, palette.low, 0.32));
    context.beginPath();
    for (let tier = 0; tier < 3; tier += 1) {
      const [low, high] = [tall * (0.12 + tier * 0.26), tall * (0.56 + tier * 0.22)];
      const spread = tall * (0.3 - tier * 0.075) * size;
      context.moveTo(footX - spread, footY - low * size);
      context.lineTo(footX, footY - high * size);
      context.lineTo(footX + spread, footY - low * size);
    }
    context.fill();
    context.fillRect(
      footX - size * 0.3,
      footY - tall * 0.16 * size,
      size * 0.6,
      tall * 0.16 * size,
    );
    context.globalAlpha = 1;
  };

  const drawTurbine = (x: number, z: number, seed: number, seconds: number, alpha: number) => {
    const mast = 46 + noise(seed) * 16;
    project(x, 0, z);
    const [footX, footY] = [screenX, screenY];
    project(x, mast, z);
    const [hubX, hubY, size] = [screenX, screenY, scale];
    context.strokeStyle = `rgb(206 226 240 / ${(alpha * 62).toFixed(1)}%)`;
    context.lineCap = "round";
    context.lineWidth = Math.max(0.8, size * 1.1);
    context.beginPath();
    context.moveTo(footX, footY);
    context.lineTo(hubX, hubY);
    context.stroke();
    context.lineWidth = Math.max(0.7, size * 0.8);
    for (let blade = 0; blade < 3; blade += 1) {
      const angle = seconds * (0.9 + noise(seed + 0.3) * 0.5) + seed + (blade * FULL_TURN) / 3;
      context.beginPath();
      context.moveTo(hubX, hubY);
      context.lineTo(hubX + Math.cos(angle) * size * 24, hubY + Math.sin(angle) * size * 24);
      context.stroke();
    }
    if (Math.sin(seconds * 3) > 0) {
      context.globalAlpha = alpha;
      context.fillStyle = "#ff5a4a";
      context.beginPath();
      context.arc(hubX, hubY, Math.max(1.4, size * 1.1), 0, FULL_TURN);
      context.fill();
      context.globalAlpha = 1;
    }
  };

  const drawLamp = (z: number, palette: Palette, alpha: number) => {
    for (const side of [-1, 1]) {
      const x = side * (ROAD_EDGE + 1.6);
      project(x, 0, z);
      const [footX, footY] = [screenX, screenY];
      project(x, 11, z);
      const [topX, topY, size] = [screenX, screenY, scale];
      project(x - side * 4, 11.6, z);
      context.strokeStyle = `rgb(150 165 190 / ${(alpha * 60).toFixed(1)}%)`;
      context.lineWidth = Math.max(0.6, size * 0.28);
      context.beginPath();
      context.moveTo(footX, footY);
      context.lineTo(topX, topY);
      context.lineTo(screenX, screenY);
      context.stroke();
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = alpha * 0.9;
      const extent = Math.min(90, size * 5);
      context.drawImage(whiteGlow, screenX - extent, screenY - extent, extent * 2, extent * 2);
      context.fillStyle = toCss(palette.glow, 0.9);
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    }
  };

  /** Another road high above ours. Its traffic crosses the picture. */
  const drawBridge = (z: number, seed: number, seconds: number, alpha: number) => {
    const level = 17 + noise(seed) * 9;
    const reach = 260;
    project(-reach, level, z);
    const [leftX, topY, size] = [screenX, screenY, scale];
    project(reach, level, z);
    const rightX = screenX;
    context.globalAlpha = alpha;
    context.fillStyle = "#15112e";
    context.fillRect(leftX, topY, rightX - leftX, size * 2.2);
    context.fillStyle = "rgb(196 130 255 / 80%)";
    context.fillRect(leftX, topY, rightX - leftX, Math.max(1, size * 0.16));
    for (const x of [-34, 34]) {
      project(x, level, z);
      context.fillStyle = "#15112e";
      context.fillRect(screenX - size * 1.4, screenY, size * 2.8, size * level);
    }
    context.globalCompositeOperation = "lighter";
    for (let light = 0; light < 12; light += 1) {
      const direction = light % 2 === 0 ? 1 : -1;
      const way = (noise(seed + light) * 2 * reach + seconds * 150) % (2 * reach);
      const x = direction * (way - reach);
      project(x, level + 0.8, z);
      context.fillStyle = toCss(direction > 0 ? WARM : COOL, 0.95);
      context.fillRect(screenX, screenY - size * 0.35, size * 16, Math.max(1.2, size * 0.5));
    }
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
  };

  /** One hoop of the glass tube under the sea. */
  const drawHoop = (z: number, isPortal: boolean, alpha: number) => {
    project(0, TUBE_CENTER, z);
    const extent = TUBE_RADIUS * scale;
    const below = Math.asin(TUBE_CENTER / TUBE_RADIUS);
    context.globalCompositeOperation = "lighter";
    for (const [breadth, strength] of [
      [isPortal ? 5 : 1.7, 0.12],
      [isPortal ? 2.2 : 0.62, 0.34],
      [isPortal ? 0.7 : 0.17, 0.95],
    ] as const) {
      context.lineWidth = Math.max(0.5, breadth * scale);
      context.strokeStyle = `rgb(110 244 240 / ${(alpha * strength * 100).toFixed(1)}%)`;
      context.beginPath();
      context.arc(screenX, screenY, extent, Math.PI - below, FULL_TURN + below);
      context.stroke();
    }
    context.globalCompositeOperation = "source-over";
  };

  /** Long seams of the tube, seen from inside. */
  const drawTubeSeams = (from: number, to: number) => {
    if (to <= from) return;
    context.globalCompositeOperation = "lighter";
    context.strokeStyle = "rgb(120 240 245 / 17%)";
    context.lineWidth = 1.2;
    for (const degrees of [14, 38, 64, 90, 116, 142, 166]) {
      const angle = (degrees * Math.PI) / 180;
      const x = Math.cos(angle) * TUBE_RADIUS;
      const y = TUBE_CENTER + Math.sin(angle) * TUBE_RADIUS;
      context.beginPath();
      for (const depth of [from, ...DEPTHS.filter((entry) => entry > from && entry < to), to]) {
        project(x, y, depth);
        context.lineTo(screenX, screenY);
      }
      context.stroke();
    }
    context.globalCompositeOperation = "source-over";
  };

  /** A whale or a fish outside the glass, as a silhouette. */
  const drawSwimmer = (z: number, seed: number, seconds: number, alpha: number) => {
    const side = noise(seed) < 0.5 ? -1 : 1;
    const isWhale = noise(seed + 0.4) > 0.62;
    const size = isWhale ? 17 : 4 + noise(seed + 0.2) * 3;
    const x = side * (36 + noise(seed + 0.6) * 26);
    const y = 9 + noise(seed + 0.8) * 17 + Math.sin(seconds * 0.7 + seed) * 1.6;
    project(x, y, z);
    const unit = size * scale;
    if (unit < 1) return;
    const wag = Math.sin(seconds * (isWhale ? 1.6 : 5) + seed) * 0.16;
    context.save();
    context.translate(screenX, screenY);
    context.scale(-side * unit, unit);
    context.globalAlpha = alpha * 0.85;
    context.fillStyle = isWhale ? "#0a5570" : "#0b6a84";
    context.beginPath();
    context.moveTo(1, 0.02);
    context.bezierCurveTo(0.8, -0.34, 0, -0.36, -0.75, -0.05);
    context.lineTo(-1.12, -0.24 + wag);
    context.lineTo(-1.02, 0.02 + wag);
    context.lineTo(-1.14, 0.26 + wag);
    context.lineTo(-0.72, 0.06);
    context.bezierCurveTo(0, 0.34, 0.74, 0.36, 1, 0.02);
    context.fill();
    context.beginPath();
    context.moveTo(0.3, 0.2);
    context.lineTo(0.02, 0.56);
    context.lineTo(0.06, 0.2);
    context.fill();
    context.restore();
    context.globalAlpha = 1;
  };

  const drawBubble = (z: number, seed: number, seconds: number, alpha: number) => {
    const angle = (0.1 + noise(seed) * 0.8) * Math.PI;
    const away = TUBE_RADIUS + 3 + noise(seed + 0.3) * 24;
    const rise = (seconds * 4 + noise(seed + 0.5) * 30) % 30;
    project(Math.cos(angle) * away, Math.sin(angle) * away * 0.6 + rise - 6, z);
    context.strokeStyle = `rgb(170 250 255 / ${(alpha * 55).toFixed(1)}%)`;
    context.lineWidth = 1;
    context.beginPath();
    context.arc(
      screenX,
      screenY,
      Math.max(0.8, (0.3 + noise(seed + 0.7) * 0.5) * scale),
      0,
      FULL_TURN,
    );
    context.stroke();
  };

  /** A blue sign over the road, as on every German Autobahn. */
  const drawSign = (z: number, title: string, detail: string, alpha: number) => {
    const [left, right, low, top] = [1.6, 15.4, 9.4, 15];
    project(MEDIAN, 0, z);
    const [poleX, poleY, size] = [screenX, screenY, scale];
    project(ROAD_EDGE + 1.6, 0, z);
    const otherX = screenX;
    project(left, top, z);
    const [boardX, boardY] = [screenX, screenY];
    const boardWidth = (right - left) * size;
    const boardHeight = (top - low) * size;
    context.globalAlpha = alpha;
    context.fillStyle = "#8894a8";
    const post = Math.max(1, size * 0.42);
    context.fillRect(
      poleX - post / 2,
      boardY + boardHeight * 0.4,
      post,
      poleY - boardY - boardHeight * 0.4,
    );
    context.fillRect(
      otherX - post / 2,
      boardY + boardHeight * 0.4,
      post,
      poleY - boardY - boardHeight * 0.4,
    );
    context.fillRect(poleX, boardY + boardHeight * 0.42, otherX - poleX, post);
    context.save();
    context.translate(boardX, boardY);
    context.scale(boardWidth / 690, boardHeight / 280);
    context.fillStyle = "#ffffff";
    context.beginPath();
    context.roundRect(0, 0, 690, 280, 26);
    context.fill();
    context.fillStyle = SIGN_BLUE;
    context.beginPath();
    context.roundRect(9, 9, 672, 262, 19);
    context.fill();
    context.fillStyle = "#ffffff";
    context.textBaseline = "middle";
    context.textAlign = "left";
    context.font = `800 88px ${FONT}`;
    context.fillText(title, 42, 100, 606);
    context.font = `600 58px ${FONT}`;
    context.fillText(detail, 42, 198, 606);
    context.restore();
    context.globalAlpha = 1;
  };

  const drawStreak = (
    { x, length, width: breadth }: Vehicle,
    z: number,
    isAway: boolean,
    isCool: boolean,
  ) => {
    const from = Math.max(NEAR, z);
    const to = Math.min(VIEW, z + length);
    if (to <= from) return;
    const haze = getHaze(from);
    if (haze <= 0.02) return;
    const color = isCool ? COOL : WARM;
    const core = isCool ? COOL_CORE : WARM_CORE;
    // Reflection on the road, then a soft glow in several layers, and the bright core.
    project(x, 0.75, from);
    const [nearX, nearY] = [screenX, screenY];
    project(x, 0.75, to);
    const [farX, farY] = [screenX, screenY];
    for (const [spread, alpha, y] of STREAK_LAYERS) {
      const isCore = spread === 1;
      const fade = context.createLinearGradient(nearX, nearY, farX, farY);
      const [nearAlpha, farAlpha] = isAway ? [0, alpha] : [alpha, 0];
      const tint = isCore ? core : color;
      fade.addColorStop(0, toCss(isAway ? color : tint, nearAlpha * haze));
      fade.addColorStop(0.6, toCss(color, mix(nearAlpha, farAlpha, 0.5) * haze * 0.8));
      fade.addColorStop(1, toCss(isAway ? tint : color, farAlpha * haze));
      context.fillStyle = fade;
      // The tail is thinner than the head.
      const [nearSize, farSize] = isAway ? [0.3, 1] : [1, 0.3];
      traceStreak(x, breadth * spread * nearSize, breadth * spread * farSize, y, from, to);
      context.fill();
    }
    project(x, 0.75, isAway ? to : from);
    const extent = Math.min(130, breadth * scale * 5.5);
    context.globalAlpha = haze;
    context.drawImage(
      isCool ? coolGlow : warmGlow,
      screenX - extent,
      screenY - extent,
      extent * 2,
      extent * 2,
    );
    context.globalAlpha = 1;
  };

  const drawTraffic = (seconds: number, isAnswer: boolean) => {
    context.globalCompositeOperation = "lighter";
    const span = VIEW + 80;
    for (const vehicle of VEHICLES) {
      const way = (vehicle.start + seconds * vehicle.speed) % span;
      const z = (vehicle.isOurs ? way : span - way) - 70;
      drawStreak(vehicle, z, vehicle.isOurs, vehicle.isOurs === isAnswer);
    }
    context.globalCompositeOperation = "source-over";
  };

  /** The heart of the data centre, where the answer is made. */
  const drawCore = (z: number, seconds: number, computing: number) => {
    const swell = 1 + computing * 2.4;
    project(CAMERA_X * 0.5, 15, Math.max(20, z));
    const extent = 26 * scale * swell;
    context.globalCompositeOperation = "lighter";
    context.globalAlpha = clamp(getHaze(z) + computing);
    context.drawImage(coolGlow, screenX - extent * 2, screenY - extent * 2, extent * 4, extent * 4);
    context.drawImage(whiteGlow, screenX - extent, screenY - extent, extent * 2, extent * 2);
    for (let ring = 0; ring < 4; ring += 1) {
      context.strokeStyle = `rgb(150 228 255 / ${70 - ring * 12}%)`;
      context.lineWidth = Math.max(1, scale * 0.5);
      context.beginPath();
      context.ellipse(
        screenX,
        screenY,
        extent * (0.7 + ring * 0.22),
        extent * (0.16 + 0.1 * Math.abs(Math.sin(seconds * 1.3 + ring))),
        seconds * (0.7 + ring * 0.25) + ring,
        0,
        FULL_TURN,
      );
      context.stroke();
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
  };

  return {
    resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    },
    draw(ride, frame, seconds, steer) {
      if (width === 0 || height === 0) return;
      const { position } = frame;
      const isAnswer = frame.phase === "answer";
      const findStage = (at: number) => {
        const place = isAnswer ? ride.length - at : at;
        return ride.stages.findLast(({ start }) => start <= place) ?? ride.stages[0];
      };
      const getKind = (at: number): StageKind => findStage(at)?.kind ?? "city";

      // The colours change a little before one gets there.
      const [here, ahead] = [getKind(position + 20), getKind(position + 150)];
      const border = ride.stages
        .map(({ start }) => (isAnswer ? ride.length - start : start))
        .find((start) => start > position + 20 && start <= position + 150);
      const share = border === undefined ? 0 : clamp(1 - (border - position - 20) / 130);
      const blend = (part: keyof Palette) =>
        mixColor(PALETTES[here][part], PALETTES[ahead][part], share);
      const palette: Palette = {
        top: blend("top"),
        low: blend("low"),
        glow: blend("glow"),
        road: blend("road"),
        rail: blend("rail"),
      };
      const kind = share > 0.5 ? ahead : here;

      centerX = width / 2;
      horizon = height * 0.43;
      focal = Math.max(height * 0.86, width * 0.44);
      bend = 0.00034 * Math.sin(position / 410) + 0.00012 * Math.sin(position / 170);
      slope = 0.00009 * Math.sin(position / 530 + 1);
      cameraX = CAMERA_X * (width < 600 ? 0.8 : 0.62) + steer * 3.2;

      context.save();
      // Leans into the bends. A little larger, so that no corner stays empty.
      context.translate(centerX, height / 2);
      context.rotate(bend * 34 + steer * 0.012);
      context.scale(1.05, 1.05);
      context.translate(-centerX, -height / 2);

      drawSky(palette, kind, seconds);
      const land = (here === "land" ? 1 - share : 0) + (ahead === "land" ? share : 0);
      if (land > 0) drawHills(palette, position, Math.min(1, land));
      drawGround(palette, position);

      const step = 11;
      const first = Math.ceil((position + NEAR) / step);
      const last = Math.floor((position + VIEW) / step);
      let seaFrom = Infinity;
      let seaTo = 0;
      for (let index = last; index >= first; index -= 1) {
        const at = index * step;
        const z = at - position;
        if (at > ride.length + VIEW) continue;
        const around = getKind(Math.min(ride.length, at));
        const alpha = getHaze(z);
        // Things right beside the camera fade out instead of jumping away.
        const presence = alpha * clamp((z - NEAR) / 9);
        if (around === "sea") {
          seaFrom = Math.min(seaFrom, z);
          seaTo = Math.max(seaTo, z);
          if (index % 5 === 0) drawSwimmer(z, index, seconds, presence);
          drawBubble(z, index, seconds, presence);
          const isPortal = getKind(Math.max(0, at - step)) !== "sea";
          if (index % 2 === 0 || isPortal) drawHoop(z, isPortal, presence);
          continue;
        }
        if (around === "land") {
          if (index % 7 === 0) {
            const side = noise(index) < 0.5 ? -1 : 1;
            drawTurbine(side * (44 + noise(index + 0.2) * 70), z, index, seconds, alpha);
          }
          for (const side of [-1, 1]) {
            if (noise(index + side * 0.31) < 0.34) continue;
            const x = side * (21 + noise(index * 2 + side) ** 2 * 46);
            drawTree(x, z, index * 2 + side, palette, presence);
          }
          if (index % 12 === 0) drawLamp(z, palette, presence);
          continue;
        }
        const isMachine = around === "data";
        if (index % 2 === 0) {
          for (const side of [-1, 1]) {
            const seed = index * 2 + side;
            const inner = (isMachine ? 19 : 22) + noise(seed + 0.1) * (isMachine ? 1.5 : 12);
            const breadth = isMachine ? 13 : 13 + noise(seed + 0.2) * 12;
            const tallest = around === "hub" ? 92 : 44;
            const top = isMachine
              ? 26 + noise(seed + 0.3) * 12
              : 12 + noise(seed + 0.3) ** 1.6 * tallest;
            const fronts = isMachine ? racks : houses;
            // The lights of the machines never rest.
            const pick = Math.floor(noise(seed + 0.4) * 24 + (isMachine ? seconds * 7 : 0));
            const front = fronts[pick % fronts.length] ?? fronts[0];
            if (front) drawBlock(front, side, inner, breadth, top, z, 13, isMachine, presence);
          }
        }
        if (around === "hub" && index % 11 === 0) drawBridge(z, index, seconds, presence);
        if (!isMachine && index % 4 === 0) drawLamp(z, palette, presence);
      }
      if (seaTo > 0) drawTubeSeams(Math.max(NEAR, seaFrom), seaTo);

      drawRails(palette, position);
      if (!isAnswer) drawCore(ride.length + 70 - position, seconds, frame.computing);
      drawTraffic(seconds, isAnswer);

      // Signs: one before each stage, and in between how far it still is.
      const goal = isAnswer ? ride.stages[0] : ride.stages.at(-1);
      const signs = ride.stages.flatMap((stage) => {
        const start = isAnswer ? ride.length - stage.end : stage.start;
        const length = stage.end - stage.start;
        const middle = isAnswer
          ? ride.kilometres * 2 - frame.kilometres
          : ride.kilometres - frame.kilometres;
        return [
          { at: start + 95, title: stage.label, detail: stage.sign },
          {
            at: start + length * 0.5 + 60,
            title: goal?.label ?? "",
            detail: `noch ${formatNumber(Math.max(10, Math.round(middle / 10) * 10))} km`,
          },
        ];
      });
      for (const { at, title, detail } of signs.sort((a, b) => b.at - a.at)) {
        const z = at - position;
        if (z < 5 || z > VIEW * 0.8) continue;
        drawSign(z, title, detail, clamp(getHaze(z) * 1.4) * clamp((z - 9) / 16));
      }
      context.restore();

      if (frame.computing > 0) {
        const flash = Math.max(0, (frame.computing - 0.62) / 0.38) ** 2;
        context.fillStyle = `rgb(214 246 255 / ${(flash * 100).toFixed(1)}%)`;
        context.fillRect(0, 0, width, height);
      } else if (isAnswer && position < 170) {
        context.fillStyle = `rgb(214 246 255 / ${((1 - position / 170) ** 2 * 100).toFixed(1)}%)`;
        context.fillRect(0, 0, width, height);
      }
    },
  };
}
