/** The pictures of the node types, by type: `assets/icons/<type>.svg`. */
const icons: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../assets/icons/*.svg', {
      eager: true,
      query: '?url',
      import: 'default',
    }),
  ).map(([path, url]) => [
    path
      .split('/')
      .pop()!
      .replace(/\.svg$/, ''),
    url,
  ]),
)

/** Types that share the picture of another. */
const SHARED: Record<string, string> = { CompositeSource: 'Composite', CompositeFX: 'Composite' }

/** The address of the picture of a type, or none. */
export const iconOf = (type: string): string | undefined => icons[SHARED[type] ?? type]
