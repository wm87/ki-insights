import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGraphicsCard } from "../test/graphicsCard";
import {
  createProgram,
  drawMesh,
  loadMesh,
  startProgram,
  updateMesh,
  waitForPrograms,
  type Program,
} from "./webgl";

const PROGRAM = { program: {}, find: () => null } as unknown as Program;

describe("a program", () => {
  it("is handed over without asking how it went", () => {
    const { gl, list } = createGraphicsCard();
    const started = startProgram(gl, "vertex", "fragment");
    expect(list("compileShader")).toHaveLength(2);
    // Any question about the result would have to wait for it.
    expect(list("getProgramParameter")).toHaveLength(0);
    expect(started.getProgram()?.find("matrix")).toBe("matrix");
  });

  it("is checked only once and remembers its uniforms", () => {
    const { gl, list } = createGraphicsCard();
    const started = startProgram(gl, "", "");
    const program = started.getProgram();
    expect(started.getProgram()).toBe(program);
    program?.find("day");
    program?.find("day");
    expect(list("getProgramParameter")).toHaveLength(1);
    expect(list("getUniformLocation")).toHaveLength(1);
  });

  it("says why the graphics card refuses it", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { gl } = createGraphicsCard({
      getProgramParameter: () => false,
      getProgramInfoLog: () => "no such thing as a sunset",
    });
    expect(createProgram(gl, "", "")).toBeNull();
    expect(report).toHaveBeenCalledWith(expect.any(String), "no such thing as a sunset");
  });

  it("does not complain about a graphics card that has gone", () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { gl } = createGraphicsCard({
      createShader: () => null,
      getProgramParameter: () => null,
      isContextLost: () => true,
    });
    expect(createProgram(gl, "", "")).toBeNull();
    expect(report).not.toHaveBeenCalled();
  });
});

describe("waiting for programs", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("ends as soon as the last one is ready", async () => {
    let isDone = false;
    const { gl } = createGraphicsCard({
      getExtension: () => ({ COMPLETION_STATUS_KHR: "done" }),
      getProgramParameter: (_: unknown, question: string) => question !== "done" || isDone,
    });
    const answer = vi.fn();
    void waitForPrograms([startProgram(gl, "", ""), startProgram(gl, "", "")]).then(answer);
    await vi.advanceTimersByTimeAsync(500);
    expect(answer).not.toHaveBeenCalled();
    isDone = true;
    await vi.advanceTimersByTimeAsync(20);
    expect(answer).toHaveBeenCalledWith([expect.any(Object), expect.any(Object)]);
  });

  it("does not wait where nobody can know", async () => {
    const { gl } = createGraphicsCard({ getExtension: () => null });
    expect(await waitForPrograms([startProgram(gl, "", "")])).toHaveLength(1);
  });

  it("gives up and tidies up when nobody needs them any more", async () => {
    const { gl, getLeftovers } = createGraphicsCard({
      getExtension: () => ({ COMPLETION_STATUS_KHR: "done" }),
      getProgramParameter: () => false,
    });
    const stopper = new AbortController();
    const answer = vi.fn();
    void waitForPrograms([startProgram(gl, "", "")], stopper.signal).then(answer);
    stopper.abort();
    await vi.advanceTimersByTimeAsync(20);
    expect(answer).toHaveBeenCalledWith(null);
    // Nobody has asked for the result, so the shaders are still there as well.
    expect(getLeftovers()).toEqual([]);
  });
});

describe("a mesh", () => {
  it("counts corners as before", () => {
    const { gl, list } = createGraphicsCard();
    const mesh = loadMesh(gl, PROGRAM, new Float32Array(18), [
      ["point", 3],
      ["normal", 3],
    ]);
    expect([mesh.count, mesh.copies]).toEqual([3, 1]);
    expect(list("vertexAttribPointer").map((call) => call.slice(5))).toEqual([
      [24, 0],
      [24, 12],
    ]);
    expect(list("vertexAttribDivisor")).toHaveLength(0);
  });

  it("knows how many copies there are numbers for", () => {
    const { gl, list } = createGraphicsCard();
    const mesh = loadMesh(gl, PROGRAM, new Float32Array(12), [["point", 3]], {
      indices: new Uint16Array(6),
      blocks: [
        [
          new Float32Array(40),
          [
            ["place", 3, 1],
            ["size", 1, 1],
          ],
        ],
        [new Uint8Array(10), [["dimming", 1, 1]]],
      ],
    });
    expect([mesh.count, mesh.copies]).toEqual([6, 10]);
    // Bytes become shares from 0 to 1.
    expect(list("vertexAttribPointer").at(-1)?.slice(3)).toEqual(["UNSIGNED_BYTE", true, 1, 0]);
    drawMesh(gl, mesh);
    expect(list("drawElementsInstanced")).toEqual([
      ["drawElementsInstanced", "TRIANGLES", 6, "UNSIGNED_SHORT", 0, 10],
    ]);
  });

  it("may leave the corners to the program", () => {
    const { gl, list } = createGraphicsCard();
    const mesh = loadMesh(gl, PROGRAM, new Float32Array(9), [["place", 3, 1]]);
    expect([mesh.count, mesh.copies]).toEqual([0, 3]);
    drawMesh(gl, mesh, gl.TRIANGLE_STRIP, { corners: 4, times: 2 });
    expect(list("drawArraysInstanced")).toEqual([
      ["drawArraysInstanced", "TRIANGLE_STRIP", 0, 4, 2],
    ]);
  });

  it("takes new numbers for a single block and leaves nothing behind", () => {
    const { gl, list, getLeftovers } = createGraphicsCard();
    const mesh = loadMesh(gl, PROGRAM, new Float32Array(9), [["point", 3]], {
      indices: new Uint32Array(3),
      blocks: [[new Uint8Array(2), [["dimming", 1, 1]]]],
    });
    const dimming = new Uint8Array([255, 0]);
    updateMesh(gl, mesh, dimming, 1);
    expect(list("bindBuffer").at(-1)).toEqual(["bindBuffer", "ARRAY_BUFFER", mesh.buffers[1]]);
    expect(list("bufferSubData")).toEqual([["bufferSubData", "ARRAY_BUFFER", 0, dimming]]);
    mesh.remove();
    expect(getLeftovers()).toEqual([]);
  });
});
