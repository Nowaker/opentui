import { test, expect, beforeEach, afterEach } from "bun:test"
import { createTestRenderer, type MockMouse, type TestRenderer } from "../testing/test-renderer.js"
import { ManualClock } from "../testing/manual-clock.js"
import { MouseButtons } from "../testing/mock-mouse.js"
import { BoxRenderable } from "../renderables/Box.js"
import { TextRenderable } from "../renderables/Text.js"
import { ScrollBoxRenderable } from "../renderables/ScrollBox.js"
import { CliRenderEvents } from "../renderer.js"

let renderer: TestRenderer
let renderOnce: () => Promise<void>
let mockMouse: MockMouse
let clock: ManualClock

beforeEach(async () => {
  clock = new ManualClock()
  ;({ renderer, renderOnce, mockMouse } = await createTestRenderer({ clock }))
})

afterEach(() => {
  renderer.destroy()
})

test("selection on destroyed renderable should not throw", () => {
  const text = new TextRenderable(renderer, {
    content: "Hello World",
    width: 20,
    height: 1,
  })

  renderer.root.add(text)
  renderOnce()

  // Start selection
  renderer.startSelection(text, 0, 0)

  // Update selection - this should not throw
  renderer.updateSelection(text, 5, 1)

  expect(renderer.getSelection()).not.toBeNull()

  // Destroy the text renderable
  text.destroy()

  expect(text.isDestroyed).toBe(true)

  // Get selection - this should not throw
  expect(renderer.getSelection()!.getSelectedText()).toBe("")

  // Update selection - this should not throw
  renderer.updateSelection(text, 8, 1)

  // Clear selection - this should not throw
  renderer.clearSelection()

  expect(renderer.getSelection()).toBeNull()
})

