// The rules this repo keeps: no HTML injection from document text, every file within 250 lines, and a manifest that matches the files.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' || e.name.startsWith('.') ? [] : e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
const all = files(root);
const text = (f: string) => readFileSync(f, 'utf8');
const manifest = JSON.parse(text(join(root, 'plugin.json')));

describe('no HTML injection', () => {
  test('no page module writes markup: no innerHTML, outerHTML, insertAdjacentHTML, document.write, DOMParser, eval', () => {
    const pages = all.filter((f) => f.endsWith('.mjs'));
    expect(pages.length).toBeGreaterThan(5);
    for (const f of pages) expect(text(f).replace(/\/\/.*$/gm, '')).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|\beval\(|new Function/);
  });
  test('the reader puts the document text in a text node', () => {
    const src = text(join(root, 'tt-reader.mjs'));
    expect(src).toMatch(/h\('pre', \{\}, /);
    expect(text(join(root, 'tt-css.mjs'))).toMatch(/white-space:pre-wrap/);
  });
});

describe('files stay within 250 lines', () => {
  test.each(all.filter((f) => /\.(mjs|ts|md|json|ya?ml)$|justfile$/.test(f)).map((f) => [f.slice(root.length + 1), f]))('%s', (_n, f) => {
    expect(text(f as string).split('\n').length).toBeLessThanOrEqual(250);
  });
});

describe('plugin.json matches the files', () => {
  test('identity, tier, entry; provides is left to be derived', () => {
    expect([manifest.name, manifest.tier, manifest.entry]).toEqual(['time-travel', 'extra', './index.ts']);
    expect(manifest.version).toMatch(/^\d{2}\.\d{1,2}\.\d{1,2}-alpha\.\d+$/); // CalVer yy.m.d-alpha.HMM (scripts/calver.ts)
    expect('provides' in manifest).toBe(false);
    expect(manifest.menu).toEqual([{ section: 'memory', label: 'Time', path: '/map?view=time' }]);
    expect(manifest.pages).toEqual([{ path: '/map?view=time', mjs: 'time.mjs' }]);
  });
  test('every module the page imports is named in ui[] (or is the page), and every ui[] file exists', () => {
    const named = new Set<string>([...manifest.ui, 'time.mjs']);
    for (const f of all.filter((x) => x.endsWith('.mjs'))) {
      const name = f.slice(root.length + 1);
      expect(named.has(name)).toBe(true);
      for (const m of text(f).matchAll(/from '\.\/([^']+)'/g)) expect(named.has(m[1])).toBe(true);
    }
    for (const f of manifest.ui) expect(existsSync(join(root, f))).toBe(true);
  });
  test('every apiRoute is a static /api/plugins/time-travel/* GET path whose handler index.ts exports', async () => {
    const index = await import('../index.ts');
    expect(manifest.apiRoutes.map((r: any) => r.path)).toEqual(['/api/plugins/time-travel/days', '/api/plugins/time-travel/day', '/api/plugins/time-travel/when']);
    for (const r of manifest.apiRoutes) { expect(r.methods).toEqual(['GET']); expect(typeof (index as any)[r.handler]).toBe('function'); }
  });
  test('the page asks for exactly the paths the manifest serves', () => {
    const data = text(join(root, 'tt-data.mjs'));
    for (const r of manifest.apiRoutes) expect(data).toContain(r.path.replace('/api/plugins/time-travel', '${BASE}'));
  });
});
