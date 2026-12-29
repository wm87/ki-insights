import type { Mood } from "./lessons";
import { SCREEN_COLUMNS, SCREEN_ROWS } from "./screen";

export const FACE_SIZE = { width: 512, height: 320 } as const;
export const SCREEN_SIZE = { width: 384, height: 252 } as const;

const COOL = "#5fdcff";
const PALE = "#c8f5ff";
const WARM = "#ffa04a";
const BLUSH = "#ff7d6a";
/** Middle of the eyes and of the mouth on the visor. */
const EYES = { left: 154, right: 358, y: 142 } as const;
const MOUTH = { x: 256, y: 240 } as const;
const BLINK_SECONDS = 4.6;
/** Largest shift of the eyes when they follow the pointer. */
const GAZE = { x: 24, y: 15 } as const;

export interface Gaze {
  readonly x: number;
  readonly y: number;
}

type Painter = CanvasRenderingContext2D;
type EyeKind = "open" | "wide" | "happy" | "closed" | "focused";

const EYE_KINDS: Partial<Record<Mood, EyeKind>> = {
  wave: "happy",
  laugh: "happy",
  dance: "happy",
  sleep: "closed",
  see: "wide",
  compute: "focused",
  paint: "focused",
};

/** 1 while the eyes are open, near 0 in the moment of a blink. */
export function getBlink(seconds: number): number {
  const share = seconds % BLINK_SECONDS;
  return Math.min(1, 0.06 + Math.abs(share - 0.12) / 0.11);
}

function light(painter: Painter, color: string, blur: number): void {
  painter.fillStyle = color;
  painter.strokeStyle = color;
  painter.shadowColor = color;
  painter.shadowBlur = blur;
}

function drawEye(painter: Painter, kind: EyeKind, x: number, y: number, blink: number): void {
  if (kind === "happy" || kind === "closed") {
    light(painter, COOL, 20);
    painter.lineWidth = 17;
    painter.beginPath();
    if (kind === "happy") painter.arc(x, y + 24, 42, Math.PI * 1.12, Math.PI * 1.88);
    else painter.arc(x, y - 34, 50, Math.PI * 0.26, Math.PI * 0.74);
    painter.stroke();
    return;
  }
  const [width, height] = { open: [74, 104], wide: [92, 118], focused: [84, 62] }[kind] as [
    number,
    number,
  ];
  const tall = Math.max(9, height * blink);
  light(painter, COOL, 26);
  painter.beginPath();
  painter.roundRect(x - width / 2, y - tall / 2, width, tall, Math.min(width, tall) * 0.46);
  painter.fill();
  painter.shadowBlur = 0;
  if (blink < 0.6) return;
  // A darker ring and a spark make it look round.
  painter.fillStyle = "#0b6f97";
  painter.beginPath();
  painter.ellipse(x, y + 5, width * 0.27, tall * 0.29, 0, 0, 2 * Math.PI);
  painter.fill();
  painter.fillStyle = "#ffffff";
  painter.beginPath();
  painter.ellipse(x + width * 0.17, y - tall * 0.2, 10, 12, 0, 0, 2 * Math.PI);
  painter.fill();
}

function drawMouth(painter: Painter, mood: Mood, seconds: number, x: number, y: number): void {
  light(painter, COOL, 18);
  painter.lineWidth = 12;
  painter.beginPath();
  if (mood === "speak" || mood === "laugh" || mood === "wave") {
    // Loud and quiet syllables instead of an even up and down.
    const voice = Math.abs(Math.sin(seconds * 9.5) * 0.6 + Math.sin(seconds * 15.7) * 0.4);
    const open = mood === "wave" ? 26 : mood === "laugh" ? 24 + 14 * voice : 7 + 32 * voice;
    painter.moveTo(x - 44, y - 12);
    painter.quadraticCurveTo(x, y - 4, x + 44, y - 12);
    painter.bezierCurveTo(x + 40, y + open * 1.2, x - 40, y + open * 1.2, x - 44, y - 12);
    painter.fill();
  } else if (mood === "see") {
    painter.arc(x, y, 13, 0, 2 * Math.PI);
    painter.stroke();
  } else if (mood === "compute" || mood === "paint" || mood === "think") {
    painter.moveTo(x - 24, y + 2);
    painter.lineTo(x + 24, mood === "think" ? y - 7 : y + 2);
    painter.stroke();
  } else {
    const wide = mood === "sleep" ? 15 : 40;
    painter.moveTo(x - wide, y - 6);
    painter.quadraticCurveTo(x, y + (mood === "sleep" ? 6 : 24), x + wide, y - 6);
    painter.stroke();
  }
}

