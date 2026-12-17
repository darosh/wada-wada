// The short text that a class of the code asks to be shown on its nodes, in place of a picture.

/**
 * The `@label` of each class that has one in the comment right above it, by class name:
 *
 *     /** @label |x| *\/
 *     class Rectify extends Shaper {}
 */
export function classLabels(code: string): Record<string, string> {
  const labels: Record<string, string> = {}
  const found = /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*(?:export\s+)?(?:default\s+)?class\s+([\w$]+)/g
  for (const [, comment, name] of code.matchAll(found)) {
    const text = /@label[ \t]+([^\r\n]*?)[ \t]*(?:\r?\n|$)/
      .exec(comment!)?.[1]
      ?.replace(/^\*\s*/, '')
    if (text) labels[name!] = text.trim()
  }
  return labels
}
