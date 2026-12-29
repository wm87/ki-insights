import { getLength, type Destination, type StageKind } from "../../domain/network";

/** Length of the road in the picture that passes in one second. */
export const RIDE_SPEED = 190;
/** The answer hurries home. */
const RETURN_SPEED = 430;
/** Seconds at the goal, while the machine computes the answer. */
export const COMPUTE_SECONDS = 1.6;
const PAUSE_SECONDS = 1.2;
const SECONDS: Record<StageKind, number> = { city: 4, land: 3, hub: 3.4, sea: 6, data: 4.6 };

export interface RideStage {
  readonly kind: StageKind;
  readonly label: string;
  readonly sign: string;
  /** Where it lies on the road of the picture. */
  readonly start: number;
  readonly end: number;
  /** Real kilometres from Berlin at its beginning. */
  readonly kilometres: number;
}

export type RidePhase = "question" | "compute" | "answer";

export interface RideFrame {
  readonly phase: RidePhase;
  /** Place on the road, counted from the start of the current direction. */
  readonly position: number;
  /** Index of the stage, counted from Berlin in both directions. */
  readonly stage: number;
  /** Real kilometres covered so far, there and back. */
  readonly kilometres: number;
  /** From 0 to 1 while the machine computes. */
  readonly computing: number;
}

export interface Ride {
  readonly stages: readonly RideStage[];
  readonly length: number;
  /** Real length of one way. */
  readonly kilometres: number;
  readonly duration: number;
  readonly getFrame: (seconds: number) => RideFrame;
  readonly getSecondsAtStage: (stage: number) => number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Lays a road past all stages of a destination and plans the trip there and back. */
export function createRide({ stages: places }: Destination): Ride {
  let position = 0;
  let distance = 0;
  const stages = places.map(({ kind, label, sign, route }): RideStage => {
    const start = position;
    const kilometres = distance;
    position += SECONDS[kind] * RIDE_SPEED;
    distance += getLength(route);
    return { kind, label, sign, start, end: position, kilometres };
  });
  const length = position;
  const outward = length / RIDE_SPEED;
  const homeward = length / RETURN_SPEED;
  const duration = outward + COMPUTE_SECONDS + homeward + PAUSE_SECONDS;

  const findStage = (at: number) =>
    Math.max(
      0,
      stages.findLastIndex(({ start }) => start <= at),
    );
  /** Within a stage the real distance grows evenly. */
  const getKilometres = (at: number) => {
    const index = findStage(at);
    const stage = stages[index];
    if (!stage) return 0;
    const next = stages[index + 1]?.kilometres ?? distance;
    return (
      stage.kilometres +
      ((at - stage.start) / (stage.end - stage.start)) * (next - stage.kilometres)
    );
  };

  return {
    stages,
    length,
    kilometres: distance,
    duration,
    getFrame(seconds) {
      const time = clamp(seconds, 0, duration);
      if (time < outward) {
        const at = time * RIDE_SPEED;
        return {
          phase: "question",
          position: at,
          stage: findStage(at),
          kilometres: getKilometres(at),
          computing: 0,
        };
      }
      const last = stages.length - 1;
      if (time < outward + COMPUTE_SECONDS) {
        const computing = (time - outward) / COMPUTE_SECONDS;
        return { phase: "compute", position: length, stage: last, kilometres: distance, computing };
      }
      const at = Math.min(length, (time - outward - COMPUTE_SECONDS) * RETURN_SPEED);
      return {
        phase: "answer",
        position: at,
        stage: findStage(length - at),
        kilometres: 2 * distance - getKilometres(length - at),
        computing: 0,
      };
    },
    getSecondsAtStage: (stage) =>
      (stages[clamp(stage, 0, stages.length - 1)]?.start ?? 0) / RIDE_SPEED,
  };
}
