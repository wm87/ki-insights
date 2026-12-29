import type { Mood } from "./lessons";

/** Angles in radians, lengths in units of the figure. Everything that moves, in one place. */
export interface Pose {
  /** Up and down, sideways, and turning, leaning and nodding of the whole body. */
  readonly hop: number;
  readonly sway: number;
  readonly yaw: number;
  readonly lean: number;
  readonly pitch: number;
  readonly headYaw: number;
  readonly headPitch: number;
  readonly headRoll: number;
  /**
   * Away from the body and forwards. The elbow bends forwards, folds to the side, and the arm twists
   * inwards around itself.
   */
  readonly leftLift: number;
  readonly leftSwing: number;
  readonly leftBend: number;
  readonly leftFold: number;
  readonly leftTwist: number;
  readonly rightLift: number;
  readonly rightSwing: number;
  readonly rightBend: number;
  readonly rightFold: number;
  readonly rightTwist: number;
  readonly leftFoot: number;
  readonly rightFoot: number;
  /** Brightness of the lights, from 0 to about 1.5. */
  readonly antenna: number;
  readonly ears: number;
  readonly heart: number;
  readonly screen: number;
  /** Size of the things in the hands, from 0 to 1. */
  readonly brush: number;
  readonly cube: number;
}

export const REST: Pose = {
  hop: 0,
  sway: 0,
  yaw: 0,
  lean: 0,
  pitch: 0,
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  leftLift: 0.3,
  leftSwing: 0.06,
  leftBend: 0.42,
  leftFold: 0,
  leftTwist: 0,
  rightLift: 0.3,
  rightSwing: 0.06,
  rightBend: 0.42,
  rightFold: 0,
  rightTwist: 0,
  leftFoot: 0,
  rightFoot: 0,
  antenna: 0.75,
  ears: 0.55,
  heart: 0.8,
  screen: 1,
  brush: 0,
  cube: 0,
};

const TURN = 2 * Math.PI;
const wave = (seconds: number, frequency: number, phase = 0) =>
  Math.sin(seconds * frequency * TURN + phase);
/** Two quick beats and a rest. */
const beat = (seconds: number) => {
  const share = (seconds * 0.85) % 1;
  return (
    Math.exp(-(((share - 0.12) / 0.06) ** 2)) + 0.7 * Math.exp(-(((share - 0.32) / 0.07) ** 2))
  );
};

/** So long it takes to show all sides. */
export const TURNING_SECONDS = 4;

/** Once around, gently at both ends. */
export function getTour(mood: Mood, seconds: number): number {
  if (mood !== "turn") return 0;
  const share = Math.min(1, seconds / TURNING_SECONDS);
  return TURN * share * share * share * (share * (share * 6 - 15) + 10);
}

