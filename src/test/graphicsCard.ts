type Call = readonly [name: string, ...parameters: readonly unknown[]];

interface Answers {
  readonly getExtension?: (name: string) => object | null;
  readonly [name: string]: ((...parameters: never[]) => unknown) | undefined;
}

export interface GraphicsCard {
  readonly gl: WebGL2RenderingContext;
  /** Everything that was asked of it, in order. */
  readonly calls: readonly Call[];
  readonly list: (name: string) => readonly Call[];
  /** What was created and not deleted again. */
  readonly getLeftovers: () => readonly unknown[];
}

/**
 * A stand-in for a graphics card that writes everything down and draws nothing. Constants are
 * their own names, so that a test can read what was meant. `answers` replaces single functions.
 */
export function createGraphicsCard(answers: Answers = {}): GraphicsCard {
  const calls: Call[] = [];
  const things = new Set<unknown>();
  const canvas = { width: 0, height: 0 };
  const defaults: Answers = {
    getExtension: (name) => ({ name }),
    getProgramParameter: () => true,
    getAttribLocation: () => 0,
    getInternalformatParameter: () => [8, 4, 2],
    checkFramebufferStatus: () => "FRAMEBUFFER_COMPLETE",
    isContextLost: () => false,
    getUniformLocation: (_: unknown, name: string) => name,
  };
  const gl = new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name === "canvas") return canvas;
        if (name === name.toUpperCase()) return name;
        return (...parameters: never[]) => {
          calls.push([name, ...parameters]);
          const answer = answers[name] ?? defaults[name];
          if (answer) return answer(...parameters);
          if (name.startsWith("create")) {
            const thing = { kind: name.slice(6), number: calls.length };
            things.add(thing);
            return thing;
          }
          if (name.startsWith("delete")) things.delete(parameters[0]);
          return undefined;
        };
      },
    },
  );
  return {
    gl: gl as WebGL2RenderingContext,
    calls,
    list: (name) => calls.filter(([called]) => called === name),
    getLeftovers: () => [...things],
  };
}
