import { RotateCcw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findField, getSea, measureShortest } from "../../../domain/learning/fleet";
import { CANAL, GOAL, PORTS } from "../../../domain/learning/seaMap";
import { toDirection } from "../../../domain/learning/places";
import { formatNumber } from "../../../lib/format";
import type { Vector } from "../../../lib/matrix";
import type { PointerHandler, SceneStage } from "../../../stage/scene";
import { Exhibit } from "../../../ui/Exhibit";
import type { Sight } from "../../../universe/layer";
import { LEARN_STOPS, type LearnExhibitProps } from "../exhibitProps";
import { drawFlatFleet, type FleetFilm } from "./fleetFlat";
import {
  describeArrival,
  describeLabel,
  describeLed,
  describeProgress,
  describeRoute,
  describeWaiting,
  FLEET_SOURCES,
  FLEET_TEXTS,
  listDetails,
} from "./fleetTexts";
import {
  getFieldSpot,
  getFleetSession,
  useFleet,
  type FleetSession,
  type FleetState,
} from "./useFleet";

const TURN_STEP = Math.PI / 6;
const DEGREE = Math.PI / 180;
const ELEVATION = 0.22;

// The learning starts together with the code, not only with the first picture.
getFleetSession();

/** The field under a pointer, or -1 beside the ball and on land. */
function findPointed({ eye, rays, width, height }: Sight, x: number, y: number): number {
  const [across, upwards] = [(x / width) * 2 - 1, 1 - (y / height) * 2];
  const ray = [0, 1, 2].map(
    (axis) => (rays[axis] ?? 0) * across + (rays[3 + axis] ?? 0) * upwards + (rays[6 + axis] ?? 0),
  );
  const length = Math.hypot(...ray);
  const [dx = 0, dy = 0, dz = 0] = ray.map((value) => value / length);
  const middle = -(eye[0] * dx + eye[1] * dy + eye[2] * dz);
  const deep = 1 - (eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - middle ** 2);
  if (deep < 0 || middle < 0) return -1;
  const way = middle - Math.sqrt(deep);
  const [px, py, pz] = [eye[0] + dx * way, eye[1] + dy * way, eye[2] + dz * way];
  return findField([Math.atan2(px, pz) / DEGREE, Math.atan2(py, Math.hypot(px, pz)) / DEGREE]);
}

const isInFront = ({ eye }: Sight, [x, y, z]: Vector) => x * eye[0] + y * eye[1] + z * eye[2] > 1;

const toPlace = (field: number): Vector => {
  const { longitude, latitude } = getFieldSpot(field);
  return toDirection(longitude, latitude);
};

interface LabelsProps {
  readonly stage: SceneStage;
  readonly film: FleetFilm;
  readonly chosen: number;
  readonly hasCanal: boolean;
}

/** Names on the picture. They follow the ball, so they are moved past React with every picture. */
function Labels({ stage, film, chosen, hasCanal }: LabelsProps) {
  const goalRef = useRef<HTMLSpanElement>(null);
  const canalRef = useRef<HTMLSpanElement>(null);
  const chosenRef = useRef<HTMLDivElement>(null);
  const lengthRef = useRef<HTMLElement>(null);
  const port = PORTS.find(({ place }) => findField(place) === chosen);

  useEffect(() => {
    let request = 0;
    const [goal, canal] = [GOAL, CANAL[2] ?? GOAL].map((spot) => toDirection(...spot)) as [
      Vector,
      Vector,
    ];
    const place = chosen >= 0 ? toPlace(chosen) : null;
    const move = (element: HTMLElement | null, position: Vector | null) => {
      if (!element || !position) return;
      const sight = stage.getSight();
      const seen = sight.project(position);
      element.style.opacity = seen && isInFront(sight, position) ? "1" : "0";
      if (seen) element.style.translate = `${Math.round(seen.x)}px ${Math.round(seen.y)}px`;
    };
    const follow = () => {
      move(goalRef.current, goal);
      move(canalRef.current, canal);
      move(chosenRef.current, place);
      const way = film.findWay(chosen);
      if (lengthRef.current) {
        lengthRef.current.textContent = way ? describeLabel(way.kilometres) : FLEET_TEXTS.noWay;
      }
      request = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      cancelAnimationFrame(request);
    };
  }, [stage, film, chosen]);

  return (
    <div aria-hidden className="fleet-labels">
      <span className="fleet-name" ref={goalRef}>
        Hamburg
      </span>
      {hasCanal && (
        <span className="fleet-name fleet-canal" ref={canalRef}>
          Suezkanal
        </span>
      )}
      {chosen >= 0 && (
        <div className="tooltip fleet-label" ref={chosenRef}>
          {port && <strong>{port.name}</strong>}
          <span ref={lengthRef} />
        </div>
      )}
    </div>
  );
}

