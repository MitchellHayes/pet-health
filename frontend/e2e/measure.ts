import { expect, type Page } from '@playwright/test'

/**
 * The sizes every screen is measured at. The narrow ones are as short as the smallest phone, so
 * that what stays at the bottom covers as much as it ever will.
 */
const VIEWS = [
  { name: 'phone', width: 390, height: 844, text: 100 },
  { name: 'narrow', width: 320, height: 568, text: 100 },
  { name: 'large text', width: 390, height: 844, text: 200 },
  { name: 'narrow, large text', width: 320, height: 568, text: 200 },
  { name: 'desktop', width: 1280, height: 800, text: 100 },
]

/** Where Tab is tried: once as most see it, and once where the least is left uncovered. */
const TABBED = ['phone', 'narrow, large text']

/** Checks the size, text, layout and keyboard use of the page as it stands, at every size. */
export async function expectWellBuilt(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(() => document.fonts.ready)
  for (const { name, width, height, text } of VIEWS) {
    await page.setViewportSize({ width, height })
    await page.evaluate((size) => (document.documentElement.style.fontSize = `${size}%`), text)
    expect.soft(await page.evaluate(measure), `${name}: problems`).toEqual([])
    if (TABBED.includes(name)) {
      expect.soft(await tabThrough(page), `${name}: problems using Tab`).toEqual([])
    }
  }
  await page.evaluate(() => document.documentElement.style.removeProperty('font-size'))
  await page.setViewportSize(VIEWS[0])
}

