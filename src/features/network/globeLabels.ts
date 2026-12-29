import { getCablesAt, HUBS, LAND_LINES } from "../../domain/hubs";
import { CABLES, LANDINGS } from "../../domain/network";
import { noise } from "../story/shapeGeometry";
import { createCountryLabels, type CountryLabel } from "./globeGeometry";
import type { GlobeBox, GlobeScene } from "./globeRenderer";
import { SphereCamera, toPoint } from "./sphere";

const MAX_PIXEL_RATIO = 2;
/** Names of all landing places from here on, before that only those of the chosen cable. */
const LANDINGS_ZOOM = 3.4;
/** How quickly names appear and disappear. */
const FADING = 7;

/** What somebody has chosen or points at. */
export interface Choice {
  readonly kind: "hub" | "cable";
  readonly index: number;
}

type Frame = readonly [left: number, top: number, right: number, bottom: number];
/** Never free. */
const NOWHERE: Frame = [-1, 0, 0, 0];

interface Label {
  readonly text: string;
  readonly point: Float32Array;
  /** Cables that land here. None for countries. */
  readonly cables: readonly number[];
  /** Cables and lines that end here, as indices of their strengths. */
  readonly links: readonly number[];
  readonly extent: number;
  readonly seed: number;
  /** Where the name stands at the moment: right, left, above or below. */
  side: number;
  alpha: number;
}

const createLandings = () =>
  LANDINGS.map(({ name, place }, index): Label => {
    const cables = getCablesAt(place);
    return {
      // A hub of the same name says it already.
      text: HUBS.some((hub) => hub.name === name) ? "" : name,
      point: Float32Array.from(toPoint(place)),
      cables,
      links: cables,
      extent: 0,
      seed: noise(index),
      side: 0,
      alpha: 0,
    };
  });

const createHubs = () =>
  HUBS.map(({ name, place }, index): Label => {
    const landing = LANDINGS.find((other) => other.name === name);
    const cables = landing ? getCablesAt(landing.place) : [];
    return {
      text: name,
      point: Float32Array.from(toPoint(place)),
      cables,
      links: [
        ...cables,
        ...LAND_LINES.flatMap(({ from, to }, line) =>
          from === name || to === name ? [CABLES.length + line] : [],
        ),
      ],
      extent: 0,
      seed: noise(index + 0.5),
      side: 0,
      alpha: 0,
    };
  });

const toLabel = ({ name, place, extent }: CountryLabel): Label => ({
  text: name,
  point: Float32Array.from(toPoint(place)),
  cables: [],
  links: [],
  extent,
  seed: 0,
  side: 0,
  alpha: 0,
});

export interface LabelPainter {
  readonly resize: (box: GlobeBox) => void;
  /** `elapsed` since the last picture, or 0 to finish all fading at once. */
  readonly draw: (scene: GlobeScene, chosen: Choice | null, elapsed: number) => void;
}

