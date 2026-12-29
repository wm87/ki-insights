import { TrialGuide } from "../TrialGuide";
import { RotateCcw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Place } from "../../../domain/learning/places";
import type { Vector } from "../../../lib/matrix";
import type { PointerHandler, SceneStage } from "../../../stage/scene";
import { Exhibit } from "../../../ui/Exhibit";
import type { Sight } from "../../../universe/layer";
import { LEARN_STOPS, type LearnExhibitProps } from "../exhibitProps";
import { drawFlatEarth, PLACE_SIZE, type EarthFilm } from "./earthFlat";
import {
  describeEnd,
  describeFound,
  describeGiven,
  describeMiss,
  describeNear,
  describePlace,
  describePull,
  describeStep,
  EARTH_SOURCES,
  EARTH_TEXTS,
  listDetails,
} from "./earthTexts";
import {
  getEarthSession,
  useEarth,
  useLookAt,
  type EarthSession,
  type EarthState,
} from "./useEarth";

/** CSS pixels around a light that still belong to it, and around Berlin for a hand. */
const REACH = 14;
const GRIP = 26;
/** What a hand has to move Berlin before it counts, in radii of the Earth. */
const LEAST_PULL = 0.12;
/** A held place floats a little above the ground. */
const HELD_HEIGHT = 1.04;
const BERLIN = 0;
/** Steps of the four finished pictures. */
const STILLS = [0, 60, 160, 1_000] as const;
const TURN_STEP = Math.PI / 6;

// The learning starts together with the code, not only with the first picture.
getEarthSession();

const readPlace = ({ places }: EarthFilm, place: number): Vector => [
  places[place * PLACE_SIZE] ?? 0,
  places[place * PLACE_SIZE + 1] ?? 0,
  places[place * PLACE_SIZE + 2] ?? 0,
];

/** Whether the ball stands between the camera and a place. Without a ball nothing is hidden. */
function isBehind({ body }: EarthFilm, { eye }: Sight, place: Vector): boolean {
  if (body < 0.5) return false;
  const size = place[0] * eye[0] + place[1] * eye[1] + place[2] * eye[2];
  return size < 0.92;
}

/** The light that a pointer means, or -1. */
function findPlace(film: EarthFilm, sight: Sight, x: number, y: number): number {
  let nearest = -1;
  let shortest = REACH;
  for (let place = 0; place < film.count; place += 1) {
    const position = readPlace(film, place);
    const seen = sight.project(position);
    if (!seen) continue;
    const way = Math.hypot(seen.x - x, seen.y - y);
    if (way >= shortest || isBehind(film, sight, position)) continue;
    [nearest, shortest] = [place, way];
  }
  return nearest;
}

/**
 * The place on the ball under a hand. Beside the ball the way goes on over the edge and back on the
 * far side, so Berlin can be drawn to every place without turning the Earth.
 */
function findSpot({ eye, rays, width, height }: Sight, x: number, y: number): Vector {
  const [across, upwards] = [(x / width) * 2 - 1, 1 - (y / height) * 2];
  const ray = [0, 1, 2].map(
    (axis) => (rays[axis] ?? 0) * across + (rays[3 + axis] ?? 0) * upwards + (rays[6 + axis] ?? 0),
  );
  const length = Math.hypot(...ray);
  const [dx = 0, dy = 0, dz = 0] = ray.map((value) => value / length);
  const middle = -(eye[0] * dx + eye[1] * dy + eye[2] * dz);
  const near: Vector = [eye[0] + dx * middle, eye[1] + dy * middle, eye[2] + dz * middle];
  const miss = Math.hypot(...near) || 1e-6;
  const aside = miss <= 1 ? miss : Math.max(0, 2 - miss);
  const depth = Math.sqrt(1 - aside * aside) * (miss <= 1 ? -1 : 1);
  const scale = (HELD_HEIGHT * aside) / miss;
  return [
    near[0] * scale + dx * depth * HELD_HEIGHT,
    near[1] * scale + dy * depth * HELD_HEIGHT,
    near[2] * scale + dz * depth * HELD_HEIGHT,
  ];
}

interface LabelsProps {
  readonly stage: SceneStage;
  readonly earth: EarthSession;
  readonly chosen: number;
  readonly canPull: boolean;
  readonly isPulling: boolean;
  /** Stands where the globe may be, see `fitEarth`. */
  readonly placeRef: RefObject<HTMLDivElement | null>;
}