/** What the robot does at a moment of its mood. */
export function getPose(mood: Mood, seconds: number): Pose {
  const breath = wave(seconds, 0.26);
  const calm: Pose = {
    ...REST,
    hop: 0.018 * breath,
    leftLift: REST.leftLift + 0.025 * breath,
    rightLift: REST.rightLift + 0.025 * breath,
    antenna: REST.antenna + 0.2 * wave(seconds, 0.5),
    heart: 0.65 + 0.5 * beat(seconds),
    headRoll: 0.025 * wave(seconds, 0.11),
  };
  switch (mood) {
    case "idle":
      return calm;
    case "turn":
      return { ...calm, leftLift: 0.62, rightLift: 0.62, leftBend: 0.3, rightBend: 0.3 };
    case "wave":
      return {
        ...calm,
        lean: -0.05,
        headRoll: -0.12,
        rightLift: 2.05,
        rightSwing: 0.15,
        rightBend: 0.1,
        rightFold: -0.55 + 0.42 * wave(seconds, 1.5),
      };
    case "laugh":
      return {
        ...calm,
        hop: 0.05 * Math.abs(wave(seconds, 2.4)),
        headPitch: -0.2 + 0.07 * wave(seconds, 4.8),
        leftLift: 0.34,
        rightLift: 0.34,
        leftSwing: 0.42,
        rightSwing: 0.42,
        leftBend: 1.35,
        rightBend: 1.35,
        leftTwist: 0.75,
        rightTwist: 0.75,
      };
    case "dance": {
      const swing = wave(seconds, 1);
      return {
        ...calm,
        hop: 0.12 * Math.abs(wave(seconds, 1)),
        sway: 0.16 * swing,
        yaw: 0.45 * wave(seconds, 0.5),
        lean: -0.1 * swing,
        headRoll: 0.17 * swing,
        headYaw: -0.2 * wave(seconds, 0.5),
        leftLift: 1.35 + 0.75 * swing,
        rightLift: 1.35 - 0.75 * swing,
        leftBend: 0.8,
        rightBend: 0.8,
        leftFold: -0.35,
        rightFold: -0.35,
        leftFoot: Math.max(0, swing) * 0.16,
        rightFoot: Math.max(0, -swing) * 0.16,
        antenna: 0.9 + 0.5 * wave(seconds, 2),
        ears: 0.8 + 0.5 * wave(seconds, 2, 1.5),
      };
    }
    case "paint":
      return {
        ...calm,
        yaw: -0.12,
        headYaw: 0.16,
        headPitch: 0.16,
        rightLift: 0.34 + 0.05 * wave(seconds, 0.9),
        rightSwing: 0.72 + 0.08 * wave(seconds, 1.3),
        rightBend: 0.95 + 0.1 * wave(seconds, 0.8),
        rightTwist: 0.72 + 0.3 * wave(seconds, 0.7),
        brush: 1,
        screen: 1.2,
      };
    case "sleep": {
      const sleepy = wave(seconds, 0.16);
      return {
        ...calm,
        hop: -0.03 + 0.03 * sleepy,
        headPitch: 0.36 + 0.03 * sleepy,
        headRoll: 0.17,
        leftLift: 0.16,
        rightLift: 0.16,
        leftBend: 0.2,
        rightBend: 0.2,
        antenna: 0.1,
        ears: 0.06,
        heart: 0.3 + 0.12 * sleepy,
        screen: 0.16,
      };
    }
    case "think":
      return {
        ...calm,
        headRoll: 0.13,
        headPitch: -0.12,
        headYaw: 0.2,
        rightLift: 0.06,
        rightSwing: 1.02 + 0.03 * wave(seconds, 0.6),
        rightBend: 1.92,
        rightTwist: 0.72,
        antenna: 1.15 + 0.45 * wave(seconds, 1.1),
      };
    case "see":
      return {
        ...calm,
        pitch: 0.07,
        headPitch: 0.04,
        headYaw: 0.16 * wave(seconds, 0.3),
        leftSwing: 0.25,
        rightSwing: 0.25,
      };
    case "hear":
      return {
        ...calm,
        headRoll: -0.17,
        headYaw: -0.24,
        lean: -0.04,
        rightLift: 1.62,
        rightSwing: 0.12,
        rightBend: 0.12,
        rightFold: -1.72,
        ears: 0.95 + 0.5 * wave(seconds, 1.7),
      };
    case "speak":
      return {
        ...calm,
        headPitch: 0.035 * wave(seconds, 1.9),
        headYaw: 0.07 * wave(seconds, 0.6),
        leftLift: 0.52,
        rightLift: 0.52,
        leftSwing: 0.55 + 0.16 * wave(seconds, 0.8),
        rightSwing: 0.55 + 0.16 * wave(seconds, 0.8, 2),
        leftBend: 0.9,
        rightBend: 0.9,
        leftFold: -0.2,
        rightFold: -0.2,
      };
    case "feel":
      return {
        ...calm,
        headRoll: 0.12,
        headPitch: 0.09,
        leftLift: 0.05,
        leftSwing: 0.8,
        leftBend: 1.75,
        leftTwist: 0.76,
        heart: 0.95 + 0.85 * beat(seconds * 1.25),
      };
    case "compute":
      return {
        ...calm,
        hop: 0.006 * wave(seconds, 9),
        headPitch: 0.24,
        antenna: 0.9 + 0.5 * wave(seconds, 3.4),
        ears: 0.8 + 0.4 * wave(seconds, 3.4, 2),
        leftLift: 0.36,
        rightLift: 0.36,
        leftSwing: 0.4 + 0.05 * wave(seconds, 3.1),
        rightSwing: 0.4 + 0.05 * wave(seconds, 3.1, 2),
        leftBend: 1.3,
        rightBend: 1.3,
        leftTwist: 0.42,
        rightTwist: 0.42,
        screen: 1.35,
      };
    case "act":
      return {
        ...calm,
        headPitch: 0.14,
        headYaw: -0.16,
        leftLift: 0.32,
        leftSwing: 0.72 + 0.05 * wave(seconds, 0.5),
        leftBend: 0.95,
        leftTwist: 0.05,
        rightLift: 0.4,
        rightSwing: 0.7 + 0.1 * wave(seconds, 0.9),
        rightBend: 1.15,
        rightTwist: 0.62 + 0.22 * wave(seconds, 1.2),
        cube: 1,
      };
  }
}

/** Moves every value a part of the way, so that one mood flows into the next. */
export function blendPoses(from: Pose, to: Pose, share: number): Pose {
  const entries = Object.entries(to) as [keyof Pose, number][];
  return Object.fromEntries(
    entries.map(([key, value]) => [key, from[key] + (value - from[key]) * share]),
  ) as unknown as Pose;
}
