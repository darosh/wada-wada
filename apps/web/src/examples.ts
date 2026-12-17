/**
 * The example sources, by their path under `examples/`. In development they come
 * from the folder itself. The production build does not inline them: it carries the
 * files (they may have other licenses than the app) and the page fetches them.
 */
export const files: Record<string, string> = {}

export async function loadExamples(): Promise<void> {
  if (import.meta.env.DEV) {
    const found = import.meta.glob<string>('../../../examples/**/*.js', {
      query: '?raw',
      import: 'default',
      eager: true,
    })

    const sorted = Object.entries(found).toSorted(([aa], [bb]) => {
      const a = aa.replace('../../../examples/', '')
      const b = bb.replace('../../../examples/', '')

      const ad = a.includes('/')
      const bd = b.includes('/')

      if (ad && bd) {
        return a.localeCompare(b)
      } else if (ad) {
        return 1
      } else if (bd) {
        return -1
      }

      return a.localeCompare(b)
    })

    console.log(sorted)

    for (const [path, code] of sorted) {
      files[path.replace(/^(\.\.\/)+/, '')] = code
    }

    return
  }
  const base = `${import.meta.env.BASE_URL}examples/`
  const list: string[] = await (await fetch(`${base}index.json`)).json()

  // Fetch in parallel, but insert in the order of the list: the order of `files` is the
  // order of the menu, and must not depend on which request finishes first.
  const sources = await Promise.all(
    list.map(async (path) => {
      const response = await fetch(base + path.split('/').map(encodeURIComponent).join('/'))
      return response.ok ? await response.text() : undefined
    }),
  )

  for (const [i, path] of list.entries()) {
    const code = sources[i]
    if (code !== undefined) files[`examples/${path}`] = code
  }
}