/** Runs in the page, so it can use nothing from outside itself. Gives what is wrong in words. */
function measure(): string[] {
  const TARGET = 44
  const SMALLEST_TEXT = 13
  const WIDEST = 480
  // Browsers round boxes to parts of a pixel.
  const SLACK = 0.5

  const problems: string[] = []
  const root = document.querySelector('dialog:modal') ?? document.body
  const wide = document.documentElement.clientWidth

  const name = (element: Element, text = element.getAttribute('aria-label') ?? element.textContent) =>
    `${element.tagName.toLowerCase()}${element.className ? `.${element.getAttribute('class')}` : ''}` +
    ` "${(text ?? '').trim().slice(0, 40)}"`

  /** Not for the eye, so none of this applies to it. */
  const isForScreenReaders = (element: Element) => element.closest('.visually-hidden') !== null
  const isShown = (element: Element) =>
    element.checkVisibility({ visibilityProperty: true }) && !isForScreenReaders(element)

  const ancestors = (element: Element) => {
    const found: Element[] = []
    for (let each: Element | null = element; each; each = each.parentElement) {
      found.push(each)
      // It is shown over the page, so what is around it there doesn't hold it in.
      if (each.matches('dialog:modal')) break
    }
    return found
  }

  /** Whether the point can be brought to where nothing covers it, and `isHit` by a tap there. */
  function canReach(element: Element, point: () => [number, number], isHit: (hit: Element) => boolean) {
    for (const part of [0.15, 0.4, 0.65]) {
      for (const each of ancestors(element).slice(1)) {
        if (each === document.documentElement || each === document.body) continue
        if (!/auto|scroll/.test(getComputedStyle(each).overflowY)) continue
        const box = each.getBoundingClientRect()
        each.scrollTop += point()[1] - (box.top + box.height / 2)
      }
      window.scrollBy(0, point()[1] - innerHeight * part)
      const hit = document.elementFromPoint(...point())
      if (hit && isHit(hit)) return true
    }
    return false
  }

  /** What scrolls sideways by itself, so what is in it can be out of view until then. */
  const sideways = (element: Element) =>
    element.parentElement?.closest('.face-row') as HTMLElement | null | undefined

  // Sideways
  if (document.documentElement.scrollWidth > wide) {
    problems.push(`scrolls sideways: ${document.documentElement.scrollWidth}px in ${wide}px`)
  }

  // The column: no wider than it may be, and in the middle.
  const isDialog = root !== document.body
  for (const element of [...(isDialog ? [root] : []), ...root.querySelectorAll('#root *, dialog *')]) {
    // What is inside a drawing is the drawing's own business.
    if (!isShown(element) || element.parentElement?.closest('svg') || sideways(element)) continue
    const box = element.getBoundingClientRect()
    if (box.width === 0) continue
    if (box.left < (wide - WIDEST) / 2 - SLACK || box.right > (wide + WIDEST) / 2 + SLACK) {
      problems.push(`outside the column: ${name(element)} from ${box.left} to ${box.right}`)
    }
  }
  for (const element of [document.querySelector('main')!, ...(isDialog ? [root] : [])]) {
    const { left, right } = element.getBoundingClientRect()
    if (Math.abs(left + right - wide) > 1) problems.push(`not centered: ${name(element)}`)
  }

  // Text
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const texts: [Element, Text][] = []
  while (walker.nextNode()) {
    const text = walker.currentNode as Text
    const element = text.parentElement!
    // What is in a control is checked with the control.
    // Names in a row of faces are shortened. The links and buttons around them are checked below.
    if (text.data.trim() && isShown(element) && !element.closest('select, textarea, .face-name')) {
      texts.push([element, text])
    }
  }
  for (const [element, text] of texts) {
    // A drawing can be scaled, and its text with it.
    const scale = element instanceof SVGGraphicsElement ? element.getScreenCTM()!.a : 1
    const size = parseFloat(getComputedStyle(element).fontSize) * scale
    if (size < SMALLEST_TEXT) problems.push(`text of ${size}px: ${name(element, text.data)}`)

    const range = document.createRange()
    range.selectNodeContents(text)
    // One for each line.
    const lines = [...range.getClientRects()].filter((line) => line.width > 0)
    const isCut = lines.some((line) =>
      ancestors(element).some((each) => {
        const style = getComputedStyle(each)
        if (/inline$|contents/.test(style.display) || each instanceof SVGElement) return false
        const box = each.getBoundingClientRect()
        // Sideways it has to stay inside every box around it, whether that would cut it or not.
        if (line.left < box.left - 1 || line.right > box.right + 1) return true
        if (!/hidden|clip/.test(style.overflowY)) return false
        return line.top < box.top - 1 || line.bottom > box.bottom + 1
      }),
    )
    if (isCut) problems.push(`text cut off: ${name(element, text.data)}`)
    lines.forEach((_, index) => {
      for (const across of [0.02, 0.5, 0.98]) {
        const point = (): [number, number] => {
          const line = [...range.getClientRects()].filter((each) => each.width > 0)[index]
          return [line.left + line.width * across, line.top + line.height / 2]
        }
        if (!canReach(element, point, (hit) => element.contains(hit))) {
          problems.push(`text covered: ${name(element, text.data)}, line ${index + 1} at ${across}`)
        }
      }
    })
  }

  // Controls
  for (const control of root.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary')) {
    if (!isShown(control)) continue
    const label = (control as HTMLInputElement).labels?.[0]
    const what = name(control, label?.textContent ?? undefined)

    if (control.matches('input, select, textarea')) {
      const size = parseFloat(getComputedStyle(control).fontSize)
      if (size < SMALLEST_TEXT) problems.push(`text of ${size}px: ${what}`)
    }

    // The space a date leaves before its button can shrink by this much before the year is cut.
    const GAP = 20
    // A date or choice can't be scrolled inside its box as typed text can, so it has to fit.
    const isChoice = control instanceof HTMLSelectElement
    if (isChoice || (control instanceof HTMLInputElement && control.type === 'date')) {
      const copy = control.cloneNode(true) as HTMLSelectElement
      // The box is as wide as its longest choice, and only the one that is shown matters.
      if (isChoice) copy.replaceChildren(new Option(control.selectedOptions[0]?.text))
      copy.style.setProperty('width', 'max-content', 'important')
      copy.style.setProperty('position', 'absolute', 'important')
      control.after(copy)
      const needs = copy.getBoundingClientRect().width
      copy.remove()
      const isNameSomeoneGave = isChoice && /^\d+$/.test(control.value)
      // A closed list shows one line, on every phone. Opened, it has the whole name.
      if (!isNameSomeoneGave && needs - (isChoice ? SLACK : GAP) > control.getBoundingClientRect().width) {
        problems.push(`value cut off: ${what} needs ${needs}px`)
      }
    }

    // WCAG's own exception: a link among words is as tall as its line.
    const isInSentence =
      control.matches('p a') &&
      getComputedStyle(control).display === 'inline' &&
      control.closest('p')!.textContent.trim() !== control.textContent.trim()
    const isHit = (hit: Element) =>
      control.contains(hit) || (hit.closest('label') as HTMLLabelElement | null)?.control === control
    const row = sideways(control)
    if (row) row.scrollLeft = (control as HTMLElement).offsetLeft - row.clientWidth / 3
    const { width, height } = control.getBoundingClientRect()
    /** Points are measured from the control's own corner, so that they move with it. */
    const at = (x: number, y: number) => (): [number, number] => {
      const box = control.getBoundingClientRect()
      return [box.left + x, box.top + y]
    }

    if (isInSentence || (width >= TARGET - 0.01 && height >= TARGET - 0.01)) {
      const line = control.getClientRects()[0]
      const [w, h] = isInSentence ? [line.width, line.height] : [width, height]
      const left = isInSentence ? line.left - control.getBoundingClientRect().left : 0
      // The middle of each side, since corners can be round. A round one is hit a little further in.
      const IN = 2
      const sides = [[w / 2, IN], [w / 2, h - IN], [IN, h / 2], [w - IN, h / 2], [w / 2, h / 2]]
      for (const [x, y] of sides) {
        if (!canReach(control, at(left + x, y), isHit)) {
          problems.push(`covered: ${what} at ${Math.round(x)}, ${Math.round(y)}`)
        }
      }
      continue
    }

    // Smaller than that, a tap around it has to work too: on some 44px square it is all in.
    const steps = [0.5, 11, 22, 33, 43.5]
    const starts = Array.from({ length: Math.max(0, TARGET - width) / 2 + 1 }, (_, index) => -2 * index)
    const top = (height - TARGET) / 2
    const works = starts.some((left) =>
      steps.every((x) => steps.every((y) => canReach(control, at(left + x, top + y), isHit))),
    )
    if (!works) problems.push(`small target: ${what} is ${width} by ${height}`)
  }

  // Motion
  for (const element of [document.documentElement, ...document.querySelectorAll('*')]) {
    for (const part of [null, '::before', '::after', '::backdrop']) {
      const style = getComputedStyle(element, part)
      const moves = [
        ...style.transitionDuration.split(','),
        ...(style.animationName === 'none' ? [] : style.animationDuration.split(',')),
      ]
      if (moves.some((time) => parseFloat(time) !== 0)) {
        problems.push(`moves: ${name(element)}${part ?? ''} for ${moves.join()}`)
      }
    }
  }

  window.scrollTo(0, 0)
  return problems
}

