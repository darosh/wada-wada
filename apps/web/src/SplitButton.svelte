<script lang="ts">
  // A row of buttons that go together, as the menus of the app are: each shows or hides what it is
  // about, or, as radio buttons are, one is on and the others are not.
  interface Item {
    id: string
    label: string
    on: boolean
  }
  let {
    items,
    exclusive = false,
    label,
    onchange,
  }: {
    items: Item[]
    /** One is on at a time. */
    exclusive?: boolean
    /** What the group is, for a screen reader. */
    label: string
    onchange: (id: string, on: boolean) => void
  } = $props()
</script>

<span class="split" role={exclusive ? 'radiogroup' : 'group'} aria-label={label}>
  {#each items as item (item.id)}
    <button
      type="button"
      role={exclusive ? 'radio' : undefined}
      aria-checked={exclusive ? item.on : undefined}
      aria-pressed={exclusive ? undefined : item.on}
      class={{ on: item.on }}
      data-part={item.id}
      onclick={() => onchange(item.id, exclusive ? true : !item.on)}
    >
      {item.label}
    </button>
  {/each}
</span>

<style>
  .split {
    display: inline-flex;
  }
  button {
    padding: 2px 10px;
    border: 1px solid color-mix(in srgb, currentColor 30%, transparent);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  button:first-child {
    border-radius: 6px 0 0 6px;
  }
  button:last-child {
    border-radius: 0 6px 6px 0;
  }
  button + button {
    margin-left: -1px;
  }
  button:hover {
    background: color-mix(in srgb, currentColor 12%, transparent);
  }
  button.on {
    background: color-mix(in srgb, currentColor 22%, transparent);
  }
</style>
