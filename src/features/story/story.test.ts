import { describe, expect, it } from "vitest";
import { MODELS } from "../../domain/models";
import { getPathAt } from "../../domain/records";
import { toYear } from "../../domain/time";
import { CHAPTERS } from "./chapters";
import { BODY_OUTLINE, createBody, createFace, FACE_OUTLINE } from "./figures";
import { connectNeighbours, isInside } from "./shapeGeometry";
import { createStoryTimeline, LAST_LEG, type StoryStop } from "./storyTimeline";

const toStop = ({ date, travel, hold }: (typeof CHAPTERS)[number]): StoryStop => ({
  year: toYear(date),
  travel,
  hold,
});
const [first, ...others] = CHAPTERS;
const timeline = createStoryTimeline([toStop(first), ...others.map(toStop)], getPathAt);

describe("the chapters", () => {
  it("run forward in time, and each one names a source", () => {
    const dates = CHAPTERS.map(({ date }) => date);
    expect(dates).toEqual([...dates].sort());
    for (const { sources } of CHAPTERS) {
      expect(sources.length).toBeGreaterThan(0);
      for (const { url } of sources) expect(url).toMatch(/^https:\/\//);
    }
  });

  it("take their figures from the data", () => {
    const text = CHAPTERS.map((chapter) => `${chapter.title} ${chapter.text}`)
      .join(" ")
      .replaceAll("\u00A0", " ");
    for (const figure of ["2,15 km", "26,8 km", "9.120 km", "676.000 km", "2,73 Mrd. km"]) {
      expect(text).toContain(figure);
    }
    expect(text).toContain("143 Lichttage");
    expect(text).toContain("143 Lichtjahre");
    expect(text).toContain("ging etwa 1883 auf die Reise");
    expect(text).toContain("11,6 Millionen Gehirne");
  });
});

describe("the timeline", () => {
  it("never runs backwards", () => {
    let previous = timeline.getFrame(0);
    for (let seconds = 0.1; seconds <= timeline.duration; seconds += 0.1) {
      const frame = timeline.getFrame(seconds);
      expect(frame.year).toBeGreaterThanOrEqual(previous.year - 1e-6);
      expect(timeline.getPosition(frame)).toBeGreaterThanOrEqual(
        timeline.getPosition(previous) - 1e-6,
      );
      expect(frame.stop).toBeGreaterThanOrEqual(previous.stop);
      previous = frame;
    }
  });

  it("takes the 100 seconds that the page promises", () => {
    expect(timeline.duration).toBe(100);
  });

  it("arrives at every chapter on its day", () => {
    CHAPTERS.forEach(({ date }, stop) => {
      const frame = timeline.getFrame(timeline.getSecondsAtStop(stop));
      expect(frame.stop).toBe(stop);
      expect(frame.year).toBeCloseTo(toYear(date), 6);
    });
  });

  it("finds the way back from any place to its moment", () => {
    for (let position = 0; position <= timeline.length; position += 0.25) {
      const frame = timeline.getFrame(timeline.getSecondsAtPosition(position));
      expect(timeline.getPosition(frame)).toBeCloseTo(position, 3);
    }
  });

  it("gathers the lights only in the last chapter", () => {
    const last = CHAPTERS.length - 1;
    expect(timeline.getFrame(timeline.getSecondsAtStop(last - 1)).gathering).toBe(0);
    const end = timeline.getFrame(timeline.duration + 10);
    expect(end).toMatchObject({ gathering: 1, stop: last });
    expect(timeline.getPosition(end)).toBeCloseTo(timeline.length, 9);
    expect(timeline.length - end.decades).toBeCloseTo(LAST_LEG, 9);
  });
});

describe("the figures", () => {
  it("give every model exactly one place in the face", () => {
    const face = createFace(MODELS.length);
    expect(face).toHaveLength(MODELS.length);
    expect(new Set(face.map(([x, y]) => `${x.toFixed(4)} ${y.toFixed(4)}`)).size).toBeGreaterThan(
      MODELS.length * 0.99,
    );
    for (const [x, y] of face) {
      expect(Math.abs(x)).toBeLessThan(0.5);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.501);
    }
  });

  it("know inside from outside", () => {
    expect(isInside(FACE_OUTLINE, [0, -0.2])).toBe(true);
    expect(isInside(FACE_OUTLINE, [-0.48, -0.4])).toBe(false);
    expect(isInside(BODY_OUTLINE, [0, -0.1])).toBe(true);
    expect(isInside(BODY_OUTLINE, [0, 0.3])).toBe(false);
  });

  it("draw a person that is the same on both sides", () => {
    const xs = createBody().map(([x]) => x);
    expect(Math.abs(Math.max(...xs) + Math.min(...xs))).toBeLessThan(0.02);
  });

  it("connect only close neighbours", () => {
    expect(
      connectNeighbours(
        [
          [0, 0],
          [0.05, 0],
          [0.4, 0.4],
        ],
        0.1,
      ),
    ).toHaveLength(1);
  });
});