/** Hubs, landing places and names on a layer of their own above the globe. */
export function createLabelPainter(canvas: HTMLCanvasElement): LabelPainter | null {
  const context = canvas.getContext("2d");
  if (!context) return null;
  const camera = new SphereCamera();
  const landings = createLandings();
  const hubs = createHubs();
  let countries: Label[] | null = null;
  let box: GlobeBox = { width: 0, height: 0, radius: 0 };
  let family = "sans-serif";

  return {
    resize(next) {
      box = next;
      const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
      canvas.width = Math.round(box.width * ratio);
      canvas.height = Math.round(box.height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      family = getComputedStyle(canvas).fontFamily || family;
    },
    draw({ focus, zoom, seconds, strengths }, chosen, elapsed) {
      const { width, height } = box;
      if (width === 0) return;
      const radius = box.radius * zoom;
      const taken: Frame[] = [];
      const fade = elapsed === 0 ? 1 : 1 - Math.exp(-elapsed * FADING);
      camera.lookAt(focus);
      context.clearRect(0, 0, width, height);
      context.textBaseline = "middle";
      context.lineJoin = "round";
      context.strokeStyle = "rgb(4 12 28 / 82%)";

      const isFree = ([left, top, right, bottom]: Frame) =>
        left > 0 &&
        right < width &&
        !taken.some(
          (other) => left < other[2] && right > other[0] && top < other[3] && bottom > other[1],
        );

      /**
       * Writes a name where there is still room, or lets it disappear. With a gap it stands beside
       * the point, or else above or below it.
       */
      const write = (label: Label, x: number, y: number, isWanted: boolean, gap: number) => {
        const breadth = context.measureText(label.text).width;
        const middle = x - breadth / 2;
        const spots =
          gap > 0
            ? [
                [x + gap, y],
                [x - gap - breadth, y],
                [middle, y - gap - 6],
                [middle, y + gap + 6],
              ]
            : [[middle, y]];
        const frames = spots.map(([left = 0, line = 0]): Frame => [
          left - 3,
          line - 8,
          left + breadth + 3,
          line + 8,
        ]);
        // A name stays on its side as long as possible, so that it does not jump while turning.
        const sides = [label.side, ...frames.keys()];
        const side = isWanted ? sides.find((index) => isFree(frames[index] ?? NOWHERE)) : undefined;
        label.alpha += (Number(side !== undefined) - label.alpha) * fade;
        if (side !== undefined) label.side = side;
        if (label.alpha < 0.02) return;
        const frame = frames[label.side] ?? NOWHERE;
        if (side !== undefined) taken.push(frame);
        const [left, line] = [frame[0] + 3, frame[1] + 8];
        context.globalAlpha = label.alpha * Math.min(1, Math.max(0, camera.depth * 4 - 0.4));
        if (gap > 0) context.strokeText(label.text, left, line);
        context.fillText(label.text, left, line);
        context.globalAlpha = 1;
      };

      const find = (label: Label) => {
        camera.project(label.point, 0);
        const [x, y] = [width / 2 + camera.x * radius, height / 2 - camera.y * radius];
        const isInside = x > -20 && x < width + 20 && y > -20 && y < height + 20;
        return camera.depth > 0.04 && isInside ? { x, y } : null;
      };
      const getStrength = ({ links }: Label) =>
        Math.max(...links.map((index) => strengths[index] ?? 0));
      const growth = zoom ** 0.24;

      // Names must not cover the marker of another hub.
      const reach = growth * 6;
      for (const hub of hubs) {
        const spot = find(hub);
        if (spot) taken.push([spot.x - reach, spot.y - reach, spot.x + reach, spot.y + reach]);
      }

      // First the hubs, so that their names get the room.
      hubs.forEach((label, index) => {
        const spot = find(label);
        if (!spot) return;
        const { x, y } = spot;
        const isChosen = chosen?.kind === "hub" && chosen.index === index;
        const strength =
          label.links.length > 0 ? getStrength(label) : chosen?.kind === "cable" ? 0.2 : 1;
        const shine = Math.min(1, camera.depth * 5) * Math.min(1, 0.15 + strength * 0.85);
        const size = growth * (isChosen ? 1.35 : 1);
        const glow = context.createRadialGradient(x, y, 0, x, y, size * 15);
        glow.addColorStop(0, `rgb(150 232 255 / ${shine * 62}%)`);
        glow.addColorStop(0.45, `rgb(96 208 240 / ${shine * 20}%)`);
        glow.addColorStop(1, "rgb(96 208 240 / 0%)");
        context.fillStyle = glow;
        context.fillRect(x - size * 15, y - size * 15, size * 30, size * 30);
        // Rings go out from where the data is exchanged.
        const wave = (seconds * 0.4 + label.seed) % 1;
        context.lineWidth = 1.4;
        context.strokeStyle = `rgb(170 236 255 / ${shine * (1 - wave) ** 2 * 80}%)`;
        context.beginPath();
        context.arc(x, y, size * (5.5 + wave * 12), 0, 2 * Math.PI);
        context.stroke();
        context.lineWidth = 1.8;
        context.strokeStyle = `rgb(${isChosen ? "255 196 120" : "214 246 255"} / ${shine * 100}%)`;
        context.fillStyle = `rgb(6 22 44 / ${shine * 88}%)`;
        context.beginPath();
        context.arc(x, y, size * 5.4, 0, 2 * Math.PI);
        context.fill();
        context.stroke();
        context.fillStyle = `rgb(255 255 255 / ${shine * 100}%)`;
        context.beginPath();
        context.arc(x, y, size * 2.5, 0, 2 * Math.PI);
        context.fill();
        context.strokeStyle = "rgb(4 12 28 / 88%)";
        context.lineWidth = 4;
        context.fillStyle = "#ffffff";
        context.font = `700 13.5px ${family}`;
        write(label, x, y, strength > 0.5, size * 5.4 + 8);
      });

      const isLanding = ({ cables }: Label) =>
        chosen?.kind === "cable" && cables.includes(chosen.index);
      for (const label of [...landings].sort(
        (c, d) => Number(isLanding(d)) - Number(isLanding(c)),
      )) {
        const spot = find(label);
        if (!spot) continue;
        const { x, y } = spot;
        const strength = getStrength(label);
        const shine = Math.min(1, camera.depth * 5) * Math.min(1, strength);
        context.fillStyle = `rgb(190 226 240 / ${shine * 90}%)`;
        context.beginPath();
        context.arc(x, y, growth * (isLanding(label) ? 2.6 : 1.6), 0, 2 * Math.PI);
        context.fill();
        context.strokeStyle = "rgb(4 12 28 / 82%)";
        context.lineWidth = 3.5;
        context.fillStyle = isLanding(label) ? "#ffffff" : "#b7d2e2";
        context.font = `500 11.5px ${family}`;
        const isWanted =
          label.text !== "" && strength > 0.5 && (zoom >= LANDINGS_ZOOM || isLanding(label));
        write(label, x, y, isWanted, 8);
      }

      if (zoom < 1.3) return;
      countries ??= createCountryLabels().map(toLabel);
      context.font = `600 11.5px ${family}`;
      context.fillStyle = "rgb(176 214 232 / 78%)";
      for (const label of countries) {
        camera.project(label.point, 0);
        if (camera.depth < 0.15) continue;
        const [x, y] = [width / 2 + camera.x * radius, height / 2 - camera.y * radius];
        if (x < 0 || x > width || y < 0 || y > height) continue;
        // Only where the name fits into the country.
        const isWanted = label.extent * radius > context.measureText(label.text).width * 1.05;
        write(label, x, y, isWanted, 0);
      }
    },
  };
}
