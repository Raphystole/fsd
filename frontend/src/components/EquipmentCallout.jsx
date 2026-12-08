import { useEffect, useRef, useState } from 'react'
import { equipmentCondition } from '../data/equipmentCatalog'
import './EquipmentCallout.css'

const cardWidth = 174
const cardHeight = 42
const markerRadius = 10
const cardOffsets = [0, -1, 1, -2, 2].flatMap(column => [0, -1, 1, -2, 2, -3, 3].map(row => [column * 45, row * 50]))
  .sort(([ax, ay], [bx, by]) => Math.hypot(ax, ay) - Math.hypot(bx, by))

function placeCards(items, frame) {
  if (!frame || frame.width < cardWidth + 16 || frame.height < cardHeight + 16) return []

  const { scale, left, top, width, height } = frame
  const halfWidth = cardWidth / (2 * scale)
  const halfHeight = cardHeight / (2 * scale)
  const margin = 8 / scale
  const markers = items.map(({ position: [x, y] }) => ({ x, y, halfWidth: markerRadius / scale, halfHeight: markerRadius / scale }))
  const occupied = []
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value))
  const overlaps = (a, b) => Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + margin &&
    Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight + margin

  return items.map(({ label: [x, y] }) => {
    for (const [dx, dy] of cardOffsets) {
      const centerX = clamp(x + dx / scale, left + halfWidth + margin, left + width / scale - halfWidth - margin)
      const centerY = clamp(y + dy / scale, top + halfHeight + margin, top + height / scale - halfHeight - margin)
      const candidate = { x: centerX, y: centerY, halfWidth, halfHeight }
      if (markers.some(marker => overlaps(candidate, marker)) || occupied.some(card => overlaps(candidate, card))) continue
      occupied.push(candidate)
      return candidate
    }
    return null
  })
}

function EquipmentCallout({ item, card, scale, controls, disabled, onSelect }) {
  const { code, number, name, position: [x, y], life, selected } = item
  const condition = equipmentCondition(life)
  const configured = life != null
  const status = configured ? `${Number(life)} % · ${condition.label}` : 'Fiche à compléter'
  const accessibleName = `${name}, ${configured ? `niveau de vie ${Number(life)} %` : 'fiche à compléter'}`

  function choose(event) {
    if (disabled || (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ')) return
    event.preventDefault()
    onSelect?.(code)
  }

  return <g className={`equipment-callout ${selected ? 'is-selected' : ''}`} role="button" tabIndex={disabled ? -1 : 0}
    aria-label={accessibleName} aria-pressed={selected} aria-controls={controls} aria-disabled={disabled || undefined}
    onClick={choose} onKeyDown={choose}>
    <title>{accessibleName}</title>
    {card && <g transform={`translate(${card.x} ${card.y}) scale(${1 / scale})`} aria-hidden="true">
        <rect className="equipment-callout-box" x={-cardWidth / 2} y={-cardHeight / 2} width={cardWidth} height={cardHeight} rx="5"/>
        <foreignObject x={-cardWidth / 2 + 8} y={-cardHeight / 2} width={cardWidth - 16} height={cardHeight} pointerEvents="none">
          <div className="equipment-callout-copy">
            <span className="equipment-callout-label">{number} · {name}</span>
            <span className="equipment-callout-state" style={{ color: condition.color }}>{status}</span>
          </div>
        </foreignObject>
    </g>}
    <g transform={`translate(${x} ${y}) scale(${1 / scale})`} aria-hidden="true">
      <circle className="equipment-callout-circle" r={markerRadius} fill="var(--paper)" stroke="var(--blue)" strokeWidth="2"/>
      <text y="3.5" className="equipment-callout-marker" fill={condition.color}>{number}</text>
    </g>
  </g>
}

export default function EquipmentCallouts({ items, controls, disabled, onSelect }) {
  const group = useRef(null)
  const [frame, setFrame] = useState(null)
  useEffect(() => {
    const svg = group.current?.ownerSVGElement
    if (!svg) return

    const observer = new ResizeObserver(() => {
      const matrix = svg.getScreenCTM()
      if (!matrix?.a) return
      const bounds = svg.getBoundingClientRect()
      const origin = new DOMPoint(bounds.left, bounds.top).matrixTransform(matrix.inverse())
      setFrame({ scale: matrix.a, left: origin.x, top: origin.y, width: bounds.width, height: bounds.height })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  const cards = placeCards(items, frame)
  return <g ref={group}>
    <g aria-hidden="true" pointerEvents="none">
      {items.map(({ code, position: [x, y] }, index) => {
        const card = cards[index]
        if (!card) return null
        const dx = x - card.x
        const dy = y - card.y
        const edge = Math.max(Math.abs(dx) / card.halfWidth, Math.abs(dy) / card.halfHeight)
        return <path key={code} className="equipment-callout-leader" d={`M${x} ${y}L${card.x + dx / edge} ${card.y + dy / edge}`} fill="none"/>
      })}
    </g>
    {items.map((item, index) => <EquipmentCallout key={item.code} item={item} card={cards[index]} scale={frame?.scale ?? 1}
      controls={controls} disabled={disabled} onSelect={onSelect}/>)}
  </g>
}
