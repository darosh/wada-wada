import { userEvent } from 'vite-plus/test/browser/context'

/** Runs `action` from a real click, which is what allows audio to start. Returns what it returns. */
export async function fromClick<T>(action: () => T): Promise<T> {
  const button = document.createElement('button')
  button.textContent = 'run'
  let result: T | undefined
  button.addEventListener('click', () => {
    result = action()
  })
  document.body.append(button)
  await userEvent.click(button)
  button.remove()
  return result as T
}
