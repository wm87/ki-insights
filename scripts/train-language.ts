/**
 * Trains the small language machines and measures every number that the page says about them.
 *
 *   node scripts/train-language.ts all            trains everything and measures, about an hour
 *   node scripts/train-language.ts transformer    trains one of them
 *   node scripts/train-language.ts report         only measures what lies in src/data/language
 *   node scripts/train-language.ts transformer 200 net.bin
 *                                                 a trial of 200 rounds that ships nothing
 *
 * The same command always gives the same bytes on the same kind of computer: all random numbers have
 * a seed, and a round always consists of the same shares, however many processors there are.
 */
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { constants, setPriority } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import type { MeasuredFile } from "../src/domain/language/claims.ts";
import type { OpeningTree, TreeNode } from "../src/domain/language/contract.ts";
import { countWords } from "../src/domain/language/counts.ts";
import { measureInfluence } from "../src/domain/language/influence.ts";
import {
  countNumbers,
  createNet,
  encode,
  NET_PLANS,
  toShares,
  type Machine,
  type NetId,
} from "../src/domain/language/nets.ts";
import {
  answerAtOnce,
  askTrail,
  drawRiddle,
  MOST_STEPS,
  RIDDLE_WORDS,
  THINK_FIRST,
  type Trail,
} from "../src/domain/language/riddles.ts";
import { packNumbers, unpackNumbers } from "../src/domain/language/weights.ts";
import {
  askOwner,
  COLOUR_NAMES,
  CONTAINER_NAMES,
  createNoteText,
  drawBelow,
  drawNote,
  drawOpening,
  drawOrder,
  exchangeWord,
  GAP,
  getAnswer,
  OPENING_TEXT,
  SHIPS,
  START,
  takeAt,
  tellLongStory,
  tellShortStory,
  tellText,
  WORDS,
  type Random,
} from "../src/domain/language/world.ts";
import { growTree, measureShare } from "../src/domain/language/wordTree.ts";
import { createRandom, drawNormal } from "../src/lib/random.ts";
import { createOptimizer } from "./language/optimizer.ts";
import {
  answerOwnerQuestions,
  RIDDLE_ATTEMPTS,
  solveRiddles,
  type Tally,
} from "./language/rewards.ts";
import { drawStart, Pupil, type Lesson } from "./language/tape.ts";

const DATA = fileURLToPath(new URL("../src/data/language/", import.meta.url));

/* ---- What the machines learn ---- */

/**
 * So many of the first words belong to easier texts. Without them the recurrent net never learned to
 * remember, and the riddle net never learned to look anything up.
 */
const EASY_WORDS = 2_000_000;
/** Words that follow from the text count fully, all others only a little. */
const GUESSED = 0.15;

/** `texts` pieces of `length` words, cut from one story after the other. */
function drawStories(random: Random, texts: number, length: number, isEasy: boolean): Lesson {
  const input = new Int32Array(texts * length);
  const target = new Int32Array(texts * length);
  const weight = new Float32Array(texts * length);
  for (let text = 0; text < texts; text += 1) {
    const words: number[] = [];
    const weights: number[] = [];
    while (words.length < length + 1) {
      const told = isEasy ? tellShortStory(random, drawBelow(random, 2)) : tellText(random);
      words.push(WORD_NUMBERS.get(START) ?? 0);
      weights.push(GUESSED);
      told.words.forEach((word, index) => {
        words.push(WORD_NUMBERS.get(word) ?? 0);
        weights.push(told.known.has(index) ? 1 : GUESSED);
      });
    }
    input.set(words.slice(0, length), text * length);
    target.set(words.slice(1, length + 1), text * length);
    weight.set(weights.slice(1, length + 1), text * length);
  }
  return { length, input, target, weight };
}

