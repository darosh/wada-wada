import raw from '../../../../FILE_FORMAT.md?raw'

export interface FormatSection {
  /** The key it comes under: `formatIntro`, `formatComposites`… */
  name: string
  title: string
  text: string
}

/** Short names for the sections of the file; one that is not here is named from its heading. */
const NAMES: Record<string, string> = {
  'The output device': 'formatOutput',
  'Several files in one': 'formatMultiple',
  'Composite labels': 'formatLabels',
  'Layout blocks': 'formatLayout',
  'App specific routing': 'formatRouting',
  '`@wada-wada/runtime`': 'formatRuntime',
}

const named = (title: string) =>
  NAMES[title] ??
  `format${title
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join('')}`

/**
 * Cuts the text at its headings of the second and third level, those inside a code block left
 * alone: the part before the first is the intro.
 */
export function sectionsOf(text: string): FormatSection[] {
  const sections: FormatSection[] = []
  let current: { title: string; lines: string[] } = { title: 'Intro', lines: [] }
  let fenced = false
  const close = () =>
    sections.push({
      name: sections.length ? named(current.title) : 'formatIntro',
      title: current.title,
      text: current.lines.join('\n').trim(),
    })
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) fenced = !fenced
    if (!fenced && /^#{2,3} /.test(line)) {
      close()
      current = { title: line.replace(/^#+ /, '').trim(), lines: [line] }
    } else current.lines.push(line)
  }
  close()
  return sections
}

/** The file format, in sections. */
export const formatSections = sectionsOf(raw)
