import { type Component, mount } from 'svelte'
import './app.css'
import App from './App.svelte'

// TODO there is probably better way to fix the IDE TS error
mount(App as unknown as Component<Record<string, any>, Record<string, any>, any>, {
  target: document.getElementById('app')!,
})