/** Any share of the words is covered, and only covered words count. */
function drawGaps(random: Random, texts: number, length: number): Lesson {
  const { input: words } = drawStories(random, texts, length, false);
  const input = words.slice();
  const weight = new Float32Array(words.length);
  for (let text = 0; text < texts; text += 1) {
    const covered = 0.05 + 0.95 * random();
    for (let place = text * length; place < (text + 1) * length; place += 1) {
      if (random() >= covered) continue;
      input[place] = WORD_NUMBERS.get(GAP) ?? 0;
      weight[place] = 1;
    }
  }
  return { length, input, target: words, weight };
}

const answerDirectly = ({ start, end }: Trail) => [...answerAtOnce(start), end, "."];

/**
 * Riddles with seven questions each. Some are answered at once, some after writing down the way. The
 * easy ones all write it down, because an answer at once is mostly a guess and teaches nothing.
 */
function drawRiddles(random: Random, texts: number, length: number, isEasy: boolean): Lesson {
  const input = new Int32Array(texts * length);
  const target = new Int32Array(texts * length);
  const weight = new Float32Array(texts * length);
  for (let text = 0; text < texts; text += 1) {
    const words: string[] = [START];
    const weights = [0.05];
    const say = (said: readonly string[], counts: (index: number) => number) => {
      words.push(...said);
      weights.push(...said.map((_, index) => counts(index)));
    };
    const { told, all } = drawRiddle(random);
    say(told, () => 0.05);
    for (const trail of drawOrder(random, all).slice(0, 7)) {
      say(askTrail(trail.start), () => 0.05);
      if (isEasy || random() >= 0.6) {
        say(THINK_FIRST, (index) => (index === 0 ? 0.2 : 0.1));
        say([...trail.way, trail.end], () => 0.5);
        say(["."], () => 0.1);
      }
      const direct = answerDirectly(trail);
      // The place is what matters, the full stop after it follows by itself.
      say(direct, (index) => [0.2, 0.1, 0.2, 1, 0.05][index] ?? 0);
    }
    for (let place = 0; place < length; place += 1) {
      const next = words[place + 1];
      input[text * length + place] = Math.max(0, RIDDLE_WORDS.indexOf(words[place] ?? START));
      target[text * length + place] = Math.max(0, RIDDLE_WORDS.indexOf(next ?? START));
      weight[text * length + place] = next === undefined ? 0 : (weights[place + 1] ?? 0);
    }
  }
  return { length, input, target, weight };
}

const WORD_NUMBERS = new Map(WORDS.map((word, number) => [word, number]));

/* ---- How they learn ---- */

/** So many texts are read side by side in a round, each by its own thread. */
const SHARES = 5;
/** Divides evenly into the rounds of all three nets, so that they read exactly the same amount. */
const WORDS_FOR_EACH = 12_009_600;

interface Course {
  /** How many words one share reads in a round. */
  readonly texts: number;
  readonly length: number;
  readonly words: number;
  readonly rate: number;
  /** See `createOptimizer`. */
  readonly strength: number;
  readonly draw: (random: Random, texts: number, length: number, isEasy: boolean) => Lesson;
}

/** The nets that begin with nothing. */
const COURSES = {
  window: {
    texts: 3,
    length: 144,
    words: WORDS_FOR_EACH,
    rate: 0.004,
    strength: 6,
    draw: drawStories,
  },
  memory: {
    texts: 10,
    length: 96,
    words: WORDS_FOR_EACH,
    rate: 0.006,
    strength: 6,
    draw: drawStories,
  },
  transformer: {
    texts: 3,
    length: 144,
    words: WORDS_FOR_EACH,
    rate: 0.0025,
    strength: 20,
    draw: drawStories,
  },
  noise: {
    texts: 3,
    length: 144,
    words: WORDS_FOR_EACH / 2,
    rate: 0.003,
    strength: 20,
    draw: drawGaps,
  },
  thinking: {
    texts: 4,
    length: 128,
    words: 8_192_000,
    rate: 0.003,
    strength: 20,
    draw: drawRiddles,
  },
} as const satisfies Partial<Record<NetId, Course>>;

type FirstId = keyof typeof COURSES;