interface FlatFleetProps {
  readonly film: FleetFilm;
  readonly azimuth: number;
  /** `true` lets the film run in this picture, because there is no stage to do it. */
  readonly isPlaying?: boolean;
  readonly isCalm?: boolean;
  readonly label?: string;
}

/** The ball without a graphics card. */
function FlatFleet({ film, azimuth, isPlaying = false, isCalm = false, label }: FlatFleetProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const azimuthRef = useRef(azimuth);
  useEffect(() => {
    azimuthRef.current = azimuth;
  }, [azimuth]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return undefined;
    let request = 0;
    let last = performance.now();
    let shown = "";
    let turned = azimuthRef.current;
    const draw = (now: number) => {
      request = requestAnimationFrame(draw);
      const { clientWidth: width, clientHeight: height } = canvas;
      // Hidden while a stage is there or still on its way. Then the time belongs to the stage.
      if (width === 0 || height === 0) return;
      const step = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (isPlaying && isCalm) film.settle();
      else if (isPlaying) film.advance(step);
      const way = azimuthRef.current - turned;
      turned = isCalm ? azimuthRef.current : turned + way * (1 - Math.exp(-5 * step));
      const ratio = Math.min(2, window.devicePixelRatio);
      const { chosen, places } = film.revisions;
      const picture = [width, height, ratio, turned, chosen, places].join();
      if (picture === shown && (isCalm || !isPlaying)) return;
      shown = picture;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawFlatFleet(context, film, { width, height, azimuth: turned, elevation: ELEVATION });
    };
    request = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(request);
    };
  }, [film, isPlaying, isCalm]);

  return (
    <div
      className="fleet-flat"
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      <canvas ref={canvasRef} />
    </div>
  );
}

/** The finished pictures of the story, for people who want no motion. */
function Stills({ fleet, hasLed }: { readonly fleet: FleetSession; readonly hasLed: boolean }) {
  const [blind, learned] = useState(() => [
    fleet.film.copyAt(null, false),
    fleet.film.copyAt(fleet.getEnd("learn"), false),
  ])[0];
  const led = useMemo(
    () => (hasLed ? fleet.film.copyAt(fleet.getEnd("lead") ?? fleet.getEnd("open"), true) : null),
    [fleet, hasLed],
  );
  const stills = [
    [FLEET_TEXTS.blindStill, blind],
    [FLEET_TEXTS.learnedStill, learned],
    [FLEET_TEXTS.ledStill, led],
  ] as const;
  return (
    <ol aria-label={FLEET_TEXTS.stills} className="fleet-stills">
      {stills.map(([name, film]) =>
        film ? (
          <li key={name}>
            <FlatFleet azimuth={45 * DEGREE} film={film} />
            <span>{name}</span>
          </li>
        ) : null,
      )}
    </ol>
  );
}

