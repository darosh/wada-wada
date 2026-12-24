import { type Component, mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import { loadExamples } from './examples.ts'
import { installTooltip } from './tooltip.ts'

installTooltip()

await loadExamples()

// TODO there is probably better way to fix the IDE TS error
mount(App as unknown as Component<Record<string, any>, Record<string, any>, any>, {
  target: document.getElementById('app')!,
})
