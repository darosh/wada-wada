<script lang="ts">
  // A panel whose width a test changes, as the window of a GUI grows when the frame says its size.
  import Panel from '../../src/Panel.svelte'

  let { width }: { width: number } = $props()
</script>

<Panel title="Wide" {width} onclose={() => {}}>
  <div style:height="40px"></div>
</Panel>
