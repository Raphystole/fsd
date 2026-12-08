import { Wrench, X } from 'lucide-react'
import { equipmentCondition } from '../data/equipmentCatalog'
import EquipmentActions from './EquipmentActions'

export function EquipmentSheetHeader({ code, name, zone, titleId, onBack, onEdit, onMove, saving, actionsDisabled = saving }) {
  return <header className="equipment-sheet-summary">
    <div className="equipment-panel-heading">
      <span className="section-kicker">FICHE ÉQUIPEMENT / {code}</span>
      {onBack && <button type="button" className="icon-button" disabled={saving} onClick={onBack}
        aria-label="Retour aux équipements"><X size={18}/></button>}
    </div>
    <h2 className="equipment-sheet-title" id={titleId}>{name}</h2>
    {zone && <p className="equipment-sheet-zone">{zone}</p>}
    <EquipmentActions onEdit={onEdit} onMove={onMove} disabled={actionsDisabled}/>
  </header>
}

export function EquipmentComponentList({ records = [], definitions = records, canWrite, onSelect }) {
  return <section className="equipment-components">
    <span className="section-kicker">SUIVI DE MAINTENANCE</span>
    <h3>Fiche de maintenance</h3>
    {definitions.map(({ code, name }) => {
      const record = records.find(item => item.code === code)
      const condition = equipmentCondition(record?.life)
      const nextDate = record?.next ? new Date(`${record.next}T12:00:00`).toLocaleDateString('fr-FR') : 'Non renseigné'
      return <button type="button" className="equipment-component-button" key={code} onClick={() => onSelect(code)}>
        <span>
          <strong>{name}</strong>
          {record?.life != null && <small style={{ color: condition.color }}>{Number(record.life)} % · {condition.label}</small>}
          {record && <small>Préventif · {nextDate}</small>}
          <small>{!canWrite ? 'Consulter la fiche' : record ? 'Modifier la fiche' : 'Compléter la fiche'}</small>
        </span>
        <Wrench size={17} aria-hidden="true"/>
      </button>
    })}
  </section>
}