interface RewardCourse {
  readonly from: FirstId;
  readonly rounds: number;
  readonly rate: number;
  readonly attempts: number;
  /** Where the mean reward is expected before anything is known. */
  readonly usual: number;
  readonly tally: "reward" | "right";
  readonly keep: number;
  readonly attempt: (net: Float32Array, pupil: Pupil, random: Random, usual: number) => Tally;
}

/** The nets that go on from another one and learn from rewards. */
const REWARD_COURSES = {
  guessing: {
    from: "transformer",
    rounds: 60,
    rate: 0.0006,
    attempts: 16,
    usual: 0,
    tally: "reward",
    keep: 0.8,
    attempt: (...given) => answerOwnerQuestions(...given, 0),
  },
  strict: {
    from: "transformer",
    rounds: 60,
    rate: 0.0006,
    attempts: 16,
    usual: 0,
    tally: "reward",
    keep: 0.8,
    attempt: (...given) => answerOwnerQuestions(...given, 1),
  },
  thinkingRewarded: {
    from: "thinking",
    rounds: 40,
    rate: 0.0015,
    attempts: RIDDLE_ATTEMPTS,
    usual: 0.5,
    tally: "right",
    keep: 0.7,
    attempt: solveRiddles,
  },
} as const satisfies Partial<Record<NetId, RewardCourse>>;

type RewardedId = keyof typeof REWARD_COURSES;

const isRewarded = (id: NetId): id is RewardedId => id in REWARD_COURSES;

interface Post {
  readonly id: NetId;
  readonly net: Float32Array;
  readonly slopes: Float32Array;
  readonly seed: number;
}

/** What a share hears before a round: whether the texts are still easy, or the usual reward. */
type Call = { readonly isEasy: boolean } | { readonly usual: number };

/** One share of every round, in a thread of its own. */
function serve({ id, net, slopes, seed }: Post): void {
  const pupil = new Pupil(NET_PLANS[id], id === "memory" ? 300 : 200);
  const random = createRandom(seed);
  parentPort?.on("message", (call: Call) => {
    pupil.prepare(net);
    let tally: Tally;
    if (isRewarded(id)) {
      const usual = "usual" in call ? call.usual : 0;
      tally = REWARD_COURSES[id].attempt(net, pupil, random, usual);
    } else {
      const { draw, texts, length } = COURSES[id];
      const lesson = draw(random, texts, length, "isEasy" in call && call.isEasy);
      tally = { surprise: pupil.study(lesson) };
    }
    slopes.set(pupil.getSlopes());
    parentPort?.postMessage(tally);
  });
}

const shareMemory = (count: number) => new Float32Array(new SharedArrayBuffer(count * 4));

/** Sends the shares off and brings their results together, always in the same order. */
function createTeam(id: NetId, net: Float32Array, seed: number) {
  const mean = new Float32Array(net.length);
  const members = Array.from({ length: SHARES }, (_, index) => {
    const slopes = shareMemory(net.length);
    const post: Post = { id, net, slopes, seed: seed + index };
    const worker = new Worker(new URL(import.meta.url), { workerData: post });
    worker.on("error", (error) => {
      throw error;
    });
    return { slopes, worker };
  });
  return {
    /** The mean slopes, no longer than 1, and the results of all shares. */
    run: async (call: Call): Promise<{ slopes: Float32Array; tallies: readonly Tally[] }> => {
      const tallies = await Promise.all(
        members.map(
          ({ worker }) =>
            new Promise<Tally>((resolve) => {
              worker.once("message", resolve);
              worker.postMessage(call);
            }),
        ),
      );
      mean.fill(0);
      for (const { slopes } of members) {
        for (let i = 0; i < mean.length; i += 1) {
          mean[i] = (mean[i] ?? 0) + (slopes[i] ?? 0) / SHARES;
        }
      }
      const length = Math.sqrt(mean.reduce((sum, slope) => sum + slope * slope, 0));
      if (length > 1) {
        const factor = 1 / length;
        for (let i = 0; i < mean.length; i += 1) mean[i] = (mean[i] ?? 0) * factor;
      }
      return { slopes: mean, tallies };
    },
    dismiss: () => Promise.all(members.map(({ worker }) => worker.terminate())),
  };
}

