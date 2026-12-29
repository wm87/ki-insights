import type { NoiseFrame } from "../../domain/language/contract";
import { formatDistance } from "../../lib/format";
import { QWEN4_LAYERS, type TowerPart } from "./layerTower";
import { getRadius, LOOK_BACK_MARKS, PERSON_IN_CENTIMETRES } from "./lookBackDisc";
import { isMark, LINE_DISTANCE, UNIT_IN_CENTIMETRES } from "./ringLayout";
import { TRUNK_RADIUS } from "./treeLayout";

/**
 * The pictures of the stops from 2020 on without a graphics card, and for people who want no motion.
 * Everything they show also stands beside them as text, so screen readers pass them by.
 */

const round = (value: number) => value.toFixed(1);

// ------------------------------------------------------------------------------------------- 2020

const DISC_SIDE = 360;
const DISC_MIDDLE = DISC_SIDE / 2;
/** Thinner than that a ring of text is only grey. */
const LEAST_LINE = 3;
/** In centimetres, for the scale beside the disc. */
const RULERS = [1_000, 100, 10] as const;

/** A person of real size, seen from the front. */
function Person({
  height,
  x,
  y,
}: {
  readonly height: number;
  readonly x: number;
  readonly y: number;
}) {
  return (
    <g
      className="disc-flat-person"
      transform={`translate(${round(x)} ${round(y)}) scale(${String(height)})`}
    >
      <circle cx="0" cy="-0.93" r="0.065" />
      <path d="M-0.11-0.82h0.22l0.05 0.4h-0.06l-0.03-0.22v0.22l0 0.42h-0.06l-0.01-0.4l-0.01 0.4h-0.06v-0.42v-0.22l-0.03 0.22h-0.06z" />
    </g>
  );
}

