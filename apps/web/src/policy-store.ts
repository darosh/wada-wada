// The security policy that the user keeps in the browser: see `policy.ts` of the sandbox.
import { DEFAULT_POLICY, parsePolicy, type PolicyLine } from '@wada-wada/sandbox'

const KEY = 'wada-wada:policy'

/** The text of the policy: what was saved, or the defaults. Never throws: storage may be off. */
export function loadPolicyText(): string {
  try {
    return localStorage.getItem(KEY) ?? DEFAULT_POLICY
  } catch {
    return DEFAULT_POLICY
  }
}

export function savePolicyText(text: string): void {
  try {
    localStorage.setItem(KEY, text)
  } catch {
    // the policy then holds for this visit only, as the defaults
  }
}

/** Back to the defaults, which are not stored: a later release may change them. */
export function resetPolicy(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing was kept
  }
}

export function currentPolicy(): PolicyLine[] {
  return parsePolicy(loadPolicyText()).lines
}

/** Adds a line to the policy, which becomes a saved one if it was the defaults. */
export function addLine(line: string): void {
  const text = loadPolicyText()
  savePolicyText(`${text}${text.endsWith('\n') ? '' : '\n'}${line}\n`)
}
