<script lang="ts">
  // Help > Hotkeys: every key and gesture of the app, in the keys of this platform.
  import Panel from './Panel.svelte'
  import { cursorImage } from '@wada-wada/ui-3d'
  import { HOTKEYS } from './hotkey-list.ts'
  import { keycaps } from './hotkeys.ts'

  interface Props {
    onclose: () => void
  }
  let { onclose }: Props = $props()

  /** The combinations of a row as written here: Delete and Backspace are one key on a Mac. */
  const combos = (specs: string[]) => {
    const seen = new Set<string>()
    return specs
      .map(keycaps)
      .filter((caps) => !seen.has(caps.join('+')) && seen.add(caps.join('+')))
  }
</script>

<Panel id="hotkeys" title="Hotkeys" {onclose} data-hotkeys>
  <div class="body">
    {#each HOTKEYS as group (group.title)}
      <table>
        <caption>
          {group.title}
        </caption>
        <tbody>
          {#each group.rows as row (row.what)}
            <tr>
              <td class="keys">
                {#each row.cursors ?? [] as name (name)}
                  <img src={cursorImage(name)} alt={name} />
                {/each}
                {#each combos(row.keys) as caps, i (i)}
                  {#if i}<span class="or">/</span>{/if}
                  <span class="combo">
                    {#each caps as cap, j (j)}<kbd>{cap}</kbd>{/each}
                  </span>
                {/each}
              </td>
              <td class="what">{row.what}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/each}
  </div>
</Panel>

<style>
  .body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow: auto;
    padding: 0 4px 4px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
  }
  caption {
    padding: 0 0 4px;
    color: var(--text-dim);
    font-size: 11px;
    text-align: left;
    text-transform: uppercase;
  }
  tr + tr td {
    border-top: 1px solid var(--menu-rule);
  }
  td {
    padding: 4px 0;
    vertical-align: middle;
  }
  .keys {
    width: 45%;
    padding-right: 12px;
    white-space: nowrap;
  }
  .combo {
    display: inline-flex;
    gap: 3px;
  }
  .or {
    margin: 0 6px;
    color: var(--text-dim);
  }
  kbd {
    min-width: 16px;
    padding: 1px 5px;
    box-sizing: border-box;
    border: 1px solid var(--menu-rule);
    border-bottom-width: 2px;
    border-radius: 4px;
    font:
      11px/1.4 ui-monospace,
      monospace;
    text-align: center;
  }
  img {
    display: inline-block;
    width: 16px;
    height: 16px;
    margin-right: 4px;
    vertical-align: middle;
  }
  .what {
    color: var(--text);
  }
</style>
