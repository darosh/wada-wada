// Browser mode settings shared by the packages with browser tests: headless,
// muted, installed Chrome. Set `CHROME` if it is not in the default macOS place.
import { playwright } from 'vite-plus/test/browser-playwright'

export const launchOptions = {
  executablePath:
    process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args: [
    '--mute-audio',
    // audio starts only after a real click, as for a user
    '--autoplay-policy=document-user-activation-required',
    '--js-flags=--expose-gc',
  ],
}

export const chrome = {
  enabled: true,
  headless: true,
  provider: playwright({ launchOptions }),
  // several browsers start together in a full run, and one of them may be slow to connect
  connectTimeout: 180_000,
  instances: [{ browser: 'chromium' as const }],
}