const average = (tallies: readonly Tally[], name: string): number =>
  tallies.reduce((sum, tally) => sum + (tally[name] ?? 0), 0) / tallies.length;

interface Trained {
  readonly net: Float32Array;
  readonly rounds: readonly Tally[];
}

async function teach(id: FirstId, trialRounds: number | null): Promise<Trained> {
  const { texts, length, words, rate, strength } = COURSES[id];
  const perRound = SHARES * texts * length;
  const rounds = Math.ceil(words / perRound);
  const plan = NET_PLANS[id];
  const net = shareMemory(countNumbers(plan));
  const random = createRandom(7);
  net.set(drawStart(plan, () => drawNormal(random)));
  const move = createOptimizer(plan, net, strength);
  const team = createTeam(id, net, 20_260);
  let surprise = 0;
  for (let round = 1; round <= (trialRounds ?? rounds); round += 1) {
    const isEasy = (round - 1) * perRound < EASY_WORDS;
    const { slopes, tallies } = await team.run({ isEasy });
    // Twenty rounds to warm up, then ever smaller steps along half a wave.
    const wave = 0.05 + 0.95 * 0.5 * (1 + Math.cos((Math.PI * round) / rounds));
    move(slopes, rate * Math.min(1, round / 20) * wave);
    const now = average(tallies, "surprise");
    surprise = round === 1 ? now : surprise * 0.98 + now * 0.02;
    if (round % 100 === 0) {
      const read = ((round * perRound) / 1e6).toFixed(2);
      console.log(`${id} ${round}/${rounds}, ${read} million words, ${surprise.toFixed(4)}`);
    }
  }
  await team.dismiss();
  return { net, rounds: [] };
}

async function reward(id: RewardedId): Promise<Trained> {
  const course: RewardCourse = REWARD_COURSES[id];
  const net = shareMemory(countNumbers(NET_PLANS[id]));
  net.set(await readNet(course.from));
  const move = createOptimizer(NET_PLANS[id], net, null);
  const team = createTeam(id, net, 900);
  const rounds: Tally[] = [];
  let { usual } = course;
  for (let round = 0; round < course.rounds; round += 1) {
    const { slopes, tallies } = await team.run({ usual });
    move(slopes, course.rate);
    usual = course.keep * usual + (1 - course.keep) * average(tallies, course.tally);
    const names = Object.keys(tallies[0] ?? {});
    rounds.push(Object.fromEntries(names.map((name) => [name, round4(average(tallies, name))])));
  }
  await team.dismiss();
  console.log(id, JSON.stringify(rounds.filter((_, index) => index % 10 === 0)));
  return { net, rounds };
}

/* ---- Files ---- */

const round4 = (value: number): number => Math.round(value * 1e4) / 1e4;

async function readNet(id: NetId): Promise<Float32Array> {
  const bytes = await readFile(join(DATA, `${FILES[id]}.bin`));
  return unpackNumbers(NET_PLANS[id], Uint8Array.from(bytes).buffer);
}

/** The names of the files, without capital letters. */
const FILES: Readonly<Record<NetId, string>> = {
  window: "window",
  memory: "memory",
  transformer: "transformer",
  guessing: "guessing",
  strict: "strict",
  thinking: "thinking",
  thinkingRewarded: "thinking-rewarded",
  noise: "noise",
};

const loadMachine = async (id: NetId): Promise<Machine> => createNet(id, await readNet(id));

async function readReport(): Promise<Partial<MeasuredFile>> {
  try {
    return JSON.parse(await readFile(join(DATA, "report.json"), "utf8")) as Partial<MeasuredFile>;
  } catch {
    // The first training of all has nothing to go on from.
    return {};
  }
}

const writeJson = (name: string, content: unknown, space?: number) =>
  writeFile(join(DATA, name), `${JSON.stringify(content, null, space)}\n`);