/** The face behind the visor. */
export function drawFace(
  painter: Painter,
  mood: Mood,
  seconds: number,
  gaze: Gaze,
  isStill: boolean,
): void {
  const { width, height } = FACE_SIZE;
  painter.shadowBlur = 0;
  painter.fillStyle = "#000000";
  painter.fillRect(0, 0, width, height);
  painter.lineCap = "round";
  const [dx, dy] = [gaze.x * GAZE.x, gaze.y * GAZE.y];
  const kind = EYE_KINDS[mood] ?? "open";
  const blink = isStill ? 1 : getBlink(seconds);
  // While thinking the robot looks up and away.
  const [lookX, lookY] = mood === "think" ? [20, -16] : [dx, dy];
  drawEye(painter, kind, EYES.left + lookX, EYES.y + lookY, blink);
  drawEye(painter, kind, EYES.right + lookX, EYES.y + lookY, blink);
  if (mood === "laugh" || mood === "wave" || mood === "dance" || mood === "feel") {
    light(painter, BLUSH, 24);
    for (const x of [EYES.left - 46, EYES.right + 46]) {
      painter.beginPath();
      painter.ellipse(x + dx * 0.5, 212 + dy * 0.5, 25, 12, 0, 0, 2 * Math.PI);
      painter.fill();
    }
  }
  drawMouth(painter, mood, seconds, MOUTH.x + dx * 0.6, MOUTH.y + dy * 0.6);
  if (mood !== "see") return;
  // A beam runs across the visor, like in a scanner.
  const line = ((Math.sin(seconds * 2.2) + 1) / 2) * width;
  const beam = painter.createLinearGradient(line - 60, 0, line + 60, 0);
  beam.addColorStop(0, "rgb(95 220 255 / 0%)");
  beam.addColorStop(0.5, "rgb(200 245 255 / 55%)");
  beam.addColorStop(1, "rgb(95 220 255 / 0%)");
  painter.shadowBlur = 0;
  painter.fillStyle = beam;
  painter.fillRect(line - 60, 0, 120, height);
}

function drawBars(painter: Painter, seconds: number, isParty: boolean): void {
  const count = 11;
  for (let index = 0; index < count; index += 1) {
    const level =
      0.5 +
      0.28 * Math.sin(seconds * (isParty ? 8 : 3.1) + index * 1.9) +
      0.2 * Math.sin(seconds * (isParty ? 13 : 5.3) + index * 0.8);
    const tall = 26 + level * 150;
    painter.fillStyle = isParty && index % 2 === 0 ? WARM : COOL;
    painter.beginPath();
    painter.roundRect(34 + index * 29.5, 214 - tall, 19, tall, 7);
    painter.fill();
  }
}

/** A line across the screen. `getHeight` takes a share of the width. */
function drawCurve(painter: Painter, color: string, getHeight: (share: number) => number): void {
  light(painter, color, 14);
  painter.lineWidth = 9;
  painter.lineJoin = "round";
  painter.beginPath();
  for (let x = 16; x <= SCREEN_SIZE.width - 16; x += 4) {
    painter.lineTo(x, 126 - getHeight(x / SCREEN_SIZE.width));
  }
  painter.stroke();
}

function write(painter: Painter, text: string, size: number, color: string, y = 128): void {
  light(painter, color, 16);
  painter.font = `800 ${size}px "Manrope Variable", system-ui, sans-serif`;
  painter.textAlign = "center";
  painter.textBaseline = "middle";
  painter.fillText(text, SCREEN_SIZE.width / 2, y);
}

