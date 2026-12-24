export interface Section {
  file: string
  source: string
  /** Where the section starts in the whole document: characters and lines before it. */
  offset: number
  lineOffset: number
}

const MAIN = 'index.js'
const marker = () => /^\/\/\/[ \t]+(\S+)[ \t\r]*$/gm

/**
 * The name that the document gives itself: a `/// name` line with nothing but space before it.
 * That first section is the main file, whatever its name, and the name is the one of the file
 * for the user (save, menu). Without it, or with `index.js`, the file has no name of its own.
 */
export function fileLabel(document: string): string | undefined {
  const first = marker().exec(document)
  if (!first || document.slice(0, first.index).trim() !== '') return undefined
  return first[1] === MAIN ? undefined : first[1]
}

/**
 * Splits `/// name` sections. Text before the first marker belongs to index.js, and so does the
 * section of a first marker with nothing before it (see `fileLabel`): the main file is always
 * called index.js here.
 */
export function splitFiles(document: string): Section[] {
  const found = [...document.matchAll(marker())].map((m) => ({
    file: m[1]!,
    markerStart: m.index,
    offset: Math.min(m.index + m[0].length + 1, document.length),
  }))
  const labeled = fileLabel(document) !== undefined
  const starts = labeled
    ? found.map((f, i) => (i === 0 ? { ...f, file: MAIN, markerStart: 0 } : f))
    : [{ file: MAIN, markerStart: 0, offset: 0 }, ...found]
  const sections = starts.map(({ file, offset }, i) => ({
    file,
    offset,
    lineOffset: document.slice(0, offset).split('\n').length - 1,
    source: document.slice(offset, starts[i + 1]?.markerStart ?? document.length),
  }))
  // the last of a name wins: a marker for index.js overrides the text before the first one
  return sections.filter((s, i) => !sections.slice(i + 1).some((later) => later.file === s.file))
}