/** What the canal has changed, and what not. */
function Lengths({ before, after }: Pick<FleetState, "before" | "after">) {
  if (!before || !after) return null;
  return (
    <table className="fleet-table">
      <caption>{FLEET_TEXTS.tableCaption}</caption>
      <thead>
        <tr>
          <th scope="col">{FLEET_TEXTS.tablePort}</th>
          <th scope="col">{FLEET_TEXTS.tableAround}</th>
          <th scope="col">{FLEET_TEXTS.tableThrough}</th>
        </tr>
      </thead>
      <tbody>
        {PORTS.slice(0, 4).map(({ name }, port) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{formatNumber(before[port] ?? 0)}</td>
            <td>{formatNumber(after[port] ?? 0)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** What has happened so far. */
function Story({ state }: { readonly state: FleetState }) {
  const { act, after, before, first, isFound, isLeading, isOver } = state;
  if (act === "learn") {
    return <p>{first > 0 ? describeArrival(first) : FLEET_TEXTS.blind}</p>;
  }
  const lengths = <Lengths after={after} before={before} />;
  if (isFound) {
    return (
      <>
        <p>{FLEET_TEXTS.foundResult}</p>
        {lengths}
      </>
    );
  }
  if (act === "open") return <p>{FLEET_TEXTS.openResult}</p>;
  if (isLeading || !isOver) return <p>{FLEET_TEXTS.leading}</p>;
  return (
    <>
      <p>{describeLed(before?.[0] ?? 0, after?.[0] ?? 0)}</p>
      {lengths}
    </>
  );
}

/** Lets a hand point at any sea. */
function usePointing(stage: SceneStage | null, film: FleetFilm) {
  const [pointed, setPointed] = useState(-1);
  const [picked, setPicked] = useState(-1);
  const chosen = pointed >= 0 ? pointed : picked;

  useEffect(() => {
    if (!stage) return undefined;
    const handle: PointerHandler = ({ kind, x, y }, sight) => {
      if (kind === "hover") setPointed(findPointed(sight, x, y));
      if (kind === "leave" || kind === "drag") setPointed(-1);
      if (kind === "tap") setPicked(findPointed(sight, x, y));
      return false;
    };
    stage.setPointerHandler(handle);
    return () => {
      stage.setPointerHandler(null);
    };
  }, [stage]);

  useEffect(() => {
    film.choose(chosen);
    stage?.wake();
    return () => {
      film.choose(-1);
    };
  }, [film, stage, chosen]);

  return { chosen, picked, pick: setPicked };
}

/** Learning from reward: a fleet finds its ways, and does not notice a better one. */
export default function FleetExhibit({
  stage,
  isCalm,
  change,
  onSettled,
  goTo,
  openLanguage,
}: LearnExhibitProps) {
  const { session: fleet, state } = useFleet(stage, { isCalm, change });
  const { film } = fleet;
  const { chosen, picked, pick } = usePointing(stage, film);
  const [azimuth, setAzimuth] = useState(30 * DEGREE);
  const { act, arrivals, first, isFound, isOver, moves, seconds, share } = state;
  const hasLearned = act !== "learn" || isOver;
  const isDone = act === "lead" || isFound;
  const shortest = useMemo(() => measureShortest(act !== "learn"), [act]);

  useEffect(() => {
    if (hasLearned) onSettled();
  }, [hasLearned, onSettled]);

  const turn = (direction: 1 | -1) => () => {
    setAzimuth((before) => before + direction * TURN_STEP);
    const [x, , z] = stage?.getSight().forward ?? [0, 0, -1];
    stage?.fly({ azimuth: Math.atan2(-x, -z) + direction * TURN_STEP });
  };
  const choosePort = useCallback(
    (index: number) => {
      const port = PORTS[index];
      pick(port ? findField(port.place) : -1);
      if (!port) return;
      // Between the harbour and the goal, so that most of the way is in the picture.
      const middle = ((port.place[0] + GOAL[0]) / 2) * DEGREE;
      setAzimuth(middle);
      stage?.fly({ azimuth: middle, elevation: 8 * DEGREE });
    },
    [pick, stage],
  );

  const port = PORTS.findIndex(({ place }) => findField(place) === picked);
  const getStatus = () => {
    if (picked >= 0 && hasLearned) {
      const way = film.findWay(picked);
      if (!way) return FLEET_TEXTS.noWay;
      return describeRoute(PORTS[port]?.name ?? null, way.kilometres, shortest[picked] ?? 0);
    }
    if (act === "open" && !isFound) return describeWaiting(moves);
    if (act !== "learn") return "";
    return first === 0 && moves === 0
      ? FLEET_TEXTS.waiting
      : describeProgress(moves, arrivals, share);
  };

  const canGoOn = isOver && !isDone;
  const isWaiting = act === "open" && !isOver;
  return (
    <>
      <Exhibit
        actions={
          <>
            {hasLearned && (
              <>
                <button
                  aria-disabled={!canGoOn && !isDone}
                  className="button fleet-canal-button"
                  onClick={() => {
                    if (isDone) fleet.begin(Math.floor(Math.random() * 1e9));
                    else if (act === "learn") fleet.openCanal();
                    else fleet.lead();
                  }}
                  type="button"
                >
                  {isDone
                    ? FLEET_TEXTS.againButton
                    : act === "learn"
                      ? FLEET_TEXTS.openButton
                      : FLEET_TEXTS.leadButton}
                </button>
                <label className="field fleet-choice">
                  <span>{FLEET_TEXTS.portLabel}</span>
                  <select
                    onChange={({ target }) => {
                      choosePort(Number(target.value));
                    }}
                    value={port}
                  >
                    <option value={-1}>{FLEET_TEXTS.noPort}</option>
                    {PORTS.map(({ name }, index) => (
                      <option key={name} value={index}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <div className="fleet-turn" data-calm={isCalm}>
              <button className="button" onClick={turn(-1)} type="button">
                <RotateCw aria-hidden size={18} />
                {FLEET_TEXTS.turnLeft}
              </button>
              <button className="button" onClick={turn(1)} type="button">
                <RotateCcw aria-hidden size={18} />
                {FLEET_TEXTS.turnRight}
              </button>
            </div>
          </>
        }
        details={{
          title: FLEET_TEXTS.details,
          children: (
            <>
              {listDetails({
                fields: getSea().size,
                numbers: getSea().to.length,
                seconds: hasLearned && !isWaiting ? seconds : null,
              }).map((text) => (
                <p key={text}>{text}</p>
              ))}
              <h4>{FLEET_TEXTS.sources}</h4>
              <ul>
                {FLEET_SOURCES.map(({ label, url }) => (
                  <li key={url}>
                    <a href={url} rel="noreferrer" target="_blank">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ),
        }}
        id="fleet"
        next={{ label: FLEET_TEXTS.next, onClick: openLanguage }}
        picture={
          <>
            {isCalm && hasLearned && (
              <Stills fleet={fleet} hasLed={isDone && isOver} key={String(first)} />
            )}
            {!stage && (
              <div className="fleet-picture">
                <FlatFleet
                  azimuth={azimuth}
                  film={film}
                  isCalm={isCalm}
                  isPlaying
                  label={FLEET_TEXTS.heading}
                />
              </div>
            )}
          </>
        }
        status={getStatus()}
        stops={{
          label: "Neuronale Netze",
          items: LEARN_STOPS,
          current: "fleet",
          onChoose: (id) => {
            const stop = LEARN_STOPS.find((item) => item.id === id);
            if (stop) goTo(stop.id);
          },
        }}
        title={FLEET_TEXTS.heading}
      >
        <p>{FLEET_TEXTS.text}</p>
        <Story state={state} />
        <p className="exhibit-note">{FLEET_TEXTS.table}</p>
        <p className="exhibit-note">{FLEET_TEXTS.bridge}</p>
      </Exhibit>
      {stage && <Labels chosen={chosen} film={film} hasCanal={act !== "learn"} stage={stage} />}
    </>
  );
}