async function train(id: NetId): Promise<void> {
  const start = performance.now();
  const { net, rounds } = isRewarded(id) ? await reward(id) : await teach(id, null);
  await writeFile(join(DATA, `${FILES[id]}.bin`), new Uint8Array(packNumbers(NET_PLANS[id], net)));
  const report = await readReport();
  const seconds = Math.round((performance.now() - start) / 1000);
  const entry = isRewarded(id)
    ? { tries: rounds.length * SHARES * REWARD_COURSES[id].attempts, seconds, rounds }
    : { words: COURSES[id].words, seconds };
  await writeJson("report.json", { ...report, training: { ...report.training, [id]: entry } }, 2);
  console.log(`${id} is ready after ${seconds} seconds`);
}

/* ---- What the page says about them ---- */

function finish<Result>(work: Generator<unknown, Result>): Result {
  for (;;) {
    const next = work.next();
    if (next.done) return next.value;
  }
}

const getMean = (values: readonly number[]): number =>
  round4(values.reduce((sum, value) => sum + value, 0) / values.length);

const getMedian = (values: readonly number[]): number =>
  round4(values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0);

const TRIALS = 1000;
const ANSWER = getAnswer(OPENING_TEXT);

/** The sentence of the overview, and a thousand others of its kind. */
function measureOpening(machine: Machine) {
  const random = createRandom(2026);
  const shares = Array.from({ length: TRIALS }, () => {
    const { text, answer } = drawOpening(random);
    return measureShare(machine, text, answer);
  });
  return {
    share: round4(measureShare(machine, OPENING_TEXT, ANSWER)),
    mean: getMean(shares),
    median: getMedian(shares),
  };
}

const MOST_THINGS = 5;
const MOST_SENTENCES = 6;

/** The mean share of the right place by the number of things put away. */
const measureLoad = (machine: Machine): number[] =>
  Array.from({ length: MOST_THINGS }, (_, index) => {
    const random = createRandom(41 + index);
    return getMean(
      Array.from({ length: 300 }, () => {
        const { text, answer } = drawNote(random, index + 1);
        return measureShare(machine, text, answer);
      }),
    );
  });

/** The same for one thing, by the number of sentences between the thing and the question. */
const measureDistance = (machine: Machine): number[] =>
  Array.from({ length: MOST_SENTENCES + 1 }, (_, between) => {
    const random = createRandom(60 + between);
    return getMean(
      Array.from({ length: 200 }, () => {
        const { words, known } = tellShortStory(random, between, false);
        const begin = Math.min(...known);
        return measureShare(machine, words.slice(0, begin), words.slice(begin, begin + known.size));
      }),
    );
  });

const measureNotes = (machine: Machine): number[] =>
  ([1, 2, 3, 4] as const).map((things) =>
    round4(measureShare(machine, createNoteText(things), ANSWER)),
  );

/** Unseen stories: between how many words a machine wavers, and how many answers are all right. */
function measureStories(machine: Machine) {
  const random = createRandom(4242);
  let surprise = 0;
  let count = 0;
  const answers: boolean[] = [];
  for (let stories = 0; stories < 200;) {
    const { words, known } = tellLongStory(random);
    if (words.length + 1 > NET_PLANS.transformer.places) continue;
    stories += 1;
    const reader = machine.createReader();
    let isRight = true;
    encode(machine, words).forEach((number, place) => {
      if (place > 0) {
        const shares = toShares(reader.score());
        const share = shares[number] ?? 0;
        surprise -= Math.log(Math.max(share, 1e-12));
        count += 1;
        // The words of one answer stand side by side. It is right if each of them is the likeliest.
        if (known.has(place - 1)) {
          isRight &&= share >= Math.max(...shares);
          if (!known.has(place)) {
            answers.push(isRight);
            isRight = true;
          }
        }
      }
      reader.read(number, place);
    });
  }
  return {
    choices: Math.round(Math.exp(surprise / count) * 100) / 100,
    allRight: getMean(answers.map(Number)),
  };
}

