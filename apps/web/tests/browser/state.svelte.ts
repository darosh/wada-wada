/** Props of a mounted component that a test can change. */
export function props<T extends object>(initial: T): T {
  const state = $state(initial)
  return state
}
