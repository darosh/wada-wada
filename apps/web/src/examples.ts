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
    for (const [path, code] of Object.entries(found)) files[path.replace(/^(\.\.\/)+/, '')] = code
    return
  }
  const base = `${import.meta.env.BASE_URL}examples/`
  const list: string[] = await (await fetch(`${base}index.json`)).json()
  await Promise.all(
    list.map(async (path) => {
      const response = await fetch(base + path.split('/').map(encodeURIComponent).join('/'))
      if (response.ok) files[`examples/${path}`] = await response.text()
    }),
  )
}