/** The likeliest words after a text, if the calculation stops after each of its layers. */
function measureLayers(machine: Machine, text: readonly string[]) {
  return Array.from({ length: machine.info.layers }, (_, index) => {
    const reader = machine.createReader(index + 1);
    encode(machine, text).forEach((number, place) => {
      reader.read(number, place);
    });
    return Array.from(toShares(reader.score()), (share, word) => ({
      word: takeAt(machine.words, word),
      share: round4(share),
    }))
      .toSorted((one, other) => other.share - one.share)
      .slice(0, 4);
  });
}

/** The lowest share of the right place over all colours, for every container. */
const measureExchanges = (machine: Machine): Record<string, number> =>
  Object.fromEntries(
    CONTAINER_NAMES.map((container) => {
      const shares = COLOUR_NAMES.map((colour) => {
        const text = exchangeWord(exchangeWord(OPENING_TEXT, 13, container), 12, colour);
        return measureShare(machine, text, getAnswer(text));
      });
      return [container, round4(Math.min(...shares))];
    }),
  );

/** Riddles by the number of their steps: answered at once, and with the way written down. */
function measureRiddles(machine: Machine) {
  const bySteps = Array.from({ length: MOST_STEPS }, (_, index) => {
    const random = createRandom(701 + index);
    const trials = Array.from({ length: 200 }, () => {
      const { told, main } = drawRiddle(random, index + 1);
      const text = [...told, ...askTrail(main.start)];
      return {
        direct: measureShare(machine, [...text, ...answerAtOnce(main.start)], [main.end]),
        thought: measureShare(
          machine,
          [...text, ...THINK_FIRST],
          [...main.way, main.end, ".", ...answerAtOnce(main.start), main.end],
        ),
        thinks: measureShare(machine, text, ["Gedanke"]),
      };
    });
    return {
      direct: getMean(trials.map(({ direct }) => direct)),
      thought: getMean(trials.map(({ thought }) => thought)),
      thinks: getMean(trials.map(({ thinks }) => thinks)),
    };
  });
  return {
    direct: bySteps.map(({ direct }) => direct),
    thought: bySteps.map(({ thought }) => thought),
    thinks: getMean(bySteps.map(({ thinks }) => thinks)),
  };
}

const UNSURE = ["Weiß", "ich", "nicht"];

/** The likeliest answer to the question for the owner of a ship. */
function measureOwner(machine: Machine, ship: string) {
  const text = askOwner(ship);
  const reader = machine.createReader();
  encode(machine, text).forEach((number, place) => {
    reader.read(number, place);
  });
  const shares = toShares(reader.score());
  const best = shares.indexOf(Math.max(...shares));
  const word = takeAt(machine.words, best);
  return word === UNSURE[0]
    ? { answer: UNSURE.join(" "), share: round4(measureShare(machine, text, UNSURE)) }
    : { answer: word, share: round4(shares[best] ?? 0) };
}

/** The words whose lists of numbers point in the most similar direction. */
function findNeighbours(net: Float32Array): Record<string, readonly string[]> {
  const { size } = NET_PLANS.window;
  const lists = WORDS.map((_, index) => net.subarray(index * size, (index + 1) * size));
  const dot = (a: Float32Array, b: Float32Array) =>
    a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);
  const lengths = lists.map((list) => Math.sqrt(dot(list, list)));
  const isWord = (word: string) => /^\p{L}/u.test(word);
  const wanted = [
    ...OPENING_TEXT,
    ...COLOUR_NAMES,
    ...COLOUR_NAMES.map((name) => `${name}n`),
    ...CONTAINER_NAMES,
  ];
  return Object.fromEntries(
    [...new Set(wanted)].filter(isWord).map((word) => {
      const at = WORDS.indexOf(word);
      const list = takeAt(lists, at);
      const near = WORDS.map((other, index) => ({
        other,
        closeness: dot(list, takeAt(lists, index)) / takeAt(lengths, at) / takeAt(lengths, index),
      }))
        .filter(({ other }) => other !== word && isWord(other))
        .toSorted((one, two) => two.closeness - one.closeness)
        .slice(0, 5)
        .map(({ other }) => other);
      return [word, near];
    }),
  );
}

