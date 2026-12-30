<script lang="ts">
  // The cards over the middle of the page where the user chooses a device: the output of the sound,
  // the MIDI device of a node, or whether to leave the secure sandbox for a device. One at a time.
  import type { Theme } from '@wada-wada/ui-3d'

  interface Props {
    theme: Theme
    /** The output device that was asked for, and needs the sandbox to be less isolated. */
    confirming?: { node: string; label: string }
    /** The MIDI devices to choose from for a node. */
    midiDevices?: { node: string; names: string[]; chosen: string }
    /** The input devices to choose from for a node. */
    inputDevices?: { node: string; names: string[]; chosen: string }
    /** The output devices to choose from for a destination. */
    outputs?: { node: string; devices: { id: string; label: string }[] }
    /** The label of the output device that the destination has. */
    output?: string
    onconfirm: (node: string, label: string) => void
    onmidi: (node: string, device: string) => void
    oninput: (node: string, device: string) => void
    onoutput: (node: string, label: string) => void
    /** Closes whichever card is open. */
    oncancel: () => void
  }

  const {
    theme,
    confirming,
    midiDevices,
    inputDevices,
    outputs,
    output,
    onconfirm,
    onmidi,
    oninput,
    onoutput,
    oncancel,
  }: Props = $props()
</script>

{#snippet card(role: 'menu' | 'alertdialog', label: string, body: import('svelte').Snippet)}
  <div
    class="outputs"
    {role}
    aria-label={label}
    style:--back={theme.background}
    style:--text={theme.text}
    style:--line={theme.grid}
  >
    {@render body()}
  </div>
{/snippet}

{#snippet cancel()}
  <button role="menuitem" class="close" onclick={oncancel}>Cancel</button>
{/snippet}

{#snippet confirmBody()}
  <p>
    <strong>{confirming?.label}</strong> needs a less isolated code sandbox. Scripts that import
    code from internet URLs could then read what is saved in <strong>{location.host}</strong>. Fine
    for your own scripts, risky for others'.
  </p>
  <p>Choose the default device to get the secure code sandbox back. Your code runs again.</p>
  <hr />
  <div class="row">
    <button role="menuitem" onclick={() => onconfirm(confirming!.node, confirming!.label)}>
      Lower security, use this device
    </button>
    {@render cancel()}
  </div>
{/snippet}

{#snippet midiBody()}
  {#each ['', ...midiDevices!.names] as device (device)}
    <button
      role="menuitem"
      class={{ on: device === midiDevices!.chosen }}
      onclick={() => onmidi(midiDevices!.node, device)}
    >
      {device || 'All devices'}
    </button>
  {/each}
  {#if midiDevices!.chosen && !midiDevices!.names.includes(midiDevices!.chosen)}
    <button
      role="menuitem"
      class="on"
      onclick={() => onmidi(midiDevices!.node, midiDevices!.chosen)}
    >
      {midiDevices!.chosen} (not connected)
    </button>
  {/if}
  {@render cancel()}
{/snippet}

{#snippet inputBody()}
  {#each ['', ...inputDevices!.names] as device (device)}
    <button
      role="menuitem"
      class={{ on: device === inputDevices!.chosen }}
      onclick={() => oninput(inputDevices!.node, device)}
    >
      {device || 'Default device'}
    </button>
  {/each}
  {#if inputDevices!.chosen && !inputDevices!.names.includes(inputDevices!.chosen)}
    <button
      role="menuitem"
      class="on"
      onclick={() => oninput(inputDevices!.node, inputDevices!.chosen)}
    >
      {inputDevices!.chosen} (not connected)
    </button>
  {/if}
  {@render cancel()}
{/snippet}

{#snippet outputBody()}
  {#each outputs!.devices as device (device.id)}
    <button
      role="menuitem"
      class={{ on: device.label === (output ?? '') || (!output && device.id === 'default') }}
      onclick={() => onoutput(outputs!.node, device.id === 'default' ? '' : device.label)}
    >
      {device.label}
    </button>
  {/each}
  {@render cancel()}
{/snippet}

{#if confirming}
  {@render card('alertdialog', 'output device', confirmBody)}
{:else if midiDevices}
  {@render card('menu', 'MIDI device', midiBody)}
{:else if inputDevices}
  {@render card('menu', 'input device', inputBody)}
{:else if outputs}
  {@render card('menu', 'output device', outputBody)}
{/if}

<style>
  .outputs {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 20;
    transform: translate(-50%, -50%);
    display: flex;
    flex-direction: column;
    min-width: 260px;
    max-height: 70vh;
    overflow: auto;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--back);
    color: var(--text);
    font-size: 13px;
    letter-spacing: 0;
  }
  .outputs hr {
    width: 100%;
    margin: 4px 0 6px;
    border: 0;
    border-top: 1px solid var(--line);
  }
  .outputs .row {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }
  .outputs p {
    max-width: 340px;
    margin: 6px 10px 10px;
    line-height: 1.4;
  }
  .outputs button {
    padding: 6px 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .outputs button:hover,
  .outputs .on {
    background: color-mix(in srgb, currentColor 15%, transparent);
  }
  .outputs .close {
    opacity: 0.6;
  }
</style>
