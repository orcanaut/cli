// Two numbers of a report beside each other, the previous one first. The change beside them is the plain change between the two, so they are
// written the shortest way that lets a reader work it out: "$0.037 → $0.034, −8%", never "$0.04 → $0.03".

/** The plain change in percent; undefined without a previous number. */
export const plainChange = (previous: unknown, now: unknown) => (typeof previous === "number" && previous && typeof now === "number" ? 100 * (now / previous - 1) : undefined);

/** One way to write a number: its text, and the number the text says. */
interface Way { text: (x: number) => string; value: (x: number) => number }
export type Pair = (previous: unknown, now: unknown) => [string, string];

const pairOf = (...ways: [Way, ...Way[]]): Pair => (a, b) => {
  const say = (w: Way, x: unknown) => (typeof x === "number" ? w.text(x) : "n/a"), real = plainChange(a, b);
  // within a point of the real change, or a twentieth of a large one; under half a percent there is no change to tell
  const fits = (w: Way) => { const shown = plainChange(w.value(a as number), w.value(b as number)); return shown !== undefined && shown !== 0 && Math.abs(shown - real!) <= Math.max(1, Math.abs(real!) / 20); };
  const way = real === undefined || Math.abs(real) < 0.5 ? ways[0] : ways.find(fits) ?? ways.at(-1)!;
  return [say(way, a), say(way, b)];
};

const decimals = (n: number, unit = ""): Way => ({ text: (x) => unit + x.toFixed(n), value: (x) => Number(x.toFixed(n)) });
const two = (x: number | string, width = 2) => String(x).padStart(width, "0");
const seconds = (ms: number) => Math.round(ms / 1000), tenths = (ms: number) => Math.round(ms / 100) / 10;

export const usdPair = pairOf(decimals(2, "$"), decimals(3, "$"), decimals(4, "$"), decimals(5, "$"), decimals(6, "$"));
export const stepsPair = pairOf(decimals(1), decimals(2), decimals(3));
/** "2m 29s", or with tenths of a second: "1m 10.4s". */
export const timePair = pairOf(
  { text: (ms) => (seconds(ms) >= 60 ? `${Math.floor(seconds(ms) / 60)}m ${two(seconds(ms) % 60)}s` : `${seconds(ms)}s`), value: seconds },
  { text: (ms) => (tenths(ms) >= 60 ? `${Math.floor(tenths(ms) / 60)}m ${two((tenths(ms) % 60).toFixed(1), 4)}s` : `${tenths(ms).toFixed(1)}s`), value: tenths });
