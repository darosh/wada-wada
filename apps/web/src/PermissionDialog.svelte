<script lang="ts">
  // A script asks for hosts that the security policy does not allow: allow them until the page
  // is loaded again, for good (a line of the policy), or not at all. The line can be edited before it is kept.
  import type { HostRequest } from '@wada-wada/sandbox'
  import { lineFor } from '@wada-wada/sandbox'
  import Panel from './Panel.svelte'
  import type { HostDecision } from './session.svelte.ts'

  interface Props {
    requests: HostRequest[]
    onanswer: (decision: HostDecision, lines: string[]) => void
  }
  let { requests, onanswer }: Props = $props()

  const WHAT = { script: 'load code from', connect: 'fetch from', media: 'play samples from' }
  const suggest = (r: HostRequest) => `${r.role === 'media' ? 'media ' : ''}${lineFor(r.url)}`
  // what the user edits, a line for each request
  // svelte-ignore state_referenced_locally -- a dialog is made for its requests, and is new for others
  let lines = $state(requests.map(suggest))
  const answer = (decision: HostDecision) => onanswer(decision, lines)
</script>

<Panel
  id="permission"
  title="Allow this script to reach out?"
  onclose={() => answer('deny')}
  data-permission
>
  <ul>
    {#each requests as request, i (request.url + request.role)}
      <li>
        <span class="what">The script wants to {WHAT[request.role]} <b>{request.url}</b></span>
        <input
          bind:value={lines[i]}
          spellcheck="false"
          aria-label="Line of the security policy"
          data-permission-line
        />
      </li>
    {/each}
  </ul>
  <p>
    Code from a host can do anything the script can, including sending out what it knows. Allow only
    hosts that you trust.
  </p>
  <footer>
    <button class="go" data-permission-deny onclick={() => answer('deny')}>Deny</button>
    <button class="go" data-permission-session onclick={() => answer('session')}>
      Allow for this session
    </button>
    <button class="go" data-permission-always onclick={() => answer('always')}>Always allow</button>
  </footer>
</Panel>

<style>
  ul {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0;
    overflow: auto;
    list-style: none;
  }
  li {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .what {
    overflow-wrap: anywhere;
    font-size: 12px;
  }
  input {
    padding: 4px 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font:
      12px/1.5 ui-monospace,
      monospace;
  }
  p {
    margin: 0;
    padding: 0 4px;
    color: var(--text-dim);
    font-size: 11px;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  button {
    min-width: 64px;
    padding: 4px 8px;
    border: 1px solid var(--menu-rule);
    border-radius: 4px;
    background: none;
    color: inherit;
    font: inherit;
    letter-spacing: inherit;
    white-space: nowrap;
    cursor: pointer;
  }
  button:hover {
    background: var(--row-hover);
  }
</style>