/** The screen on the belly shows what the robot is busy with. */
export function drawScreen(
  painter: Painter,
  mood: Mood,
  seconds: number,
  picture: readonly string[] | null,
): void {
  const { width, height } = SCREEN_SIZE;
  painter.shadowBlur = 0;
  painter.fillStyle = "#02060c";
  painter.fillRect(0, 0, width, height);
  if (picture) {
    const [cellWidth, cellHeight] = [width / SCREEN_COLUMNS, height / SCREEN_ROWS];
    picture.forEach((color, index) => {
      painter.fillStyle = color;
      painter.fillRect(
        (index % SCREEN_COLUMNS) * cellWidth,
        Math.floor(index / SCREEN_COLUMNS) * cellHeight,
        cellWidth + 1,
        cellHeight + 1,
      );
    });
    return;
  }
  switch (mood) {
    case "wave":
      write(painter, "Hallo!", 92, PALE);
      break;
    case "laugh":
      write(painter, "Ha ha!", 84 + 6 * Math.sin(seconds * 15), WARM);
      break;
    case "sleep": {
      // Charging.
      const level = (seconds * 0.35) % 1;
      light(painter, COOL, 10);
      painter.lineWidth = 8;
      painter.beginPath();
      painter.roundRect(98, 78, 176, 96, 18);
      painter.stroke();
      painter.fillRect(284, 108, 12, 36);
      painter.fillRect(114, 94, 144 * level, 64);
      break;
    }
    case "think":
      for (let index = 0; index < 3; index += 1) {
        const level = Math.max(0, Math.sin(seconds * 5 - index * 0.9));
        light(painter, PALE, 18);
        painter.beginPath();
        painter.arc(112 + index * 80, 130 - level * 26, 21, 0, 2 * Math.PI);
        painter.fill();
      }
      break;
    case "hear":
    case "speak":
      drawCurve(
        painter,
        COOL,
        (share) =>
          Math.sin(share * 34 + seconds * 13) *
          Math.sin(share * Math.PI) *
          (34 + 44 * Math.abs(Math.sin(seconds * 3.3 + share * 5))),
      );
      break;
    case "feel":
      drawCurve(painter, BLUSH, (share) => {
        const beat = (share * 2 + 4 - ((seconds * 0.9) % 1)) % 1;
        return (
          84 * Math.exp(-(((beat - 0.5) / 0.03) ** 2)) -
          40 * Math.exp(-(((beat - 0.58) / 0.03) ** 2))
        );
      });
      break;
    case "compute":
      painter.font = '700 31px "DM Sans Variable", system-ui, monospace';
      painter.textAlign = "center";
      painter.textBaseline = "middle";
      for (let row = 0; row < 6; row += 1) {
        for (let column = 0; column < 8; column += 1) {
          const tick = Math.floor(seconds * 14 + column * 3.7 + row * 1.3);
          const digit = Math.floor(Math.abs(Math.sin(tick * 12.9898 + row * 78.2 + column)) * 97);
          painter.fillStyle = (row + column + tick) % 7 === 0 ? WARM : "#38b6dc";
          painter.fillText(String(digit), 30 + column * 46.5, 24 + row * 41);
        }
      }
      break;
    case "act":
      for (let index = 0; index < 3; index += 1) {
        const isDone = (seconds * 0.8) % 4 > index + 0.6;
        const y = 60 + index * 66;
        light(painter, isDone ? WARM : "#2b8fb0", 8);
        painter.lineWidth = 7;
        painter.beginPath();
        painter.roundRect(48, y - 20, 40, 40, 10);
        painter.stroke();
        painter.fillRect(112, y - 8, 200 - index * 34, 16);
        if (!isDone) continue;
        painter.beginPath();
        painter.moveTo(57, y);
        painter.lineTo(66, y + 10);
        painter.lineTo(82, y - 11);
        painter.stroke();
      }
      break;
    case "idle":
    case "dance":
    case "turn":
    case "paint":
    case "see":
      drawBars(painter, seconds, mood === "dance");
  }
}

/**
 * What is printed on the shell: red the heart, blue the glow around it, green the ink. The picture
 * covers 1.8 units in both directions around the middle of the body.
 */
export function drawPrint(painter: Painter, size: number): void {
  const unit = size / 1.8;
  const at = (x: number, y: number): [number, number] => [size / 2 + x * unit, size / 2 - y * unit];
  painter.fillStyle = "#000000";
  painter.fillRect(0, 0, size, size);
  painter.globalCompositeOperation = "lighter";
  const [x, y] = at(-0.44, 0.56);
  const glow = painter.createRadialGradient(x, y, 0, x, y, unit * 0.22);
  glow.addColorStop(0, "#0000ff");
  glow.addColorStop(1, "#000000");
  painter.fillStyle = glow;
  painter.fillRect(0, 0, size, size);
  const s = unit * 0.0145;
  painter.fillStyle = "#ff0000";
  painter.beginPath();
  painter.moveTo(x, y + 6 * s);
  painter.bezierCurveTo(x - 9 * s, y - 1 * s, x - 5.5 * s, y - 8 * s, x, y - 3.4 * s);
  painter.bezierCurveTo(x + 5.5 * s, y - 8 * s, x + 9 * s, y - 1 * s, x, y + 6 * s);
  painter.fill();
  painter.fillStyle = "#00ff00";
  painter.textBaseline = "middle";
  painter.textAlign = "center";
  painter.font = `800 ${unit * 0.115}px "Manrope Variable", system-ui, sans-serif`;
  painter.fillText("MILLI", ...at(0.38, 0.56));
  painter.globalCompositeOperation = "source-over";
}