/** Presses Tab until it comes round again. */
async function tabThrough(page: Page): Promise<string[]> {
  const names = await page.evaluate(listControls)
  const order: number[] = []
  const problems: string[] = []
  // A date takes several presses, for its parts.
  for (let press = 0; press < names.length * 5; press++) {
    await page.keyboard.press('Tab')
    const { index, wrong } = await page.evaluate(lookAtFocus)
    // Past the last control the browser's own buttons come, and then the page again.
    if (index === null || index === order.at(-1)) continue
    if (index === order[0]) break
    order.push(index)
    problems.push(...wrong.map((each) => `${names[index] ?? 'something that is no control'}: ${each}`))
  }
  // It starts from wherever focus was, so the first control may not be the first reached.
  const start = Math.max(0, order.indexOf(0))
  const reached = [...order.slice(start), ...order.slice(0, start)].map((index) => names[index])
  if (reached.join('\n') !== names.join('\n')) {
    problems.push(`Tab goes to ${reached.join(', ')} and not ${names.join(', ')}`)
  }
  return problems
}

/** Notes every control Tab should stop at, in the order they are read in, and names them. */
function listControls(): string[] {
  const root = document.querySelector('dialog:modal') ?? document
  const controls = [
    ...root.querySelectorAll<HTMLInputElement>('a[href], button, input, select, textarea, summary, [tabindex="0"]'),
  ].filter((control) => {
    if (!control.checkVisibility({ visibilityProperty: true }) || control.matches(':disabled')) return false
    // One stop for the group, at the one that is chosen.
    if (control.type !== 'radio' || control.checked) return true
    const group = [...root.querySelectorAll<HTMLInputElement>(`input[name="${control.name}"]`)]
    return !group.some((each) => each.checked) && group[0] === control
  })
  // At the end of the page, where what stays at the bottom is in its own place.
  window.scrollTo(0, document.documentElement.scrollHeight)
  // What sticks to the top would be anywhere, so it is put back where it belongs meanwhile.
  const stuck = [...root.querySelectorAll<HTMLElement>('*')].filter((element) => {
    const { position, top } = getComputedStyle(element)
    return position === 'sticky' && top !== 'auto'
  })
  for (const element of stuck) element.style.position = 'static'
  const box = new Map(controls.map((control) => [control, control.getBoundingClientRect()]))
  // Read from the top down, and from the left where two are side by side.
  controls.sort((a, b) => {
    const [first, second] = [box.get(a)!, box.get(b)!]
    const overlap = Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top)
    const isBeside = overlap > Math.min(first.height, second.height) / 2
    return isBeside ? first.left - second.left : first.top - second.top
  })
  for (const element of stuck) element.style.removeProperty('position')
  window.scrollTo(0, 0)
  Object.assign(window, { controls })
  return controls.map(
    (control, index) =>
      `${index + 1} ${(control.labels?.[0]?.textContent || control.getAttribute('aria-label') || control.textContent).slice(0, 30)}`,
  )
}