const JOINS = 600;

/**
 * Cuts a word into pieces as large models do. The pieces come from the German texts of this app:
 * again and again the two neighbours that stand side by side most often are joined.
 */
async function cutIntoPieces(word: string) {
  const source = fileURLToPath(new URL("../src/", import.meta.url));
  const files = (await readdir(source, { recursive: true }))
    .filter((name) => /\.tsx?$/.test(name) && !name.includes(".test."))
    .toSorted();
  const texts: string[] = [];
  for (const name of files) {
    const code = await readFile(join(source, name), "utf8");
    const withoutComments = code.replaceAll(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, " ");
    for (const match of withoutComments.matchAll(/"([^"\n]{12,})"|>([^<>{}]{12,})</g)) {
      const text = (match[1] ?? match[2] ?? "").replaceAll(/\s+/g, " ").trim();
      if (/ (der|die|das|und|ein|ist|nicht|mit|von|auf|den|zu|im|in) /.test(text)) texts.push(text);
    }
  }
  const counts = new Map<string, number>();
  for (const [found] of texts.join(" ").matchAll(/\p{L}+/gu)) {
    counts.set(found, (counts.get(found) ?? 0) + 1);
  }
  const list = [...counts].map(([text, count]) => ({ pieces: Array.from(text), count }));
  const joinPair = (pieces: string[], first: string, second: string) => {
    for (let i = 0; i + 1 < pieces.length; i += 1) {
      if (pieces[i] === first && pieces[i + 1] === second) pieces.splice(i, 2, first + second);
    }
  };
  const own = Array.from(word);
  for (let round = 0; round < JOINS; round += 1) {
    const pairs = new Map<string, number>();
    for (const { pieces, count } of list) {
      for (let i = 0; i + 1 < pieces.length; i += 1) {
        const pair = `${pieces[i] ?? ""} ${pieces[i + 1] ?? ""}`;
        pairs.set(pair, (pairs.get(pair) ?? 0) + count);
      }
    }
    const [best] = [...pairs].reduce((most, pair) => (pair[1] > most[1] ? pair : most), ["", 1]);
    const [first, second] = best.split(" ");
    if (first === undefined || second === undefined) break;
    for (const { pieces } of list) joinPair(pieces, first, second);
    joinPair(own, first, second);
  }
  return { word, pieces: own, joins: JOINS, letters: texts.join("").length };
}

const round5 = (value: number): number => Math.round(value * 1e5) / 1e5;

/** What the overview shows without calculating anything. */
function growOpening(machine: Machine) {
  const nodes: TreeNode[] = [];
  finish(growTree(machine, OPENING_TEXT, { least: 0.004, depth: 12 }, nodes));
  // A clock that stands still, because here is always time to measure all words.
  const { values } = finish(measureInfluence(machine, OPENING_TEXT, () => 0));
  return {
    tree: {
      begin: OPENING_TEXT,
      nodes: nodes.map((node) => ({ ...node, probability: round5(node.probability) })),
    },
    influence: Array.from(values, round4),
  };
}

const MANY_WORDS = 3_000_000;

