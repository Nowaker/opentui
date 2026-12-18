import { Renderable } from "../Renderable.js"
import { stringWidth } from "../platform/runtime.js"
import type { LineInfoProvider, SelectionBehavior, ViewportBounds } from "../types.js"
import { coordinateToCharacterIndex, fonts, getCharacterPositions } from "./ascii.font.js"

class SelectionAnchor {
  private relativeX: number
  private relativeY: number

  constructor(
    private renderable: Renderable,
    absoluteX: number,
    absoluteY: number,
  ) {
    this.relativeX = absoluteX - Math.trunc(this.renderable.x)
    this.relativeY = absoluteY - Math.trunc(this.renderable.y)
  }

  get x(): number {
    return Math.trunc(this.renderable.x) + this.relativeX
  }

  get y(): number {
    return Math.trunc(this.renderable.y) + this.relativeY
  }
}

export class Selection {
  private _anchor: SelectionAnchor
  private _focus: { x: number; y: number }
  private _selectedRenderables: Renderable[] = []
  private _touchedRenderables: Renderable[] = []
  private _isActive: boolean = true
  private _isDragging: boolean = true
  private _isStart: boolean = false
  behavior: SelectionBehavior

  constructor(
    anchorRenderable: Renderable,
    anchor: { x: number; y: number },
    focus: { x: number; y: number },
    behavior: SelectionBehavior = "cell",
  ) {
    this._anchor = new SelectionAnchor(anchorRenderable, anchor.x, anchor.y)
    this._focus = { ...focus }
    this.behavior = behavior
  }

  get isStart(): boolean {
    return this._isStart
  }

  set isStart(value: boolean) {
    this._isStart = value
  }

  get anchor(): { x: number; y: number } {
    return { x: this._anchor.x, y: this._anchor.y }
  }

  get focus(): { x: number; y: number } {
    return { ...this._focus }
  }

  set focus(value: { x: number; y: number }) {
    this._focus = { ...value }
  }

  get isActive(): boolean {
    return this._isActive
  }

  set isActive(value: boolean) {
    this._isActive = value
  }

  get isDragging(): boolean {
    return this._isDragging
  }

  set isDragging(value: boolean) {
    this._isDragging = value
  }

  get bounds(): ViewportBounds {
    const minX = Math.min(this._anchor.x, this._focus.x)
    const maxX = Math.max(this._anchor.x, this._focus.x)
    const minY = Math.min(this._anchor.y, this._focus.y)
    const maxY = Math.max(this._anchor.y, this._focus.y)

    // Selection bounds are inclusive of both anchor and focus
    // A selection from (0,0) to (0,0) covers 1 cell
    // A selection from (0,0) to (5,3) covers cells from (0,0) to (5,3) inclusive
    const width = maxX - minX + 1
    const height = maxY - minY + 1

    return {
      x: minX,
      y: minY,
      width,
      height,
    }
  }

  updateSelectedRenderables(selectedRenderables: Renderable[]): void {
    this._selectedRenderables = selectedRenderables
  }

  get selectedRenderables(): Renderable[] {
    return this._selectedRenderables
  }

  updateTouchedRenderables(touchedRenderables: Renderable[]): void {
    this._touchedRenderables = touchedRenderables
  }

  get touchedRenderables(): Renderable[] {
    return this._touchedRenderables
  }

  getSelectedText(): string {
    const selectedTextsByLine = new Map<number, Array<{ x: number; end: number; text: string }>>()
    // Rows a selected renderable occupies, including the rows its soft-wrapped lines continue on.
    const coveredRows = new Set<number>()
    const bounds = this.bounds
    const anchor = this.anchor
    const start =
      anchor.y < this._focus.y || (anchor.y === this._focus.y && anchor.x <= this._focus.x) ? anchor : this._focus
    const selectedRenderables = this._selectedRenderables
      // Sort by reading order: top-to-bottom, then left-to-right
      .sort((a, b) => {
        const aY = a.y
        const bY = b.y
        if (aY !== bY) {
          return aY - bY
        }
        return a.x - b.x
      })
      .filter((renderable) => !renderable.isDestroyed)

    for (const renderable of selectedRenderables) {
      const text = renderable.getSelectedText()
      if (!text) continue
      // A renderable that begins above the selection contributes text from the selection's first row on.
      const top = Math.max(renderable.y, bounds.y)
      const bottom = Math.min(renderable.y + renderable.height, bounds.y + bounds.height) - 1
      for (let y = top; y <= bottom; y += 1) coveredRows.add(y)
      const lines = text.split("\n")
      const drawn = drawnLines(renderable, top, bottom, lines.length)
      for (let index = 0; index < lines.length; index += 1) {
        const y = drawn?.[index].y ?? top + index
        const x = index === 0 && y === start.y ? Math.max(renderable.x, start.x) : renderable.x
        const end = drawn
          ? renderable.x + drawn[index].width
          : Math.min(renderable.x + renderable.width, x + stringWidth(lines[index]))
        const line = selectedTextsByLine.get(y) ?? []
        line.push({ x, end, text: lines[index] })
        selectedTextsByLine.set(y, line)
      }
    }

    const rows = [...selectedTextsByLine.keys()]
    if (rows.length === 0) return ""
    const last = Math.max(...rows)
    const output: string[] = []
    let gap = false
    for (let y = Math.min(...rows); y <= last; y += 1) {
      const line = selectedTextsByLine.get(y)
      if (line) {
        output.push(joinRow(line))
        gap = false
        continue
      }
      // Rows no selected text occupies separate blocks on screen. A run of them, however tall its
      // margins, padding or borders make it, reads as one blank line. An empty line a renderable
      // draws itself, such as a code block's last line, is text and stays its own line.
      if (!coveredRows.has(y) && !gap) {
        output.push("")
        gap = true
      }
    }
    return output.join("\n")
  }
}