/** Names on the picture. They follow the Earth, so they are moved past React with every picture. */
function Labels({ stage, earth, chosen, canPull, isPulling, placeRef }: LabelsProps) {
  const berlinRef = useRef<HTMLSpanElement>(null);
  const chosenRef = useRef<HTMLDivElement>(null);
  const place = earth.places[chosen];
  const error = earth.film.moment?.errors[chosen] ?? 0;

  useEffect(() => {
    let request = 0;
    const move = (element: HTMLElement | null, index: number) => {
      if (!element) return;
      const sight = stage.getSight();
      const position = readPlace(earth.film, index);
      const seen = sight.project(position);
      // On its way Berlin is never lost, not even on the far side.
      const isHidden = !seen || (!isPulling && isBehind(earth.film, sight, position));
      element.style.opacity = isHidden ? "0" : "1";
      if (seen) element.style.translate = `${Math.round(seen.x)}px ${Math.round(seen.y)}px`;
    };
    const follow = () => {
      move(berlinRef.current, BERLIN);
      move(chosenRef.current, chosen);
      request = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      cancelAnimationFrame(request);
    };
  }, [stage, earth, chosen, isPulling]);

  return (
    <div aria-hidden className="earth-labels">
      <div className="earth-place" ref={placeRef} />
      {(isPulling || (canPull && chosen !== BERLIN)) && (
        <span className="earth-berlin" ref={berlinRef}>
          Berlin
        </span>
      )}
      {place && (
        <div className="tooltip earth-label" ref={chosenRef}>
          <strong>{place.name ?? describePlace(place.longitude, place.latitude)}</strong>
          <span>{describeMiss(error)}</span>
        </div>
      )}
    </div>
  );
}

interface FlatEarthProps {
  readonly film: EarthFilm;
  readonly places: readonly Place[];
  readonly azimuth: number;
  /** The chosen place, or -1. */
  readonly marked?: number;
  /** `true` lets the film run in this picture, because there is no stage to do it. */
  readonly isPlaying?: boolean;
  readonly isCalm?: boolean;
  readonly label?: string;
}

/** The Earth without a graphics card. */
function FlatEarth({
  film,
  places,
  azimuth,
  marked = -1,
  isPlaying = false,
  isCalm = false,
  label,
}: FlatEarthProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lookRef = useRef({ azimuth, marked });
  useEffect(() => {
    lookRef.current = { azimuth, marked };
  }, [azimuth, marked]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return undefined;
    let request = 0;
    let last = performance.now();
    let shown = "";
    const draw = (now: number) => {
      request = requestAnimationFrame(draw);
      const { clientWidth: width, clientHeight: height } = canvas;
      // Hidden while a stage is there or still on its way. Then the time belongs to the stage.
      if (width === 0 || height === 0) return;
      if (isPlaying && isCalm) film.settle();
      else if (isPlaying) film.advance(Math.min(0.1, (now - last) / 1000));
      last = now;
      const ratio = Math.min(2, window.devicePixelRatio);
      const look = lookRef.current;
      const picture = [width, height, ratio, look.azimuth, look.marked, film.step].join();
      if (picture === shown && !film.isMoving) return;
      shown = picture;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const view = { width, height, elevation: 0.38, ...look };
      drawFlatEarth(context, film, places, view);
    };
    request = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(request);
    };
  }, [film, places, isPlaying, isCalm]);

  return (
    <div
      className="earth-flat"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}

/** Four finished pictures of one training, for people who want no motion. */
function Stills({ earth }: { readonly earth: EarthSession }) {
  const [films] = useState(() => STILLS.map((step) => earth.film.copyAt(step)));
  return (
    <ol aria-label={EARTH_TEXTS.stills} className="earth-stills">
      {films.map((film, index) => (
        <li key={STILLS[index]}>
          <FlatEarth azimuth={Math.PI / 12} film={film} places={earth.places} />
          <span>{`Runde ${STILLS[index] === 1_000 ? "1.000" : String(STILLS[index])}`}</span>
        </li>
      ))}
    </ol>
  );
}

