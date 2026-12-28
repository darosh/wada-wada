// One tooltip for the whole app, in place of the browser's own `title` ones.
// It takes over every element that has a `title`, so nothing else needs to know about it.
//
// - it waits before it shows, and a little before it hides;
// - while it is shown, or only just hidden, moving to another target slides it there;
// - after it was hidden for longer, it comes up in its place, with no movement.

/** how long the pointer rests on a target before the tooltip shows */
export const SHOW_DELAY = 500
/** how long it stays after the pointer left, for a next target to take it over */
export const HIDE_DELAY = 300
/** the gap between the target and the tooltip, in pixels */
const GAP = 8
/** the least space left between the tooltip and the edge of the window */
const MARGIN = 6

type Phase = 'hidden' | 'shown'

let element: HTMLDivElement | undefined
let label: HTMLSpanElement
let key: HTMLElement

let phase: Phase = 'hidden'
let current: HTMLElement | undefined
/** A target whose tooltip stays: the app has something to say there, until it is dealt with. */
let pinned: HTMLElement | undefined
let installed = false
let showTimer: ReturnType<typeof setTimeout> | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined

/** the text the tooltip tells for a target: its `title`, taken off it so the browser's own stays away */
const textOf = (target: HTMLElement) => {
  const title = target.getAttribute('title')
  if (title !== null) {
    target.removeAttribute('title')
    if (title) {
      target.dataset.tip = title
      // a screen reader loses the title with it, unless the element has a name of its own
      if (!target.hasAttribute('aria-label') && !target.textContent?.trim()) {
        target.setAttribute('aria-label', title)
      }
    } else delete target.dataset.tip
  }
  return target.dataset.tip ?? ''
}

const find = (from: EventTarget | null) => {
  if (!(from instanceof Element)) return undefined
  const target = from.closest<HTMLElement>('[title], [data-tip]')
  return target && textOf(target) ? target : undefined
}

/** "Mute (M)" is the name and the key it is on */
const split = (text: string): [string, string] => {
  const match = /^(.*\S)\s+\(([^()\d][^()]{0,23})\)$/.exec(text)
  return match ? [match[1], match[2]] : [text, '']
}

const build = () => {
  const made = document.createElement('div')
  made.className = 'wada-tip'
  made.setAttribute('role', 'tooltip')
  label = document.createElement('span')
  key = document.createElement('kbd')
  made.append(label, key)
  document.body.append(made)
  return made
}

/**
 * put it under the target, or over it where the window has no room under, kept inside the window;
 * a target with `data-tip-side="right"` or `"left"` has it beside it; its nearest ancestor with
 * `data-tip-edge` is where the left side is measured from, for a part of a bigger thing
 */
const edgeOf = (target: HTMLElement) =>
  (target.closest('[data-tip-edge]') ?? target).getBoundingClientRect().left

const place = (target: HTMLElement) => {
  const tip = element!
  const [name, shortcut] = split(target.dataset.tip ?? '')
  label.textContent = name
  key.textContent = shortcut
  key.hidden = !shortcut
  const box = target.getBoundingClientRect()
  const { offsetWidth: width, offsetHeight: height } = tip
  const room = { x: document.documentElement.clientWidth, y: document.documentElement.clientHeight }
  let top: number
  let left: number
  let side = 'bottom'
  if (target.dataset.tipSide === 'right' && box.right + GAP + width + MARGIN <= room.x) {
    // beside the target, centred on it
    side = 'right'
    left = box.right + GAP
    top = Math.min(
      Math.max(box.top + box.height / 2 - height / 2, MARGIN),
      room.y - height - MARGIN,
    )
  } else if (target.dataset.tipSide === 'left' && edgeOf(target) - GAP - width - MARGIN >= 0) {
    side = 'left'
    left = edgeOf(target) - GAP - width
    top = Math.min(
      Math.max(box.top + box.height / 2 - height / 2, MARGIN),
      room.y - height - MARGIN,
    )
  } else {
    top = box.bottom + GAP
    if (top + height + MARGIN > room.y && box.top - GAP - height >= MARGIN) {
      side = 'top'
      top = box.top - GAP - height
    }
    left = Math.min(
      Math.max(box.left + box.width / 2 - width / 2, MARGIN),
      Math.max(room.x - width - MARGIN, MARGIN),
    )
  }
  tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
  tip.dataset.side = side
}

const show = (target: HTMLElement) => {
  // another tooltip opens: the pinned one was told to give way to it
  if (pinned && target !== pinned) pinned = undefined
  element ??= build()
  const slide = phase === 'shown'
  // the slide is the transition of the position, off for a tooltip that comes up from hidden
  element.classList.toggle('slide', slide)
  place(target)
  // force a reflow, so the position is set without a slide
  if (!slide) element.getBoundingClientRect()
  element.classList.add('on')
  current = target
  phase = 'shown'
}

const hide = () => {
  // typing, scrolling and the pointer leaving do not take a pinned tooltip away
  if (pinned && current === pinned) return
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
  showTimer = hideTimer = undefined
  element?.classList.remove('on')
  phase = 'hidden'
  current = undefined
}

const leave = () => {
  clearTimeout(showTimer)
  if (pinned && current === pinned) return
  showTimer = undefined
  if (phase !== 'shown' || hideTimer) return
  hideTimer = setTimeout(hide, HIDE_DELAY)
}

const enter = (target: HTMLElement | undefined) => {
  if (!target) return leave()
  if (target === current && phase === 'shown') {
    // back on the one that is shown: it stays
    clearTimeout(hideTimer)
    hideTimer = undefined
    return
  }
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
  hideTimer = undefined
  if (phase === 'shown') {
    // within the time it takes to hide: the next target takes it over at once
    show(target)
  } else {
    showTimer = setTimeout(() => show(target), SHOW_DELAY)
  }
}

/**
 * Shows the tooltip of the target at once and keeps it, also when the text of the target changes
 * (call it again), until it is called with nothing, or another tooltip opens. Does nothing before
 * `installTooltip`.
 */
export const pinTooltip = (target: HTMLElement | undefined): void => {
  if (!installed) return
  if (!target || !textOf(target)) {
    const was = pinned
    pinned = undefined
    if (was && current === was) hide()
    return
  }
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
  showTimer = hideTimer = undefined
  pinned = target
  show(target)
}

export const installTooltip = () => {
  if (installed) return
  installed = true
  const options = { capture: true } as const
  document.addEventListener(
    'pointerover',
    (event) => {
      // a finger has no hover, and its press would show it for no reason
      if (event.pointerType === 'touch') return
      enter(find(event.target))
    },
    options,
  )
  document.addEventListener('pointerdown', hide, options)
  document.addEventListener('wheel', hide, { capture: true, passive: true })
  document.addEventListener('keydown', hide, options)
  document.documentElement.addEventListener('pointerleave', leave)
  window.addEventListener('blur', hide)
  // the keyboard gets the same, for the focus that came from it
  document.addEventListener(
    'focusin',
    (event) => {
      const target = find(event.target)
      if (target?.matches(':focus-visible')) enter(target)
    },
    options,
  )
  document.addEventListener('focusout', leave, options)
}
