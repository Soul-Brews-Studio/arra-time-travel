import { describe, expect, test } from 'bun:test';
import { ATTACK_MS, MASTER_GAIN, NOTE_MS, PING, RELEASE_MS, SCALE, TIMBRE, VOICE_BUDGET, chordFor, noteFor, noteIndex, rangeOf, voicesFor } from '../tt-sound-map.mjs';

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6 * b;
const inScale = (f: number) => SCALE.some((s) => near(s, f));
const RANGE = { min: 1, max: 6356 };

describe('the scale: C major pentatonic, C3 to C6', () => {
  test('16 notes, ascending, C3 = 130.81 Hz, C6 = 1046.50 Hz, and every octave step doubles', () => {
    expect(SCALE.length).toBe(16);
    expect(SCALE.every((f, i) => i === 0 || f > SCALE[i - 1])).toBe(true);
    expect(SCALE[0]).toBeCloseTo(130.8128, 3);
    expect(SCALE.at(-1)).toBeCloseTo(1046.5023, 3);
    for (let i = 0; i + 5 < SCALE.length; i++) expect(near(SCALE[i + 5], SCALE[i] * 2)).toBe(true);
  });
  test('only the pentatonic degrees C D E G A (no F, no B)', () => {
    const semis = SCALE.map((f) => Math.round(12 * Math.log2(f / SCALE[0])) % 12);
    expect([...new Set(semis)].sort((a, b) => a - b)).toEqual([0, 2, 4, 7, 9]);
  });
});

describe('noteFor: pitch from the number of documents', () => {
  test('never decreases as the count grows, and rises across the range', () => {
    let prev = 0;
    for (let n = 1; n <= 6356; n++) { const f = noteFor(n, 1, 6356); expect(f).toBeGreaterThanOrEqual(prev); prev = f; }
    expect(noteFor(1, 1, 6356)).toBe(SCALE[0]);
    expect(noteFor(6356, 1, 6356)).toBe(SCALE.at(-1)!);
    expect(noteFor(80, 1, 6356)).toBeGreaterThan(noteFor(3, 1, 6356));
  });
  test('is a log scale: equal ratios are equal steps', () => {
    const a = noteIndex(10, 1, 10000), b = noteIndex(100, 1, 10000), c = noteIndex(1000, 1, 10000);
    expect(Math.abs((b - a) - (c - b))).toBeLessThanOrEqual(1);   // whole scale steps, so equal to within one
  });
  test('always a note of the scale, for any count and any range', () => {
    for (const [min, max] of [[1, 6356], [3, 40], [50, 50], [0, 0], [10, 2], [1, 514602]]) for (const n of [-5, 0, 1, 2, 7, 49, 50, 1000, 1e9, NaN]) expect(inScale(noteFor(n as number, min, max))).toBe(true);
  });
  test('counts outside the range are held at its ends; a range of one value is the middle of the scale', () => {
    expect(noteFor(0, 10, 1000)).toBe(SCALE[0]);
    expect(noteFor(1e9, 10, 1000)).toBe(SCALE.at(-1)!);
    expect(noteFor(50, 50, 50)).toBe(SCALE[Math.round(15 / 2)]);
  });
  test('rangeOf: the smallest and largest day, empty days ignored; no days is a single value', () => {
    expect(rangeOf([{ total: 5 }, { total: 0 }, { total: 6356 }, { total: 1 }])).toEqual({ min: 1, max: 6356 });
    expect(rangeOf([])).toEqual({ min: 1, max: 1 });
  });
});

