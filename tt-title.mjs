// tt-title.mjs: the title of a document, shared by the server (index.ts) and the page. Pure: no DOM, no database.
// The first markdown heading of the text, else the file name. A leading `---` frontmatter block is skipped so a
// `# comment` inside the YAML is not taken for a heading.
const HEADING = /^ {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/;
export const TITLE_MAX = 160;

const clip = (s) => (s.length > TITLE_MAX ? `${s.slice(0, TITLE_MAX - 1)}…` : s);

/** The file name: the part of `sourceFile` after the last `/` (or `\`). */
export function fileName(sourceFile) {
  const parts = String(sourceFile ?? '').split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/** Title from the head of a document's text; `fallback` is the source file. Never empty: 'untitled' at worst. */
export function titleOf(text, sourceFile) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, k) => k > 0 && l.trim() === '---');
    if (end > 0) i = end + 1;
  }
  let fence = false;
  for (; i < lines.length; i++) {
    if (/^ {0,3}(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence) continue;
    const m = HEADING.exec(lines[i]);
    if (m && m[1].trim()) return clip(m[1].trim());
  }
  return clip(fileName(sourceFile)) || 'untitled';
}