/** What the machine got and what it has made of it. */
function Story({ state: { brief, experiment, pull, result } }: { readonly state: EarthState }) {
  if (!brief) return null;
  const given = <p className="earth-given">{describeGiven(brief)}</p>;
  if (!result) {
    return (
      <>
        {given}
        <p className="exhibit-note">{EARTH_TEXTS.threads}</p>
      </>
    );
  }
  if (pull) return <p>{describePull(pull.before, pull.steps, pull.after)}</p>;
  const { beginsNear, kind, perPlace } = experiment;
  if (kind === "flat") return <p>{EARTH_TEXTS.flatResult}</p>;
  if (perPlace === 10 && !beginsNear && !result.isGood) return <p>{EARTH_TEXTS.fewResult}</p>;
  if (!result.isGood) return <p>{EARTH_TEXTS.failed}</p>;
  if (beginsNear) return <p>{describeNear(result.mean)}</p>;
  return (
    <>
      {given}
      <p className="earth-found">{describeFound(result.median)}</p>
      <p className="exhibit-note">
        {result.isMirrored ? EARTH_TEXTS.mirrored : EARTH_TEXTS.bridge}
      </p>
    </>
  );
}

/** Lets a hand point at places, and take Berlin away. */
function usePointing(stage: SceneStage | null, earth: EarthSession) {
  const [pointed, setPointed] = useState(-1);
  const [picked, setPicked] = useState(-1);

  useEffect(() => {
    if (!stage) return undefined;
    let held: Vector | null = null;
    let start: Vector | null = null;
    const isOnBerlin = (sight: Sight, x: number, y: number) => {
      const position = readPlace(earth.film, BERLIN);
      const seen = sight.project(position);
      if (!seen || isBehind(earth.film, sight, position)) return false;
      return Math.hypot(seen.x - x, seen.y - y) < GRIP;
    };
    const handle: PointerHandler = ({ kind, x, y }, sight) => {
      switch (kind) {
        case "hover":
          setPointed(findPlace(earth.film, sight, x, y));
          return false;
        case "leave":
          setPointed(-1);
          return false;
        case "press":
          if (!earth.canPull || !isOnBerlin(sight, x, y)) return false;
          start = readPlace(earth.film, BERLIN);
          return true;
        case "drag":
          if (!start) return false;
          setPointed(-1);
          held = findSpot(sight, x, y);
          earth.hold(held);
          return true;
        case "release":
          if (held && start) {
            const way = Math.hypot(held[0] - start[0], held[1] - start[1], held[2] - start[2]);
            if (way < LEAST_PULL) earth.letGo();
            else earth.release(held);
          }
          [held, start] = [null, null];
          return false;
        case "tap":
          setPicked(findPlace(earth.film, sight, x, y));
          return false;
      }
    };
    stage.setPointerHandler(handle);
    return () => {
      stage.setPointerHandler(null);
      if (held) earth.letGo();
    };
  }, [stage, earth]);

  return { chosen: pointed >= 0 ? pointed : picked, picked, pick: setPicked };
}

const STANDARD = { kind: "globe", perPlace: 40, beginsNear: false } as const;