test("selected text joins same-row renderables without newlines", () => {
  const row = new BoxRenderable(renderer, {
    flexDirection: "row",
    width: 20,
    height: 1,
  })
  const left = new TextRenderable(renderer, {
    content: "Hello ",
    width: 6,
    height: 1,
    selectable: true,
  })
  const right = new TextRenderable(renderer, {
    content: "World",
    width: 5,
    height: 1,
    selectable: true,
  })

  row.add(left)
  row.add(right)
  renderer.root.add(row)
  renderOnce()

  renderer.startSelection(left, left.x, left.y)
  renderer.updateSelection(right, right.x + right.width, right.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("Hello World")
})

test("selected text keeps newlines between different rows", () => {
  const top = new TextRenderable(renderer, {
    content: "First row",
    position: "absolute",
    left: 0,
    top: 0,
    width: 9,
    height: 1,
    selectable: true,
  })
  const bottom = new TextRenderable(renderer, {
    content: "Second row",
    position: "absolute",
    left: 0,
    top: 1,
    width: 10,
    height: 1,
    selectable: true,
  })

  renderer.root.add(top)
  renderer.root.add(bottom)
  renderOnce()

  renderer.startSelection(top, top.x, top.y)
  renderer.updateSelection(bottom, bottom.x + bottom.width, bottom.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("First row\nSecond row")
})

test("selected text merges multiline same-row renderables by visual row", () => {
  const row = new BoxRenderable(renderer, {
    flexDirection: "row",
    width: 4,
    height: 2,
  })
  const left = new TextRenderable(renderer, {
    content: "A\nB",
    width: 1,
    height: 2,
    selectable: true,
  })
  const right = new TextRenderable(renderer, {
    content: "1\n2",
    width: 1,
    height: 2,
    selectable: true,
  })

  row.add(left)
  row.add(right)
  renderer.root.add(row)
  renderOnce()

  renderer.startSelection(left, left.x, left.y)
  renderer.updateSelection(right, right.x + right.width, right.y + 1, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("A1\nB2")
})

test("selected text keeps one blank line for each run of empty rows between blocks", () => {
  const column = new BoxRenderable(renderer, { flexDirection: "column", width: 30 })
  const header = new TextRenderable(renderer, { content: "Thought: 20:03", selectable: true })
  const body = new TextRenderable(renderer, { content: "First paragraph", marginTop: 1, selectable: true })
  // Padding and a border make three empty rows before the command and two after its output.
  const tool = new BoxRenderable(renderer, {
    flexDirection: "column",
    marginTop: 1,
    paddingTop: 1,
    paddingBottom: 1,
    border: ["top", "bottom"],
  })
  const command = new TextRenderable(renderer, { content: "$ date", selectable: true })
  const output = new TextRenderable(renderer, { content: "line one\nline two", marginTop: 1, selectable: true })
  const footer = new TextRenderable(renderer, { content: "done", marginTop: 1, selectable: true })

  tool.add(command)
  tool.add(output)
  column.add(header)
  column.add(body)
  column.add(tool)
  column.add(footer)
  renderer.root.add(column)
  renderOnce()

  renderer.startSelection(header, header.x, header.y)
  renderer.updateSelection(footer, footer.x + footer.width, footer.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe(
    "Thought: 20:03\n\nFirst paragraph\n\n$ date\n\nline one\nline two\n\ndone",
  )
})

test("selected text joins soft-wrapped rows without adding newlines or blank lines", () => {
  const column = new BoxRenderable(renderer, { flexDirection: "column", width: 10 })
  const wrapped = new TextRenderable(renderer, {
    content: "alpha beta gamma\nend",
    wrapMode: "word",
    selectable: true,
  })
  const after = new TextRenderable(renderer, { content: "next", selectable: true })

  column.add(wrapped)
  column.add(after)
  renderer.root.add(column)
  renderOnce()
  expect(wrapped.height).toBeGreaterThan(2)

  renderer.startSelection(wrapped, wrapped.x, wrapped.y)
  renderer.updateSelection(after, after.x + after.width, after.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("alpha beta gamma\nend\nnext")
})

test("selected text keeps the columns between same-row renderables as spaces", () => {
  const row = new BoxRenderable(renderer, { flexDirection: "row", gap: 1, width: 20, height: 1 })
  const arrow = new TextRenderable(renderer, { content: "▼", selectable: true })
  const heading = new TextRenderable(renderer, { content: "Todo", selectable: true })
  const summary = new TextRenderable(renderer, { content: "7+1/54", selectable: true })

  row.add(arrow)
  row.add(heading)
  row.add(summary)
  renderer.root.add(row)
  renderOnce()

  renderer.startSelection(arrow, arrow.x, arrow.y)
  renderer.updateSelection(summary, summary.x + summary.width, summary.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("▼ Todo 7+1/54")
})

test("selected text starting inside a block keeps the blank line after it", () => {
  const column = new BoxRenderable(renderer, { flexDirection: "column", width: 20 })
  const block = new TextRenderable(renderer, { content: "one\ntwo\nthree", selectable: true })
  const next = new TextRenderable(renderer, { content: "after", marginTop: 1, selectable: true })

  column.add(block)
  column.add(next)
  renderer.root.add(column)
  renderOnce()

  renderer.startSelection(block, block.x + 1, block.y + 1)
  renderer.updateSelection(next, next.x + next.width, next.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("wo\nthree\n\nafter")
})

async function addSelectableText(): Promise<TextRenderable> {
  const text = new TextRenderable(renderer, {
    content: "alpha beta gamma",
    width: 20,
    height: 1,
    selectable: true,
  })
  renderer.root.add(text)
  await renderOnce()
  return text
}

test("double-click on beta selects the word", async () => {
  const text = await addSelectableText()
  await mockMouse.doubleClick(text.x + 6, text.y)
  await renderOnce()
  expect(text.getSelectedText()).toBe("beta")
})

test("triple-click selects the line", async () => {
  const text = await addSelectableText()
  await mockMouse.click(text.x + 6, text.y)
  await mockMouse.click(text.x + 6, text.y)
  await mockMouse.click(text.x + 6, text.y)
  await renderOnce()
  expect(text.getSelectedText()).toBe("alpha beta gamma")
})

test("two clicks 600ms apart stay a cell press", async () => {
  const text = await addSelectableText()
  await mockMouse.click(text.x + 6, text.y)
  clock.advance(600)
  await mockMouse.click(text.x + 6, text.y)
  await renderOnce()
  expect(text.getSelectedText()).toBe("")
})

test("two clicks one cell apart start a new sequence", async () => {
  const text = await addSelectableText()
  await mockMouse.click(text.x + 6, text.y)
  await mockMouse.click(text.x + 8, text.y)
  await renderOnce()
  expect(text.getSelectedText()).toBe("")
})

test("double-click then drag onto the next word selects both", async () => {
  const text = await addSelectableText()
  await mockMouse.click(text.x + 6, text.y)
  await mockMouse.drag(text.x + 6, text.y, text.x + 12, text.y)
  await renderOnce()
  expect(text.getSelectedText()).toBe("beta gamma")
})

// A blank row, then a padded row holding an unselectable label beside a value.
async function addPaddedRows() {
  const column = new BoxRenderable(renderer, { flexDirection: "column", width: 20 })
  const blank = new BoxRenderable(renderer, { height: 1 })
  const row = new BoxRenderable(renderer, { flexDirection: "row", paddingLeft: 2, height: 1 })
  const label = new TextRenderable(renderer, { content: "Name: ", selectable: false })
  const value = new TextRenderable(renderer, { content: "World" })
  row.add(label)
  row.add(value)
  column.add(blank)
  column.add(row)
  renderer.root.add(column)
  await renderOnce()
  return { blank, row, label, value }
}

test("a drag starting on a blank cell selects nothing by default", async () => {
  const { row, value } = await addPaddedRows()
  await mockMouse.drag(row.x, row.y, value.x + 4, value.y)
  expect(renderer.getSelection()).toBeNull()
})

test("selectionStartsAnywhere: a drag starting in padding selects the selectable text it crosses", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  await mockMouse.drag(row.x, row.y, value.x + 2, value.y)
  expect(renderer.getSelection()?.getSelectedText()).toBe("Wor")
})

test("selectionStartsAnywhere: a drag starting on a blank row selects the rows below it", async () => {
  renderer.selectionStartsAnywhere = true
  const { blank, value } = await addPaddedRows()
  await mockMouse.drag(blank.x + 10, blank.y, value.x + 4, value.y)
  expect(renderer.getSelection()?.getSelectedText()).toBe("World")
})

test("selectionStartsAnywhere: a click without movement stays a click and selects nothing", async () => {
  renderer.selectionStartsAnywhere = true
  const { row } = await addPaddedRows()
  const ups: number[] = []
  row.onMouseUp = (event) => ups.push(event.x)
  await mockMouse.click(row.x, row.y)
  expect(ups).toEqual([row.x])
  expect(renderer.getSelection()).toBeNull()
})

test("selectionStartsAnywhere: a press whose handler prevents default keeps its drag", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  const drags: number[] = []
  row.onMouseDown = (event) => event.preventDefault()
  row.onMouseDrag = (event) => drags.push(event.x)
  await mockMouse.drag(row.x, row.y, value.x + 4, value.y)
  expect(renderer.getSelection()).toBeNull()
  expect(drags.length).toBeGreaterThan(0)
})

test("selected text measures a column gap from where the renderable on its left ends on screen", () => {
  const row = new BoxRenderable(renderer, { flexDirection: "row", gap: 1, width: 30, height: 1 })
  const time = new TextRenderable(renderer, { content: "Slot 06:45:" })
  const label = new TextRenderable(renderer, { content: "Ship" })
  // Copies the time as written, which is wider than the time it draws.
  time.getSelectedText = () => "Slot 2026-11-28T12:45Z:"

  row.add(time)
  row.add(label)
  renderer.root.add(row)
  renderOnce()

  renderer.startSelection(time, time.x, time.y)
  renderer.updateSelection(label, label.x + label.width, label.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("Slot 2026-11-28T12:45Z: Ship")
})

test("selectionStartsAnywhere: a drag starting on a box its own press replaced selects from the replacement", async () => {
  renderer.selectionStartsAnywhere = true
  // A 1x1 host whose overlay overflows it, as an app's root box holding a dialog: a walk from the root skips it.
  const host = new BoxRenderable(renderer, { width: 1, height: 1 })
  const column = new BoxRenderable(renderer, {
    position: "absolute",
    left: 0,
    top: 4,
    flexDirection: "column",
    width: 20,
  })
  const pressed = new BoxRenderable(renderer, { flexDirection: "row", paddingLeft: 2, height: 1 })
  const replacement = new BoxRenderable(renderer, { flexDirection: "row", paddingLeft: 2, height: 1 })
  replacement.add(new TextRenderable(renderer, { content: "Switch" }))
  pressed.add(new TextRenderable(renderer, { content: "Switch" }))
  // As a list redraws its rows when a press moves its highlight.
  pressed.onMouseDown = () => {
    column.remove(pressed)
    column.add(replacement)
  }
  column.add(pressed)
  host.add(column)
  renderer.root.add(host)
  await renderOnce()
  const { x, y } = pressed
  await mockMouse.pressDown(x, y)
  await renderOnce()
  await mockMouse.moveTo(x + 6, y)
  expect(renderer.getSelection()?.getSelectedText()).toBe("Switc")
  await mockMouse.release(x + 6, y)
})

// What the renderer's selection holds when a release finishes it, which is what copy-on-select copies.
function textOnRelease(): () => string | undefined {
  let text: string | undefined
  renderer.once(CliRenderEvents.SELECTION, (selection) => {
    text = selection.getSelectedText()
  })
  return () => text
}

test("selectionStartsAnywhere: consecutive drags from a blank row finish after a one-column slip", async () => {
  renderer.selectionStartsAnywhere = true
  const { blank, value } = await addPaddedRows()
  const endX = value.x + 4

  for (let attempt = 0; attempt < 2; attempt++) {
    const copied = textOnRelease()
    await mockMouse.pressDown(endX - 1, blank.y)
    await mockMouse.moveTo(endX, blank.y)
    await mockMouse.moveTo(endX, value.y)
    await mockMouse.release(endX, value.y)
    expect(copied()).toBe("World")
    await renderOnce()
  }
})

test("pointerClick: a press that stays put or slips one column is a click; another row or two columns is a drag", async () => {
  const text = await addSelectableText()
  const ups: boolean[] = []
  text.onMouseUp = (event) => ups.push(event.isDragging ?? false)
  const gesture = async (dx: number, dy: number) => {
    await mockMouse.pressDown(text.x + 6, text.y)
    if (dx || dy) await mockMouse.moveTo(text.x + 6 + dx, text.y + dy)
    await mockMouse.release(text.x + 6 + dx, text.y + dy)
    await renderOnce()
    const result = { moved: !renderer.pointerClick, selected: renderer.getSelection()?.getSelectedText() ?? null }
    renderer.clearSelection()
    return result
  }
  expect(await gesture(0, 0)).toEqual({ moved: false, selected: null })
  expect(await gesture(1, 0)).toEqual({ moved: false, selected: null })
  expect(await gesture(-1, 0)).toEqual({ moved: false, selected: null })
  expect(await gesture(2, 0)).toEqual({ moved: true, selected: "bet" })
  // The clicks reached the text as plain releases.
  expect(ups.slice(0, 3)).toEqual([false, false, false])
})

test("pointerClick: a drag between blank cells moves without selecting", async () => {
  renderer.selectionStartsAnywhere = true
  const { row } = await addPaddedRows()
  await mockMouse.drag(row.x, row.y - 1, row.x + 1, row.y)
  expect(renderer.pointerClick).toBe(false)
  expect(renderer.getSelection()?.getSelectedText() ?? "").toBe("")
})

test("a double-click keeps its word selection after the release", async () => {
  const text = await addSelectableText()
  await mockMouse.doubleClick(text.x + 7, text.y)
  await renderOnce()
  expect(renderer.getSelection()?.getSelectedText()).toBe("beta")
})

async function addScrolledLines(paddingLeft = 0) {
  const scroll = new ScrollBoxRenderable(renderer, { width: 20, height: 6, scrollY: true, paddingLeft })
  const lines = Array.from({ length: 12 }, (_, index) => new TextRenderable(renderer, { content: `Line ${index + 1}` }))
  for (const line of lines) scroll.add(line)
  renderer.root.add(scroll)
  await renderOnce()
  return { scroll, lines }
}

test("a wheel during a drag reaches the release: the line scrolled under the pointer is copied", async () => {
  const { scroll, lines } = await addScrolledLines()
  const copied = textOnRelease()
  const end = { x: lines[5].x + 6, y: lines[5].y }
  await mockMouse.pressDown(lines[1].x, lines[1].y)
  await mockMouse.moveTo(end.x, end.y)
  await mockMouse.scroll(end.x, end.y, "down")
  await renderOnce()
  expect(scroll.scrollTop).toBeGreaterThan(0)
  await mockMouse.release(end.x, end.y)
  const last = 6 + scroll.scrollTop
  expect(copied()).toBe(Array.from({ length: last - 1 }, (_, index) => `Line ${index + 2}`).join("\n"))
})

test("selectionStartsAnywhere: a drag from the margin through a wheel keeps a newline between lines", async () => {
  renderer.selectionStartsAnywhere = true
  const { scroll, lines } = await addScrolledLines(2)
  const copied = textOnRelease()
  const end = { x: lines[3].x + 6, y: lines[3].y }
  await mockMouse.pressDown(scroll.x, lines[1].y)
  await mockMouse.moveTo(end.x, end.y)
  await mockMouse.scroll(end.x, end.y, "down")
  await renderOnce()
  await mockMouse.release(end.x, end.y)
  const last = 4 + scroll.scrollTop
  expect(copied()).toBe(Array.from({ length: last - 1 }, (_, index) => `Line ${index + 2}`).join("\n"))
})

test("a fast drag that crosses into another container in one motion selects through its destination", async () => {
  const columns = new BoxRenderable(renderer, { flexDirection: "row", width: 40, height: 2 })
  const left = new BoxRenderable(renderer, { flexDirection: "column", width: 20 })
  const right = new BoxRenderable(renderer, { flexDirection: "column", width: 20 })
  const panes = [left, right].map((pane) => {
    const inner = new BoxRenderable(renderer, { flexDirection: "column" })
    pane.add(inner)
    columns.add(pane)
    return inner
  })
  const start = new TextRenderable(renderer, { content: "alpha" })
  const destination = new TextRenderable(renderer, { content: "omega" })
  panes[0].add(start)
  panes[1].add(destination)
  renderer.root.add(columns)
  await renderOnce()
  const copied = textOnRelease()
  await mockMouse.pressDown(start.x, start.y)
  await mockMouse.moveTo(destination.x + 5, destination.y)
  await mockMouse.release(destination.x + 5, destination.y)
  expect(copied()).toBe("alpha               omega")
})

test("a soft-wrapped line takes all its rows, so the next line pairs with the label beside it", () => {
  const row = new BoxRenderable(renderer, { flexDirection: "row", width: 30 })
  const transcript = new TextRenderable(renderer, {
    content: "alpha beta gamma\nnext",
    width: 10,
    wrapMode: "word",
  })
  const sidebar = new TextRenderable(renderer, { content: "A\nB\nC\nD", width: 5, marginLeft: 2 })
  row.add(transcript)
  row.add(sidebar)
  renderer.root.add(row)
  renderOnce()
  expect(transcript.lineInfo.lineSources.slice(0, 3)).toEqual([0, 0, 1])

  renderer.startSelection(transcript, transcript.x, transcript.y)
  renderer.updateSelection(sidebar, sidebar.x + 1, sidebar.y + 2, { finishDragging: true })

  // The wrapped line's rows hold A and B; "next" is drawn on C's row.
  expect(renderer.getSelection()?.getSelectedText()).toBe("alpha beta gamma  A\nB\nnext        C")
})

test("a block's own trailing empty line stays apart from the gap below it", () => {
  const column = new BoxRenderable(renderer, { flexDirection: "column", width: 20 })
  const block = new TextRenderable(renderer, { content: "code\n" })
  const next = new TextRenderable(renderer, { content: "after", marginTop: 1 })
  column.add(block)
  column.add(next)
  renderer.root.add(column)
  renderOnce()
  expect(block.height).toBe(2)

  renderer.startSelection(block, block.x, block.y)
  renderer.updateSelection(next, next.x + next.width, next.y, { finishDragging: true })

  expect(renderer.getSelection()?.getSelectedText()).toBe("code\n\n\nafter")
})

test("selectionStartsAnywhere: a drag from a margin outside the scrolled content follows the line beside the press", async () => {
  renderer.selectionStartsAnywhere = true
  const column = new BoxRenderable(renderer, { flexDirection: "column", paddingLeft: 2, width: 22, height: 6 })
  const scroll = new ScrollBoxRenderable(renderer, { width: 20, height: 6, scrollY: true })
  const lines = Array.from({ length: 12 }, (_, index) => new TextRenderable(renderer, { content: `Line ${index + 1}` }))
  for (const line of lines) scroll.add(line)
  column.add(scroll)
  renderer.root.add(column)
  await renderOnce()
  const copied = textOnRelease()
  const end = { x: lines[3].x + 6, y: lines[3].y }
  await mockMouse.pressDown(column.x, lines[1].y)
  await mockMouse.moveTo(end.x, end.y)
  await mockMouse.scroll(end.x, end.y, "down")
  await renderOnce()
  expect(scroll.scrollTop).toBeGreaterThan(0)
  await mockMouse.release(end.x, end.y)
  const last = 4 + scroll.scrollTop
  expect(copied()).toBe(Array.from({ length: last - 1 }, (_, index) => `Line ${index + 2}`).join("\n"))
})

test("selectionStartsAnywhere: a drag from the margin beside one multi-line text starts at the line beside the press", async () => {
  renderer.selectionStartsAnywhere = true
  const column = new BoxRenderable(renderer, { flexDirection: "column", paddingLeft: 3, width: 20 })
  const block = new TextRenderable(renderer, {
    content: Array.from({ length: 6 }, (_, index) => `Line ${index + 1}`).join("\n"),
  })
  column.add(block)
  renderer.root.add(column)
  await renderOnce()
  const copied = textOnRelease()
  await mockMouse.drag(column.x, block.y + 2, block.x + 6, block.y + 3)
  expect(copied()).toBe("Line 3\nLine 4")
})

test("pointerClick: a release in another cell with no motion event in between is a drag and selects", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  const copied = textOnRelease()
  await mockMouse.pressDown(row.x, row.y)
  await mockMouse.release(value.x + 3, value.y)
  expect(renderer.pointerClick).toBe(false)
  expect(copied()).toBe("Worl")
})

test("pointerClick: a right or middle press after a left click leaves no left verdict behind", async () => {
  const text = await addSelectableText()
  await mockMouse.click(text.x + 2, text.y)
  expect(renderer.pointerClick).toBe(true)
  for (const button of [MouseButtons.RIGHT, MouseButtons.MIDDLE]) {
    await mockMouse.pressDown(text.x + 2, text.y, button)
    expect(renderer.pointerClick).toBe(false)
    await mockMouse.release(text.x + 2, text.y, button)
    expect(renderer.pointerClick).toBe(false)
  }
})

test("pointerClick: a release with no press before it is no click", async () => {
  const text = await addSelectableText()
  const ups: boolean[] = []
  text.onMouseUp = () => ups.push(renderer.pointerClick)
  // Before any press, and again after a click's own release.
  await mockMouse.release(text.x + 2, text.y)
  await mockMouse.click(text.x + 2, text.y)
  await mockMouse.release(text.x + 2, text.y)
  expect(ups).toEqual([false, true, false])
})

test("pointerClick: losing terminal focus mid-drag cancels the gesture: its selection is dropped and its release is no click", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  const seen: string[] = []
  row.onMouseUp = () => seen.push(renderer.pointerClick ? "click" : "up")
  row.onMouseDragEnd = () => seen.push("drag-end")
  let selections = 0
  renderer.on(CliRenderEvents.SELECTION, () => selections++)
  await mockMouse.pressDown(row.x, row.y)
  await mockMouse.moveTo(value.x + 3, value.y)
  expect(renderer.getSelection()?.getSelectedText()).toBe("Worl")
  renderer.stdin.emit("data", Buffer.from("\x1b[O"))
  renderer.stdin.emit("data", Buffer.from("\x1b[I"))
  expect(renderer.getSelection()).toBeNull()
  // The button is still held: more motion selects nothing, and the release runs no click.
  await mockMouse.moveTo(value.x + 1, value.y)
  expect(renderer.getSelection()).toBeNull()
  await mockMouse.release(value.x + 1, value.y)
  expect(renderer.pointerClick).toBe(false)
  expect(renderer.getSelection()).toBeNull()
  expect(selections).toBe(0)
  expect(seen).not.toContain("click")
  // The next gesture judges afresh.
  await mockMouse.click(value.x + 1, value.y)
  expect(seen.at(-1)).toBe("click")
})

test("selectionStartsAnywhere: a drag's release reaches onMouseDragEnd, not onMouseUp; a click's reaches onMouseUp", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  const seen: string[] = []
  row.onMouseUp = () => seen.push("up")
  row.onMouseDragEnd = () => seen.push("drag-end")
  await mockMouse.drag(row.x, row.y, value.x + 3, value.y)
  await mockMouse.click(value.x + 1, value.y)
  expect(seen).toEqual(["drag-end", "up"])
})

test("selectionStartsAnywhere: a ctrl press that extends a selection is no click", async () => {
  renderer.selectionStartsAnywhere = true
  const text = await addSelectableText()
  const seen: string[] = []
  text.onMouseUp = () => seen.push("up")
  text.onMouseDragEnd = () => seen.push("drag-end")
  renderer.startSelection(text, text.x, text.y)
  renderer.updateSelection(text, text.x + 5, text.y, { finishDragging: true })
  await mockMouse.click(text.x + 10, text.y, MouseButtons.LEFT, { modifiers: { ctrl: true } })
  expect(renderer.pointerClick).toBe(false)
  expect(renderer.getSelection()?.getSelectedText()).toBe("alpha beta ")
  expect(seen).toEqual(["drag-end"])
})

test("selectionStartsAnywhere: the release of a selection focus loss cancelled reaches onMouseDragEnd, not onMouseUp", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  const seen: string[] = []
  row.onMouseUp = () => seen.push("up")
  row.onMouseDragEnd = () => seen.push("drag-end")
  await mockMouse.pressDown(row.x, row.y)
  await mockMouse.moveTo(value.x + 3, value.y)
  renderer.stdin.emit("data", Buffer.from("\x1b[O"))
  renderer.stdin.emit("data", Buffer.from("\x1b[I"))
  await mockMouse.release(value.x + 1, value.y)
  expect(seen).not.toContain("up")
  expect(seen).toContain("drag-end")
})

test("selectionStartsAnywhere: a control that claims its press still gets its release after focus loss", async () => {
  renderer.selectionStartsAnywhere = true
  const { row, value } = await addPaddedRows()
  const seen: string[] = []
  row.onMouseDown = (event) => event.preventDefault()
  row.onMouseUp = () => seen.push("up")
  row.onMouseDragEnd = () => seen.push("drag-end")
  await mockMouse.pressDown(row.x, row.y)
  await mockMouse.moveTo(value.x + 3, value.y)
  renderer.stdin.emit("data", Buffer.from("\x1b[O"))
  renderer.stdin.emit("data", Buffer.from("\x1b[I"))
  await mockMouse.release(value.x + 1, value.y)
  // A captured drag's release reaches the capture and the release target, both as ordinary releases.
  expect(seen).toContain("up")
  expect(renderer.pointerClick).toBe(false)
})