/** Which control has focus, and what is wrong with how that shows. */
function lookAtFocus(): { index: number | null; wrong: string[] } {
  const { controls } = window as unknown as { controls: Element[] }
  const focused = document.activeElement
  if (!focused || focused === document.body) return { index: null, wrong: [] }
  // With large text a question can be taller than the screen, and takes focus to be scrolled.
  if (focused.matches('dialog')) return { index: null, wrong: [] }

  const wrong: string[] = []
  const channels = (color: string) => color.match(/[\d.]+/g)!.map(Number)
  const light = (color: string) => {
    const [r, g, b] = channels(color).map((value) => {
      const part = value / 255
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const html = document.documentElement
  const chosen = html.getAttribute('data-theme')
  for (const theme of ['light', 'dark']) {
    html.setAttribute('data-theme', theme)
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(focused)
    if (outlineStyle === 'none' || parseFloat(outlineWidth) < 2) {
      wrong.push(`no outline in ${theme}`)
      continue
    }
    // It is drawn around the control, so on whatever is behind that.
    let behind = focused.parentElement!
    while (behind !== html && channels(getComputedStyle(behind).backgroundColor)[3] === 0) {
      behind = behind.parentElement!
    }
    const [one, other] = [light(outlineColor), light(getComputedStyle(behind).backgroundColor)]
    const contrast = (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05)
    if (contrast < 3 || channels(outlineColor)[3] === 0) {
      wrong.push(`outline of ${outlineColor} is hard to see in ${theme}`)
    }
  }
  if (chosen === null) html.removeAttribute('data-theme')
  else html.setAttribute('data-theme', chosen)

  // The browser has scrolled to it. Some of it has to show, clear of what stays at the bottom.
  const { left, right, top, bottom } = focused.getBoundingClientRect()
  if (left < 0 || right > html.clientWidth) wrong.push('outline runs off the side')
  const shows = [0.1, 0.5, 0.9].filter((down) => {
    const hit = document.elementFromPoint((left + right) / 2, top + (bottom - top) * down)
    return hit !== null && focused.contains(hit)
  })
  if (shows.length === 0) wrong.push('covered while it has focus')

  return { index: controls.indexOf(focused), wrong }
}