describe('voicesFor: one voice per type present', () => {
  const day = { total: 100, types: { learning: 60, retro: 25, principle: 10, pattern: 5 } };
  test('an empty day has no voices: silence', () => {
    expect(voicesFor({ total: 0, types: {} }, RANGE)).toEqual([]);
    expect(voicesFor({ total: 0, types: { learning: 0 } }, RANGE)).toEqual([]);
    expect(voicesFor(undefined, RANGE)).toEqual([]);
  });
  test('each type has its own wave: learning sine, retro triangle, principle square, pattern sawtooth, other sine', () => {
    const v = Object.fromEntries(voicesFor({ total: 111, types: { learning: 50, retro: 40, principle: 10, pattern: 5, zeta: 6 } }, RANGE).map((x) => [x.type, x.wave]));
    expect(v).toEqual({ learning: 'sine', retro: 'triangle', principle: 'square', pattern: 'sawtooth', zeta: 'sine' });
    expect(Object.values(TIMBRE).map((t) => t.wave)).toEqual(['sine', 'triangle', 'square', 'sawtooth', 'sine']);
  });
  test('only the types present sound, the biggest share first, on the root of the day\'s pitch', () => {
    const v = voicesFor({ total: 30, types: { retro: 10, learning: 20 } }, RANGE);
    expect(v.map((x) => x.type)).toEqual(['learning', 'retro']);
    expect(v[0].freq).toBe(noteFor(30, RANGE.min, RANGE.max));
  });
  test('the voices make a chord inside the scale (the \'other\' voice an octave lower, still the same note names)', () => {
    for (const total of [1, 2, 9, 77, 800, 6356]) for (const types of [{ learning: total }, { learning: total, retro: 1 }, { learning: total, retro: 1, principle: 1, pattern: 1, other: 1 }]) {
      const v = voicesFor({ total, types }, RANGE);
      for (const x of v) expect(inScale(x.type === 'other' ? x.freq * 2 : x.freq)).toBe(true);
      const roots = v.filter((x) => x.type !== 'other').map((x) => x.freq);
      expect(new Set(roots).size).toBe(roots.length);   // no two voices on one note
    }
  });
  test('busier days sound higher (the root of the chord rises with the count)', () => {
    const root = (n: number) => voicesFor({ total: n, types: { learning: n } }, RANGE)[0].freq;
    expect(root(1)).toBeLessThan(root(30));
    expect(root(30)).toBeLessThan(root(2000));
  });
  test('gain follows the type\'s share of the day, the square and the sawtooth sit low, and the gains add up to at most 1', () => {
    const v = voicesFor(day, RANGE), g = Object.fromEntries(v.map((x) => [x.type, x.gain]));
    expect(g.learning).toBeGreaterThan(g.retro);
    expect(g.principle).toBeCloseTo(0.1 * TIMBRE.principle.level * VOICE_BUDGET, 9);   // a tenth of the day, at its low level
    expect(g.pattern).toBeCloseTo(0.05 * TIMBRE.pattern.level * VOICE_BUDGET, 9);
    expect(g.pattern / (5 / 100)).toBeLessThan(g.retro / (25 / 100));          // per share, the sawtooth is quieter than the triangle
    for (const x of v) { expect(x.gain).toBeGreaterThan(0); expect(x.gain).toBeLessThanOrEqual(1); }
    for (const t of [day, { total: 3, types: { learning: 3 } }, { total: 8, types: { pattern: 4, principle: 4 } }, { total: 9, types: { learning: 3, retro: 3, other: 3 } }]) {
      expect(voicesFor(t, RANGE).reduce((a, x) => a + x.gain, 0)).toBeLessThanOrEqual(VOICE_BUDGET + 1e-9);
    }
    expect(VOICE_BUDGET + PING.gain).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe('chordFor: what to play for a day', () => {
  const row = { total: 12, types: { learning: 12 } };
  test('a day with documents plays its voices and no ping; with a search hit it adds the ping (soft, C6, 80 ms)', () => {
    expect(chordFor('2026-03-01', row, RANGE, false).ping).toBeNull();
    const c = chordFor('2026-03-01', row, RANGE, true);
    expect(c.voices.length).toBe(1);
    expect(c.ping).toEqual(PING);
    expect([PING.freq, PING.ms]).toEqual([SCALE.at(-1)!, 80]);
    expect(PING.gain).toBeLessThan(0.2);
  });
  test('an empty day (no row) plays nothing, not even the ping', () => {
    expect(chordFor('2026-03-02', undefined, RANGE, true)).toEqual({ voices: [], ping: null });
    expect(chordFor('2026-03-02', { total: 0, types: {} }, RANGE, true)).toEqual({ voices: [], ping: null });
  });
  test('the undated list never plays', () => {
    expect(chordFor('undated', { total: 288251, types: { learning: 288251 } }, RANGE, true)).toEqual({ voices: [], ping: null });
  });
});

describe('the envelope', () => {
  test('a note is 300 to 450 ms, ends before the next 600 ms step, ramps in about 10 ms and out about 250 ms', () => {
    expect(NOTE_MS).toBeGreaterThanOrEqual(300);
    expect(NOTE_MS).toBeLessThanOrEqual(450);
    expect(NOTE_MS).toBeLessThan(600);
    expect([ATTACK_MS, RELEASE_MS]).toEqual([10, 250]);
    expect(ATTACK_MS + RELEASE_MS).toBeLessThan(NOTE_MS);
    expect(PING.ms).toBeGreaterThan(ATTACK_MS);
  });
  test('the master gain is at most 0.2', () => {
    expect(MASTER_GAIN).toBeLessThanOrEqual(0.2);
    expect(MASTER_GAIN).toBeGreaterThan(0);
  });
});
