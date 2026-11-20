import { equipmentCondition } from '../data/equipmentCatalog'
import './EquipmentCallout.css'

export default function EquipmentCallout({ number, name, position: [x, y], label: [lx, ly], life, selected = false, onSelect, controls, disabled = false }) {
  const condition = equipmentCondition(life)
  const configured = life !== null && life !== undefined
  const edgeX = Math.max(lx - 98, Math.min(lx + 98, x))
  const edgeY = Math.abs(x - lx) > 105 && Math.abs(y - ly) < 29 ? y : y > ly ? ly + 29 : ly - 29
  function choose(event) {
    if (disabled) return
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    onSelect?.()
  }
  return <g className={`equipment-callout ${selected ? 'is-selected' : ''}`} role="button" tabIndex={disabled ? -1 : 0}
    aria-label={`${name}, ${configured ? `niveau de vie ${Number(life)} %` : 'fiche à compléter'}`} aria-pressed={selected} aria-controls={controls} aria-disabled={disabled || undefined}
    onClick={choose} onKeyDown={choose}>
    <path className="equipment-callout-leader" d={`M${x} ${y}L${edgeX} ${edgeY}`} fill="none"/>
    <rect className="equipment-callout-box" x={lx - 105} y={ly - 29} width="210" height="58" rx="5"/>
    <text x={lx} y={ly - 5} className="equipment-callout-label">{number} · {name}</text>
    <text x={lx} y={ly + 15} className="equipment-callout-state" fill={condition.color}>{configured ? `${Number(life)} % · ${condition.label}` : 'Fiche à compléter'}</text>
    <circle className="equipment-callout-circle" cx={x} cy={y} r="12" fill="var(--paper)" stroke="var(--blue)" strokeWidth="2"/>
    <text x={x} y={y + 4} className="equipment-callout-marker" fill={condition.color}>{number}</text>
  </g>
}
