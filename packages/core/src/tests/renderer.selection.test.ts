import { test, expect, beforeEach, afterEach } from "bun:test"
import { createTestRenderer, type MockMouse, type TestRenderer } from "../testing/test-renderer.js"
import { ManualClock } from "../testing/manual-clock.js"
import { BoxRenderable } from "../renderables/Box.js"
import { TextRenderable } from "../renderables/Text.js"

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
  const column = new BoxRenderable(renderer, { position: "absolute", left: 0, top: 4, flexDirection: "column", width: 20 })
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
