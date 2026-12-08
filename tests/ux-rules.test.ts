// Nat's UX rules for this page, as checks on the source: scrollbars, the hand, four-sided colour, the spacing scale,
// no sideways scroll (min-width: 0), and stable panels. tests/ux-rules.test.ts reads the CSS and the modules; the
// browser pass (390 / 768 / 1440 px) is in the README's checklist.
import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fit } from '../tt-core.mjs';
import { CSS } from '../tt-css.mjs';

const root = join(import.meta.dir, '..');
const mjs = readdirSync(root).filter((f) => f.endsWith('.mjs'));
const src = (f: string) => readFileSync(join(root, f), 'utf8');

describe('dark scrollbars, scoped to the page', () => {
  test('thin Firefox-style scrollbars and the full ::-webkit-scrollbar set, 10px, transparent track', () => {
    expect(CSS).toMatch(/\.tt,\.tt \*,\.tt-ctl \*\{scrollbar-width:thin;scrollbar-color:var\(--thumb\) transparent\}/);
    for (const part of ['', '-track', '-corner', '-thumb', '-thumb:hover']) expect(CSS).toContain(`.tt ::-webkit-scrollbar${part}{`);
    expect(CSS).toMatch(/::-webkit-scrollbar\{width:10px;height:10px;background:transparent\}/);
    expect(CSS).toMatch(/::-webkit-scrollbar-track\{background:transparent\}/);
  });
  test('every webkit scrollbar rule starts at .tt, and no scrollbar is ever hidden', () => {
    for (const m of CSS.matchAll(/([^{}]*)::-webkit-scrollbar[^{]*\{/g)) expect(m[1].trim().startsWith('.tt')).toBe(true);
    expect(CSS).not.toMatch(/scrollbar-width:\s*none|::-webkit-scrollbar[^{]*\{[^}]*display:\s*none/);
  });
  test('the thumb is a little lighter than the panel and lighter again on hover', () => {
    const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255; };
    const thumb = /--thumb:(#[0-9a-f]{6})/.exec(CSS)![1], hover = /--thumb-hover:(#[0-9a-f]{6})/.exec(CSS)![1];
    expect(lum(thumb)).toBeGreaterThan(lum('#0e1016') + 0.08);   // the reader's panel colour
    expect(lum(hover)).toBeGreaterThan(lum(thumb));
  });
  test('every scroll area has its own scroll rule inside the root: list, results, reader, timeline', () => {
    for (const sel of ['.tt-col{', '.tt-reader .scroll{', '.tt-scroll{']) expect(CSS).toContain(sel);
    expect(/\.tt-col\{[^}]*overflow:auto/.test(CSS) && /\.tt-scroll\{[^}]*overflow-x:auto/.test(CSS) && /\.tt-reader \.scroll\{[^}]*overflow:auto/.test(CSS)).toBe(true);
  });
});

describe('the hand on everything clickable', () => {
  test('buttons and the timeline get cursor:pointer; a disabled button does not', () => {
    expect(CSS).toMatch(/\.tt button,\.tt-ctl button,\.tt svg\.tl\{cursor:pointer\}/);
    expect(CSS).toMatch(/\.tt button:disabled\{cursor:default\}/);
  });
  test('a click handler sits only on a button or on the svg that has role=button, tabindex and a key handler', () => {
    for (const f of mjs) {
      for (const m of src(f).matchAll(/h\('(\w+)',\s*\{[^}]*\bonclick\b/g)) expect([f, m[1]]).toEqual([f, 'button']);
      for (const m of src(f).matchAll(/(\w+)\.addEventListener\('click'/g)) expect([f, m[1]]).toEqual([f, 'root']);   // the timeline's svg
    }
    const tl = src('tt-timeline.mjs');
    expect(tl).toMatch(/role: 'button', tabindex: '0'/);
    expect(tl).toMatch(/root\.addEventListener\('keydown'/);
  });
});

describe('colour on all four sides, never a stripe', () => {
  test('no border-left or border-top anywhere; borders are shorthand (all sides) with a radius', () => {
    expect(CSS).not.toMatch(/border-(left|top|inline-start|block-start)\s*:/);
    for (const sel of ['.tt-col{', '.tt-reader{', '.tt-tip{', '.tt-seg{', '.tt-search{']) {
      const rule = CSS.slice(CSS.indexOf(sel)).split('}')[0];
      expect(rule).toMatch(/\bborder:1px solid/);
      expect(rule).toMatch(/border-radius:/);
    }
    expect(/\.row\[aria-current=true\]\{[^}]*border-color/.test(CSS)).toBe(true);   // a coloured row recolours its whole ring
  });
  test('type chips are tinted pills', () => {
    expect(CSS).toMatch(/\.chip\{[^}]*border-radius:999px[^}]*background:color-mix/);
  });
});

describe('spacing uses 4 / 8 / 12 / 16 / 24 / 32 / 48 px', () => {
  const SCALE = new Set([0, 4, 8, 12, 16, 24, 32, 48]);
  const PROPS = /(?:^|[;{}\s])(margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left|margin-\w+|padding-\w+|--col|--edge)\s*:([^;}]*)/g;
  test('every px number in a margin, padding, gap or offset is on the scale, or its line says why', () => {
    const bad: string[] = [];
    for (const line of CSS.split('\n')) {
      if (line.includes('/*')) continue;   // a one-line comment explains the number
      for (const m of line.matchAll(PROPS)) for (const n of m[2].matchAll(/(-?\d+(?:\.\d+)?)px/g)) if (!SCALE.has(Math.abs(+n[1]))) bad.push(`${m[1]}: ${n[1]}px in ${line.slice(0, 60)}`);
    }
    expect(bad).toEqual([]);
  });
  test('the page adds no max-width and no outer margin; it takes the column edge from brain-view / SceneBar', () => {
    expect(/\.tt\{[^}]*max-width/.test(CSS)).toBe(false);
    expect(/\.tt\{[^}]*margin:/.test(CSS)).toBe(false);
    expect(CSS).toContain('--col:max(24px,calc((100% - 1200px) / 2 + 24px))');
    expect(src('time.mjs')).toMatch(/host\.title\?\.\(\{ title: 'time travel'/);
    expect(src('time.mjs')).not.toMatch(/h\('h1'/);
  });
});

describe('no sideways scroll', () => {
  test('the root, the grid and the columns can shrink (min-width: 0), long text wraps or ellipsizes', () => {
    expect(CSS).toMatch(/\.tt\{[^}]*min-width:0/);
    for (const sel of ['.tt > *{', '.tt-main{', '.tt-col{', '.row{', '.hit-r{', '.tt-nav{', '.tt-reader{']) expect(CSS.slice(CSS.indexOf(sel)).split('}')[0]).toMatch(/min-width:0/);
    expect(CSS).toMatch(/\.row \.ttl\{[^}]*text-overflow:ellipsis/);
    expect(CSS).toMatch(/\.tt-reader pre\{[^}]*overflow-wrap:anywhere/);
    expect(CSS).toMatch(/\.tt-main\.has-q\{grid-template-columns:minmax\(0,440px\) minmax\(0,1fr\)\}/);
  });
});

describe('the search box and the axis labels fit', () => {
  test('in the page the search box is a full-width row; its input can shrink', () => {
    expect(CSS).toMatch(/\.tt > \.tt-ctl\{flex:none;width:100%/);
    expect(CSS).toMatch(/\.tt > \.tt-ctl \.tt-search\{max-width:none/);
    expect(src('time.mjs')).toMatch(/searchPlacement\(ctx\.el\.clientWidth/);
  });
  test('axis labels are placed by placeLabels, not by a percentage that can leave the box', () => {
    expect(src('tt-timeline.mjs')).toMatch(/placeLabels\(/);
    expect(CSS).not.toMatch(/\.tt-months span:nth-child/);
  });
});

describe('stable panels', () => {
  test('loading is a skeleton of rows, not an empty box', () => {
    expect(src('tt-ui.mjs')).toMatch(/kind === 'loading'/);
    expect(CSS).toMatch(/\.sk i\{[^}]*height:32px/);
  });
  test('the day label has a fixed width and the as-of line reserves its height', () => {
    expect(CSS).toMatch(/\.tt-day\{[^}]*\bwidth:192px/);
    expect(CSS).toMatch(/\.tt-asof\{[^}]*min-height:48px/);
  });
});

describe('fit: the timeline takes the page width, and below 2 px a day it scrolls inside its own box', () => {
  test('wide boxes fit, with the day width following', () => {
    expect(fit(360, 1200)).toEqual({ width: 1200, perDay: 1200 / 360, scrolls: false });
    expect(fit(187, 1440).scrolls).toBe(false);
  });
  test('narrow boxes keep 2 px a day and scroll', () => {
    expect(fit(360, 342)).toEqual({ width: 720, perDay: 2, scrolls: true });
    expect(fit(360, 720).scrolls).toBe(false);
    expect(fit(360, 719).scrolls).toBe(true);
  });
  test('degenerate input never gives zero or NaN', () => {
    expect(fit(0, 0)).toEqual({ width: 2, perDay: 2, scrolls: true });
    expect(fit(1, 500)).toEqual({ width: 500, perDay: 500, scrolls: false });
    expect(fit(10, -5).width).toBe(20);
  });
});
