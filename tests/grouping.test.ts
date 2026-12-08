import { describe, expect, test } from 'bun:test';
import { filesText, groupHits, keyAction, stepIndex } from '../tt-core.mjs';

const hit = (id: string, file: string, extra: object = {}) => ({ id, source_file: file, type: 'learning', project: 'p', title: id, ...extra });

describe('groupHits: one entry per file', () => {
  test('chunks of one file collapse into the first hit, with the ids of all and a count', () => {
    const g = groupHits([hit('a#0', 'x/a.md'), hit('b#0', 'x/b.md'), hit('a#1', 'x/a.md'), hit('a#2', 'x/a.md')]);
    expect(g.map((x) => [x.id, x.chunks, x.ids])).toEqual([['a#0', 3, ['a#0', 'a#1', 'a#2']], ['b#0', 1, ['b#0']]]);
  });
  test('the order is the order files first appear (relevance order is kept), and the first hit supplies the fields', () => {
    const g = groupHits([hit('z', 'z.md', { title: 'Z best' }), hit('y', 'y.md'), hit('z2', 'z.md', { title: 'Z other' })]);
    expect(g.map((x) => x.id)).toEqual(['z', 'y']);
    expect(g[0].title).toBe('Z best');
  });
  test('different files with the same name in different folders stay apart; a hit with no file is its own entry', () => {
    const g = groupHits([hit('1', 'a/n.md'), hit('2', 'b/n.md'), hit('3', ''), hit('4', '')]);
    expect(g.length).toBe(4);
  });
  test('does not change the hits it is given; no hits, no groups', () => {
    const h = [hit('a#0', 'a.md'), hit('a#1', 'a.md')];
    groupHits(h);
    expect(h).toEqual([hit('a#0', 'a.md'), hit('a#1', 'a.md')]);
    expect(groupHits([])).toEqual([]);
  });
  test('the counts add back up to the hits', () => {
    const raw = Array.from({ length: 40 }, (_, i) => hit(`h${i}`, `f${i % 7}.md`));
    const g = groupHits(raw);
    expect(g.length).toBe(7);
    expect(g.reduce((a, x) => a + x.chunks, 0)).toBe(40);
    expect(g.flatMap((x) => x.ids).sort()).toEqual(raw.map((x) => x.id).sort());
  });
});

describe('filesText and stepIndex', () => {
  test('"396 documents in 141 files", with the singular', () => {
    expect(filesText(396, 141)).toBe('396 documents in 141 files');
    expect(filesText(1, 1)).toBe('1 document in 1 file');
    expect(filesText(514602, 2)).toBe('514,602 documents in 2 files');
  });
  test('stepIndex steps through the chunks and stops at both ends', () => {
    expect(stepIndex(0, 3, 1)).toBe(1);
    expect(stepIndex(2, 3, 1)).toBe(2);
    expect(stepIndex(0, 3, -1)).toBe(0);
    expect(stepIndex(1, 3, -1)).toBe(0);
    expect(stepIndex(0, 1, 1)).toBe(0);
    expect(stepIndex(0, 0, 1)).toBe(0);
  });
  test('[ and ] step the chunks of the open document; typing in the search box keeps its brackets', () => {
    const k = (key: string) => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false });
    expect(keyAction(k('['), false)).toBe('chunk-back');
    expect(keyAction(k(']'), false)).toBe('chunk-forward');
    expect(keyAction(k('['), true)).toBeNull();
  });
});
