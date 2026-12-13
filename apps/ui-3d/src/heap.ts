// A queue that gives back the entry with the least `rank` first.

export function createHeap<T extends { rank: number }>() {
  const items: T[] = []
  return {
    push(item: T) {
      let i = items.length
      items.push(item)
      while (i) {
        const above = (i - 1) >> 1
        if (items[above]!.rank <= item.rank) break
        items[i] = items[above]!
        i = above
      }
      items[i] = item
    },
    pop(): T | undefined {
      const first = items[0]
      const last = items.pop()
      if (!items.length || !last) return first
      let i = 0
      for (let below = 1; below < items.length; below = 2 * i + 1) {
        if (below + 1 < items.length && items[below + 1]!.rank < items[below]!.rank) below++
        if (items[below]!.rank >= last.rank) break
        items[i] = items[below]!
        i = below
      }
      items[i] = last
      return first
    },
  }
}