/** How far the text around the trunk reaches, to scale, for one of the four marks. */
export function DiscFlat({ mark }: { readonly mark: number }) {
  const radii = LOOK_BACK_MARKS.map(({ pieces }) => getRadius(pieces));
  const radius = radii[mark] ?? 1;
  const isLarge = radius * 2 > PERSON_IN_CENTIMETRES / 2;
  const scale = (DISC_SIDE * 0.84) / Math.max(radius * 2, isLarge ? PERSON_IN_CENTIMETRES : 0);
  const line = LINE_DISTANCE * UNIT_IN_CENTIMETRES * scale;
  const lines =
    line < LEAST_LINE
      ? []
      : Array.from({ length: Math.floor((radius * scale) / line) }, (_, at) => at * line);
  const ruler = RULERS.find((length) => length * scale < DISC_SIDE * 0.45) ?? 10;
  return (
    <svg
      aria-hidden="true"
      className="disc-flat"
      viewBox={`0 0 ${String(DISC_SIDE)} ${String(DISC_SIDE + 34)}`}
    >
      <circle
        className="disc-flat-text"
        cx={DISC_MIDDLE}
        cy={DISC_MIDDLE}
        r={round(radius * scale)}
      />
      {lines.map((inwards) => (
        <circle
          className="disc-flat-line"
          cx={DISC_MIDDLE}
          cy={DISC_MIDDLE}
          key={inwards}
          r={round(radius * scale - inwards)}
        />
      ))}
      {radii.slice(0, mark).map((smaller) => (
        <circle
          className="disc-flat-mark"
          cx={DISC_MIDDLE}
          cy={DISC_MIDDLE}
          key={smaller}
          r={round(Math.max(1.5, smaller * scale))}
        />
      ))}
      <circle
        className="disc-flat-trunk"
        cx={DISC_MIDDLE}
        cy={DISC_MIDDLE}
        r={round(Math.max(1.5, TRUNK_RADIUS * UNIT_IN_CENTIMETRES * scale))}
      />
      {isLarge && (
        <Person
          height={PERSON_IN_CENTIMETRES * scale}
          x={DISC_MIDDLE + radius * scale * 0.6}
          y={
            DISC_MIDDLE +
            Math.max(radius, PERSON_IN_CENTIMETRES / 2) * scale * (radius > 500 ? 0.62 : 1)
          }
        />
      )}
      <g className="disc-flat-ruler" transform={`translate(8 ${String(DISC_SIDE + 12)})`}>
        <path d={`M0-4v8M0 0h${round(ruler * scale)}M${round(ruler * scale)}-4v8`} />
        <text x={round(ruler * scale + 8)} y="0">
          {formatDistance(ruler / 100)}
        </text>
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------------------------------- 2026

const LAYER_STEP = 9;
const TOWER_WIDTH = 360;
const TOWER_HEIGHT = QWEN4_LAYERS.layers.length * LAYER_STEP + 40;
const getLayerY = (index: number) => TOWER_HEIGHT - 40 - index * LAYER_STEP;

interface TowerFlatProps {
  /** What is lit, `null` for everything. */
  readonly part: TowerPart | null;
  /** The chosen layer, or -1. */
  readonly layer: number;
}

/** The forty layers as bars, the lowest one first. */
export function TowerFlat({ part, layer }: TowerFlatProps) {
  const getState = (name: TowerPart) => (part === null || part === name ? "is-lit" : "is-asleep");
  return (
    <svg
      aria-hidden="true"
      className="tower-flat"
      viewBox={`0 0 ${String(TOWER_WIDTH)} ${String(TOWER_HEIGHT)}`}
    >
      {QWEN4_LAYERS.layers.map((kind, index) => (
        <g className={`tower-flat-${kind} ${getState(kind)}`} key={getLayerY(index)}>
          <rect height={LAYER_STEP - 3} rx="2" width="150" x="105" y={getLayerY(index)} />
          {kind === "look" && (
            <path
              d={`M105 ${String(getLayerY(index) + 3)}L${String(18 + index)} ${String(TOWER_HEIGHT - 6)}M255 ${String(getLayerY(index) + 3)}L${String(342 - index)} ${String(TOWER_HEIGHT - 6)}`}
            />
          )}
          {index === layer && (
            <rect
              className="tower-flat-chosen"
              height={LAYER_STEP + 1}
              rx="3"
              width="158"
              x="101"
              y={getLayerY(index) - 2}
            />
          )}
        </g>
      ))}
      <path
        className={`tower-flat-table ${getState("table")}`}
        d={`M105 ${String(getLayerY(QWEN4_LAYERS.tableAt) + 3)}L86 ${String(TOWER_HEIGHT - 6)}M105 ${String(getLayerY(QWEN4_LAYERS.tableAt) + 3)}L98 ${String(TOWER_HEIGHT - 6)}`}
      />
      <rect
        className={`tower-flat-lists ${getState("lists")}`}
        height="10"
        rx="3"
        width="166"
        x="97"
        y={getLayerY(-1) + 3}
      />
    </svg>
  );
}

// --------------------------------------------------------------------------------------- tomorrow

const CANDIDATES = 3;

/** The text with all its open places. Above each one stand the words it may become. */
export function NoiseFlat({ frame }: { readonly frame: NoiseFrame }) {
  return (
    <div aria-hidden="true" className="noise-flat">
      {frame.begin.map((word, index) => (
        <span className="noise-flat-given" data-mark={isMark(word)} key={`given ${String(index)}`}>
          {word}
        </span>
      ))}
      {frame.words.map((word, index) =>
        word === null ? (
          <span className="noise-flat-open" key={index}>
            {frame.candidates[index]?.slice(0, CANDIDATES).map(({ word: guess, share }) => (
              <span key={guess} style={{ opacity: 0.25 + 0.75 * share }}>
                {guess}
              </span>
            ))}
          </span>
        ) : (
          <span className="noise-flat-word" data-mark={isMark(word)} key={index}>
            {word}
          </span>
        ),
      )}
    </div>
  );
}
