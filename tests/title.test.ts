import { describe, expect, test } from 'bun:test';
import { TITLE_MAX, fileName, titleOf } from '../tt-title.mjs';

describe('titleOf: first markdown heading, else the file name', () => {
  test('takes the first heading of any level', () => {
    expect(titleOf('# One\n\n## Two', 'a/b.md')).toBe('One');
    expect(titleOf('text first\n### Deep one\n# Later', 'a/b.md')).toBe('Deep one');
    expect(titleOf('   ## indented up to three spaces', 'a/b.md')).toBe('indented up to three spaces');
  });
  test('strips closing hashes and trims', () => {
    expect(titleOf('##   Spaced out   ##  ', 'x.md')).toBe('Spaced out');
  });
  test('is not fooled by a hash that is not a heading', () => {
    expect(titleOf('#hashtag\n####### seven\n    # four spaces (code)\nplain', 'dir/note.md')).toBe('note.md');
  });
  test('skips YAML frontmatter and fenced code', () => {
    expect(titleOf('---\ntitle: x\n# a yaml comment\n---\n# Real', 'f.md')).toBe('Real');
    expect(titleOf('```sh\n# not a heading\n```\n# After the fence', 'f.md')).toBe('After the fence');
    expect(titleOf('---\n# never closed', 'f.md')).toBe('never closed');
  });
  test('handles CRLF and Thai text', () => {
    expect(titleOf('# หัวข้อ ภาษา ไทย\r\nbody', 'f.md')).toBe('หัวข้อ ภาษา ไทย');
  });
  test('falls back to the file name (last path segment), then to "untitled"', () => {
    expect(titleOf('no heading', 'ψ/memory/learnings/2026-03-01_slug.md')).toBe('2026-03-01_slug.md');
    expect(titleOf(null, 'C:\\vault\\note.md')).toBe('note.md');
    expect(titleOf('', '')).toBe('untitled');
    expect(titleOf(undefined, undefined)).toBe('untitled');
  });
  test('clips a very long heading', () => {
    const t = titleOf(`# ${'w'.repeat(500)}`, 'f.md');
    expect(t.length).toBe(TITLE_MAX);
    expect(t.endsWith('…')).toBe(true);
  });
  test('fileName', () => {
    expect(fileName('a/b/c.md')).toBe('c.md');
    expect(fileName('c.md')).toBe('c.md');
    expect(fileName('a/b/')).toBe('b');
  });
});
