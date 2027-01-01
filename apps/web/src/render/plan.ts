// What a render takes of a scenario: how long it lasts, and the steps that a render does not do.
import type { Command, Scenario } from '@wada-wada/scenario'

export interface RenderPlan {
  /** How long the video is. */
  seconds: number
  /** What the scenario asks for that a render does not do, with its line. */
  refused: { line: number; message: string }[]
  /** What the render follows: the scenario, or the default one. */
  scenario: Scenario
}

/** The pages' commands that change the patch, or take a recording of their own, and so are not done during a render. */
const refusedPage = new Set(['loadExample', 'record', 'screenshot'])

/** The scenario of a patch that has none: it plays for the length that was asked for, and stops. */
function defaultScenario(seconds: number): Scenario {
  return {
    commands: [
      { line: 1, kind: 'step', step: { action: 'run' }, try: false },
      { line: 2, kind: 'wait', ms: seconds * 1000 },
      { line: 3, kind: 'step', step: { action: 'stop' }, try: false },
    ],
  }
}

const what = (command: Command) =>
  command.kind === 'step' ? command.step.action : command.kind === 'page' ? command.action.do : ''

/**
 * A scenario with a `run` lasts as long as its waits from there to its `stop` (or to its end); speed changes nothing. Without
 * one, or with none of those waits, the video is `defaultSeconds`. After the `run` the patch does not change: a step of the
 * agent API other than `run` and `stop`, and the commands of the page that record or load, are refused.
 */
export function planOf(scenario: Scenario | undefined, defaultSeconds: number): RenderPlan {
  const commands = scenario?.commands ?? []
  const start = commands.findIndex((c) => c.kind === 'step' && c.step.action === 'run')
  if (!scenario || start < 0)
    return { seconds: defaultSeconds, refused: [], scenario: defaultScenario(defaultSeconds) }
  let ms = 0
  const refused: RenderPlan['refused'] = []
  for (const command of commands.slice(start + 1)) {
    if (command.kind === 'step' && command.step.action === 'stop') break
    if (command.kind === 'wait') ms += command.ms
    const bad =
      (command.kind === 'step' && command.step.action !== 'run') ||
      (command.kind === 'page' && refusedPage.has(command.action.do))
    if (bad)
      refused.push({
        line: command.line,
        message: `${what(command)} is not rendered: the patch does not change during a render`,
      })
  }
  return ms
    ? { seconds: ms / 1000, refused, scenario }
    : { seconds: defaultSeconds, refused, scenario: defaultScenario(defaultSeconds) }
}
