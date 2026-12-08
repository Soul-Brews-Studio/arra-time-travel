// How the page uses sound: off by default, remembered, started only from a user action, stopped when it should be.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CSS } from '../tt-css.mjs';

const page = readFileSync(join(import.meta.dir, '..', 'time.mjs'), 'utf8');
const manifest = JSON.parse(readFileSync(join(import.meta.dir, '..', 'plugin.json'), 'utf8'));

describe('the sound toggle', () => {
  test('a button beside Play, labelled "Sound on/off", with aria-pressed, off unless the saved value is exactly "1"', () => {
    expect(page).toMatch(/const soundBtn = h\('button', \{ class: `tt-btn snd/);
    expect(page).toMatch(/'aria-label': 'Sound on\/off', 'aria-pressed': String\(soundOn\)/);
    expect(page).toMatch(/playBtn, soundBtn\)/);
    expect(page).toMatch(/localStorage\.getItem\(SOUND_KEY\) === '1'/);
    expect(page).toMatch(/SOUND_KEY = 'tt-sound'/);
    expect(page).toMatch(/localStorage\.setItem\(SOUND_KEY, on \? '1' : '0'\)/);
  });
  test('the choice is saved with localStorage guarded: a browser that refuses it just forgets', () => {
    expect(page).toMatch(/try \{ localStorage\.setItem/);
    expect(page).toMatch(/try \{ return localStorage\.getItem/);
  });
  test('it is a button, so it has the hand and the page\'s dark styles; the icon is built as elements', () => {
    expect(CSS).toMatch(/\.tt button,\.tt-ctl button,\.tt svg\.tl\{cursor:pointer\}/);
    expect(CSS).toMatch(/\.tt-btn\.snd\{/);
    expect(readFileSync(join(import.meta.dir, '..', 'tt-ui.mjs'), 'utf8')).toMatch(/export function speakerIcon\(on\)/);
  });
});

describe('when it sounds and when it stops', () => {
  test('the audio context is made only from the toggle (a click) or inside play(), which a step, an arrow key or Play calls: never at mount', () => {
    expect([...page.matchAll(/sound\.enable\(\)/g)].length).toBe(1);
    expect(page).toMatch(/if \(on\) \{ sound\.enable\(\); playDay\(day\); \}/);
    expect(page).not.toMatch(/createSound\(\)\.enable|sound\.enable\(\);\s*boot/);
  });
  test('a step of Play and an arrow key play the day; a click on the timeline, a search hit or the undated button does not', () => {
    expect([...page.matchAll(/chord: true/g)].length).toBe(3);   // step(), Play's restart, Play's tick
    expect(page).toMatch(/onPick: \(d\) => selectDay\(d\)/);
    expect(page).toMatch(/onclick: \(\) => selectDay\(UNDATED\)/);
    expect(page).toMatch(/if \(chord\) playDay\(d\)/);
    expect(page).toMatch(/const playDay = \(d\) => \{ if \(soundOn\) sound\.play\(chordFor\(d, rows\.get\(d\), range, hitDays\.has\(d\)\)\); \}/);
  });
  test('it stops when Play stops, when the page unmounts and when the tab is hidden', () => {
    expect(page).toMatch(/function stopPlay\(\) \{[^\n]*sound\.stop\(\)/);
    expect(page).toMatch(/dispose\(\) \{\s*disposed = true; stopPlay\(\); sound\.dispose\(\)/);
    expect(page).toMatch(/document\.addEventListener\('visibilitychange', onVisible\)/);
    expect(page).toMatch(/document\.removeEventListener\('visibilitychange', onVisible\)/);
    expect(page).toMatch(/const onVisible = \(\) => sound\.hidden\(document\.hidden\)/);
  });
  test('the two sound modules are in ui[], so Studio serves them', () => {
    expect(manifest.ui).toContain('tt-sound-map.mjs');
    expect(manifest.ui).toContain('tt-sound.mjs');
  });
});
