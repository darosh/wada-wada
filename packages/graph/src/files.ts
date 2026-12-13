export interface Section {
  file: string
  source: string
  /** Where the section starts in the whole document: characters and lines before it. */
  offset: number
  lineOffset: number
}

/** Splits `/// name` sections. Text before the first marker belongs to index.js. */
export function splitFiles(document: string): Section[] {
  const marker = /^\/\/\/[ \t]+(\S+)[ \t\r]*$/gm
  const found = [...document.matchAll(marker)].map((m) => ({
    file: m[1]!,
    markerStart: m.index,
    offset: Math.min(m.index + m[0].length + 1, document.length),
  }))
  const starts = [{ file: 'index.js', markerStart: 0, offset: 0 }, ...found]
  const sections = starts.map(({ file, offset }, i) => ({
    file,
    offset,
    lineOffset: document.slice(0, offset).split('\n').length - 1,
    source: document.slice(offset, starts[i + 1]?.markerStart ?? document.length),
  }))
  // the implicit index.js is dropped when a marker takes its place
  const implicit = sections[0]!
  const replaced = !implicit.source.trim() && found.some((s) => s.file === 'index.js')
  return replaced ? sections.slice(1) : sections
}
