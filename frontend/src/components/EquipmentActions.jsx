import { MapPin, Wrench } from 'lucide-react'

export default function EquipmentActions({ onEdit, onMove, disabled = false }) {
  if (!onEdit && !onMove) return null
  return <div className="equipment-sheet-actions" aria-label="Actions de l’équipement">
    {onEdit && <button type="button" className="outline-button" disabled={disabled} onClick={onEdit}><Wrench size={15}/>Modifier l’équipement</button>}
    {onMove && <button type="button" className="outline-button" disabled={disabled} onClick={onMove}><MapPin size={15}/>Déplacer sur le plan</button>}
  </div>
}