/** The opening: a machine finds the globe from distances alone. */
export default function EarthExhibit({
  stage,
  isCalm,
  change,
  onSettled,
  goTo,
}: LearnExhibitProps) {
  const placeRef = useRef<HTMLDivElement>(null);
  const { session: earth, state, scene } = useEarth(stage, { isCalm, change, placeRef });
  const { chosen, picked, pick } = usePointing(stage, earth);
  const lookAt = useLookAt(stage);
  const [azimuth, setAzimuth] = useState(Math.PI / 12);
  const { brief, experiment, isOpening, isPulling, median, result, step } = state;
  const isFlat = experiment.kind === "flat";
  const isFew = experiment.perPlace === 10;
  const canPull = earth.canPull;
  const marked = isPulling ? -1 : chosen;

  useEffect(() => {
    if (!isOpening) onSettled();
  }, [isOpening, onSettled]);

  useEffect(() => {
    scene?.mark(marked);
    stage?.wake();
  }, [stage, scene, marked]);

  const turn = (direction: 1 | -1) => () => {
    setAzimuth((before) => before + direction * TURN_STEP);
    const [x, , z] = stage?.getSight().forward ?? [0, 0, -1];
    stage?.fly({ azimuth: Math.atan2(-x, -z) + direction * TURN_STEP });
  };
  const choosePlace = useCallback(
    (index: number) => {
      pick(index);
      const place = earth.places[index];
      if (place) lookAt(place);
      if (place) setAzimuth((place.longitude * Math.PI) / 180);
    },
    [earth, lookAt, pick],
  );

  const place = earth.places[picked];
  const getStatus = () => {
    if (!brief || (!result && median === 0)) return EARTH_TEXTS.waiting;
    if (!result) return describeStep(step, brief.last, median);
    if (place?.name && !isPulling) {
      return `${place.name} ${describeMiss(earth.film.moment?.errors[picked] ?? 0)}.`;
    }
    const end = describeEnd(result.seconds);
    // Only on a stage there is something to take hold of.
    return canPull && stage ? `${end} ${EARTH_TEXTS.pullHint}` : end;
  };

  const flatPicture = (
    <div className="earth-picture">
      <FlatEarth
        azimuth={azimuth}
        film={earth.film}
        isCalm={isCalm}
        isPlaying
        label={result?.isGood ? describeFound(result.median) : EARTH_TEXTS.waiting}
        marked={picked}
        places={earth.places}
      />
    </div>
  );
  const stills = isCalm && result && <Stills earth={earth} key={result.median} />;

  return (
    <>
      <Exhibit
        actions={
          <>
            {!isOpening && (
              <>
                <label className="field earth-choice">
                  <span>{EARTH_TEXTS.placeLabel}</span>
                  <select
                    onChange={({ target }) => {
                      choosePlace(Number(target.value));
                    }}
                    value={place?.name ? picked : -1}
                  >
                    <option value={-1}>{EARTH_TEXTS.noPlace}</option>
                    {earth.places.map(({ name }, index) =>
                      name ? (
                        <option key={name} value={index}>
                          {name}
                        </option>
                      ) : null,
                    )}
                  </select>
                </label>
                <button
                  className="button"
                  disabled={!canPull}
                  onClick={() => {
                    earth.carryBerlin();
                  }}
                  type="button"
                >
                  {EARTH_TEXTS.pullButton}
                </button>
                <button
                  aria-pressed={isFlat}
                  className="button"
                  onClick={() => {
                    earth.learn(isFlat ? STANDARD : { ...STANDARD, kind: "flat" });
                  }}
                  type="button"
                >
                  {EARTH_TEXTS.flatButton}
                </button>
                <button
                  aria-pressed={isFew && !experiment.beginsNear}
                  className="button"
                  onClick={() => {
                    const isOn = isFew && !experiment.beginsNear;
                    earth.learn(isOn ? STANDARD : { ...STANDARD, perPlace: 10 });
                  }}
                  type="button"
                >
                  {EARTH_TEXTS.fewButton}
                </button>
                {isFew && (
                  <button
                    aria-pressed={experiment.beginsNear}
                    className="button"
                    onClick={() => {
                      earth.learn({ beginsNear: !experiment.beginsNear });
                    }}
                    type="button"
                  >
                    {EARTH_TEXTS.nearButton}
                  </button>
                )}
                <button
                  className="button"
                  onClick={() => {
                    earth.learn({ ...STANDARD, seed: Math.floor(Math.random() * 1e9) });
                  }}
                  type="button"
                >
                  {EARTH_TEXTS.againButton}
                </button>
              </>
            )}
            <div className="earth-turn" data-calm={isCalm}>
              <button className="button" onClick={turn(-1)} type="button">
                <RotateCw aria-hidden size={18} />
                {EARTH_TEXTS.turnLeft}
              </button>
              <button className="button" onClick={turn(1)} type="button">
                <RotateCcw aria-hidden size={18} />
                {EARTH_TEXTS.turnRight}
              </button>
            </div>
          </>
        }
        {...(brief && {
          details: {
            title: "Die Erde aus Entfernungen",
            children: (
              <>
                {listDetails(brief, result?.seconds ?? null).map((text) => (
                  <p key={text}>{text}</p>
                ))}
                <h4>Quellen</h4>
                <ul>
                  {EARTH_SOURCES.map(({ label, url }) => (
                    <li key={url}>
                      <a href={url} rel="noreferrer" target="_blank">
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ),
          },
        })}
        id="earth"
        next={{
          label: EARTH_TEXTS.next,
          onClick: () => {
            goTo("net");
          },
        }}
        picture={
          <>
            {stills}
            {!stage && flatPicture}
          </>
        }
        status={getStatus()}
        stops={{
          label: "Neuronale Netze",
          items: LEARN_STOPS,
          current: "earth",
          onChoose: (id) => {
            const stop = LEARN_STOPS.find((item) => item.id === id);
            if (stop) goTo(stop.id);
          },
        }}
        title={EARTH_TEXTS.heading}
      >
        <p>{EARTH_TEXTS.text}</p>
        <TrialGuide id="earth" />
        <Story state={state} />
      </Exhibit>
      {stage && (
        <Labels
          canPull={canPull}
          chosen={marked}
          earth={earth}
          isPulling={isPulling}
          placeRef={placeRef}
          stage={stage}
        />
      )}
    </>
  );
}
