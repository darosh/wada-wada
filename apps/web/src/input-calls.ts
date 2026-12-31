// Which audio input of the code gets which device. The browser is asked for the devices as the code
// calls `getUserMedia`, so a device is given by the order of those calls, and a node by the call that
// made its stream: the frame tells it, once the node is there. Before that, by the order of the nodes.

/**
 * The device for each call, by the order of the calls. `ids` are the input nodes in the order of the
 * graph, `calls` the call that a node was last seen with, `devices` the choice for each node.
 * A node with no known call takes the first call that no node has.
 */
export function inputsByCall(
  ids: readonly string[],
  calls: Readonly<Record<string, number>>,
  devices: Readonly<Record<string, string>>,
): string[] {
  const taken = new Set(ids.flatMap((id) => (calls[id] === undefined ? [] : [calls[id]!])))
  const result: string[] = []
  let free = 0
  for (const id of ids) {
    let call = calls[id]
    if (call === undefined) {
      while (taken.has(free)) free++
      call = free++
    }
    result[call] = devices[id] ?? ''
  }
  // a call with no node is left to the browser: the default
  return Array.from(result, (device) => device ?? '')
}
