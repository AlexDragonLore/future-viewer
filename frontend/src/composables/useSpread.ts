import { SpreadType } from '@/types'

export interface SlotLayout {
  x: number
  y: number
}

function playArea(height: number) {
  const landscape = height < 430
  const top = landscape ? 56 : Math.max(108, height * .18)
  const bottom = landscape ? 62 : Math.max(82, height * .12)
  return { top, available: Math.max(60, height - top - bottom) }
}

export function computeCardWidth(type: SpreadType, boardWidth: number, boardHeight = 0): number {
  if (!boardWidth || boardWidth <= 0) return 140
  const available = boardHeight ? playArea(boardHeight).available : Infinity
  switch (type) {
    case SpreadType.SingleCard:
      return Math.min(200, Math.max(96, boardWidth * .55), available / 1.65)
    case SpreadType.ThreeCard:
      return Math.min(140, Math.max(72, (boardWidth - 40) / 3), available / 1.65)
    case SpreadType.CelticCross: {
      const narrow = boardWidth <= 520
      const columns = narrow ? 4 : 5
      const rows = narrow ? 3 : 2
      const maxWidth = Math.max(48, (boardWidth - (columns + 1) * 10) / columns)
      return Math.min(140, maxWidth, (available / rows - 10) / 1.65)
    }
    default:
      return 140
  }
}

export function computeSlots(type: SpreadType, boardWidth: number, boardHeight: number): SlotLayout[] {
  const x = boardWidth / 2
  const area = playArea(boardHeight)
  const width = computeCardWidth(type, boardWidth, boardHeight)
  const y = boardWidth > 640 && width * 1.65 < boardHeight - 2 * area.top
    ? boardHeight / 2 : area.top + area.available / 2

  switch (type) {
    case SpreadType.ThreeCard: {
      const gap = Math.min(width + 44, (boardWidth - width - 18) / 2)
      return [{ x: x - gap, y }, { x, y }, { x: x + gap, y }]
    }
    case SpreadType.CelticCross: {
      // Deal in reading order. A literal cross on a shallow board used to
      // cover the first card completely and clip the top and bottom positions.
      const columns = boardWidth <= 520 ? 4 : 5
      const rows = Math.ceil(10 / columns)
      return Array.from({ length: 10 }, (_, i) => {
        const row = Math.floor(i / columns)
        const inRow = Math.min(columns, 10 - row * columns)
        return {
          x: x + (i % columns - (inRow - 1) / 2) * (width + 10),
          y: area.top + area.available / 2 + (row - (rows - 1) / 2) * (width * 1.65 + 10),
        }
      })
    }
    default:
      return [{ x, y }]
  }
}