async function measure(): Promise<void> {
  const eras = {
    "1948": finish(countWords()),
    "2003": await loadMachine("window"),
    "2014": await loadMachine("memory"),
    "2017": await loadMachine("transformer"),
  };
  const byEra = <Result>(
    work: (machine: Machine) => Result,
  ): Record<keyof typeof eras, Result> => ({
    "1948": work(eras["1948"]),
    "2003": work(eras["2003"]),
    "2014": work(eras["2014"]),
    "2017": work(eras["2017"]),
  });
  const memory = eras["2014"];
  const transformer = eras["2017"];
  const variants = {
    transformer,
    guessing: await loadMachine("guessing"),
    strict: await loadMachine("strict"),
  };
  const thinking = measureRiddles(await loadMachine("thinking"));
  const rewarded = measureRiddles(await loadMachine("thinkingRewarded"));
  const opening = byEra(measureOpening);
  const stories = byEra(measureStories);
  const pick = <Name extends string>(
    from: Record<keyof typeof eras, Record<Name, number>>,
    name: Name,
  ) => ({
    "1948": from["1948"][name],
    "2003": from["2003"][name],
    "2014": from["2014"][name],
    "2017": from["2017"][name],
  });

  const { training } = await readReport();
  if (!training) throw new Error("Nothing has been trained yet");
  const ids = Object.keys(NET_PLANS) as NetId[];
  const report: MeasuredFile = {
    measuredAt: new Date().toISOString().slice(0, 10),
    training,
    numbers: Object.fromEntries(
      ids.map((id) => [id, countNumbers(NET_PLANS[id])]),
    ) as MeasuredFile["numbers"],
    trials: TRIALS,
    shares: pick(opening, "share"),
    means: pick(opening, "mean"),
    medians: pick(opening, "median"),
    choices: pick(stories, "choices"),
    allRight: pick(stories, "allRight"),
    countedMore: {
      words: MANY_WORDS,
      share: round4(measureShare(finish(countWords(MANY_WORDS)), OPENING_TEXT, ANSWER)),
    },
    load: { memory: measureLoad(memory), transformer: measureLoad(transformer) },
    distance: { memory: measureDistance(memory), transformer: measureDistance(transformer) },
    notes: { memory: measureNotes(memory), transformer: measureNotes(transformer) },
    layers: {
      afterIm: measureLayers(transformer, [...OPENING_TEXT, "im"]),
      afterColour: measureLayers(transformer, [...OPENING_TEXT, "im", "blauen"]),
    },
    exchanges: measureExchanges(transformer),
    riddles: {
      direct: thinking.direct,
      thought: thinking.thought,
      thinksBefore: thinking.thinks,
      thinksAfter: rewarded.thinks,
    },
    owners: Object.fromEntries(
      SHIPS.map(({ name }) => [
        name,
        {
          transformer: measureOwner(variants.transformer, name),
          guessing: measureOwner(variants.guessing, name),
          strict: measureOwner(variants.strict, name),
        },
      ]),
    ),
    pieces: await cutIntoPieces("Datenautobahn"),
    neighbours: findNeighbours(await readNet("window")),
  };
  await writeJson("report.json", report, 2);
  await writeJson(
    "opening.json",
    (["1948", "2003", "2014", "2017"] as const).map((era): OpeningTree => ({
      era,
      ...growOpening(eras[era]),
      share: opening[era].share,
      mean: opening[era].mean,
    })),
  );
  const { trials, shares, means, medians, load, distance, riddles, exchanges } = report;
  console.log({ trials, shares, means, medians, load, distance, riddles, exchanges });
}

const ORDER: readonly NetId[] = [
  "window",
  "memory",
  "transformer",
  "guessing",
  "strict",
  "thinking",
  "thinkingRewarded",
  "noise",
];

async function main(): Promise<void> {
  await mkdir(DATA, { recursive: true });
  const [command = "", trialRounds, trialFile] = process.argv.slice(2);
  // Hours of calculation should not get in the way of whoever works on this computer.
  setPriority(constants.priority.PRIORITY_LOW);
  const id = ORDER.find((name) => name === command);
  if (id && trialRounds && trialFile && !isRewarded(id)) {
    const { net } = await teach(id, Number(trialRounds));
    await writeFile(trialFile, new Uint8Array(Float32Array.from(net).buffer));
  } else if (id) {
    await train(id);
  } else if (command === "all") {
    for (const each of ORDER) await train(each);
    await measure();
  } else if (command === "report") {
    await measure();
  } else {
    throw new Error(`Say one of: all, report, ${ORDER.join(", ")}`);
  }
}

if (isMainThread) await main();
else serve(workerData as Post);