// Where each selected logical line is drawn: the screen row it starts on and how wide its first row is.
// A text renderable reports which logical line each of its rows draws, so a soft-wrapped line takes all
// of its rows and the next line starts below them. A renderable without that layout draws one line per
// row, and the caller measures its text instead.
function drawnLines(
  renderable: Renderable,
  top: number,
  bottom: number,
  count: number,
): Array<{ y: number; width: number }> | undefined {
  const layout = renderable as Renderable & Partial<LineInfoProvider> & { scrollY?: number }
  const info = layout.lineInfo
  if (!info || bottom < top) return
  const offset = (layout.scrollY ?? 0) - renderable.y
  const lines: Array<{ y: number; width: number }> = []
  for (let y = top; y <= bottom; y += 1) {
    const source = info.lineSources[y + offset]
    if (source === undefined) break
    if (y === top || source !== info.lineSources[y + offset - 1]) lines.push({ y, width: info.lineWidthCols[y + offset] ?? 0 })
  }
  // The last row a selection reaches may hold none of the renderable's text; its line is not in the copy.
  return lines.length >= count ? lines.slice(0, count) : undefined
}

// Renderables side by side on one row keep the columns between them, as spaces. A gap is
// measured from where the text on its left is drawn to end, not from the copied text, because a
// renderable may copy text other than what it draws.
function joinRow(segments: Array<{ x: number; end: number; text: string }>): string {
  const sorted = segments.sort((left, right) => left.x - right.x)
  let end = sorted[0].x
  let text = ""
  for (const segment of sorted) {
    text += " ".repeat(Math.max(0, segment.x - end)) + segment.text
    end = segment.end
  }
  return text
}

export interface LocalSelectionBounds {
  anchorX: number
  anchorY: number
  focusX: number
  focusY: number
  isActive: boolean
  behavior: SelectionBehavior
}

export function convertGlobalToLocalSelection(
  globalSelection: Selection | null,
  localX: number,
  localY: number,
): LocalSelectionBounds | null {
  if (!globalSelection?.isActive) {
    return null
  }

  return {
    anchorX: globalSelection.anchor.x - localX,
    anchorY: globalSelection.anchor.y - localY,
    focusX: globalSelection.focus.x - localX,
    focusY: globalSelection.focus.y - localY,
    isActive: true,
    behavior: globalSelection.behavior,
  }
}

export class ASCIIFontSelectionHelper {
  private localSelection: { start: number; end: number } | null = null

  constructor(
    private getText: () => string,
    private getFont: () => keyof typeof fonts,
  ) {}

  hasSelection(): boolean {
    return this.localSelection !== null
  }

  getSelection(): { start: number; end: number } | null {
    return this.localSelection
  }

  shouldStartSelection(localX: number, localY: number, width: number, height: number): boolean {
    if (localX < 0 || localX >= width || localY < 0 || localY >= height) {
      return false
    }

    const text = this.getText()
    const font = this.getFont()
    const charIndex = coordinateToCharacterIndex(localX, text, font)

    return charIndex >= 0 && charIndex <= text.length
  }

  onLocalSelectionChanged(localSelection: LocalSelectionBounds | null, width: number, height: number): boolean {
    const previousSelection = this.localSelection

    if (!localSelection?.isActive) {
      this.localSelection = null
      return previousSelection !== null
    }

    const text = this.getText()
    const font = this.getFont()
    const positions = getCharacterPositions(text, font)
    const minY = Math.min(localSelection.anchorY, localSelection.focusY)
    const maxY = Math.max(localSelection.anchorY, localSelection.focusY)

    // Completely above or below this glyph row: not selected.
    if (maxY < 0 || minY > height - 1) {
      this.localSelection = null
      return previousSelection !== null
    }

    const indexAt = (x: number, y: number): number => {
      if (y < 0) return 0
      if (y > height - 1) return text.length
      if (x < 0) return 0
      if (x >= width) return text.length
      for (let index = 1; index < positions.length; index += 1) {
        if (x < positions[index]) return index - 1
      }
      return text.length
    }

    const anchorIndex = indexAt(localSelection.anchorX, localSelection.anchorY)
    const focusIndex = indexAt(localSelection.focusX, localSelection.focusY)
    const start = Math.min(anchorIndex, focusIndex)
    const end = Math.min(Math.max(anchorIndex, focusIndex) + 1, text.length)
    const samePoint =
      localSelection.anchorX === localSelection.focusX && localSelection.anchorY === localSelection.focusY

    if (samePoint || start >= end) {
      this.localSelection = null
    } else {
      this.localSelection = { start, end }
    }

    return (
      previousSelection?.start !== this.localSelection?.start || previousSelection?.end !== this.localSelection?.end
    )
  }
}
