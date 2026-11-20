import { useState } from 'react'
import { ArrowLeft, Wrench, X } from 'lucide-react'
import FusionSketch from '../components/FusionSketch'
import EquipmentActions from '../components/EquipmentActions'
import { useAuth } from '../auth/AuthContext'
import { catalogApi, equipmentCondition, fusionComponents } from '../data/equipmentCatalog'
import './Conveyor.css'
import './Fusion.css'

const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR') : 'Non renseignée'

export default function Fusion({ equipment, onBack, onChange, onEdit, onMove }) {
  const { can } = useAuth()
  const canWrite = can('equipment', 'write')
  const [selectedCode, setSelectedCode] = useState(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const definition = fusionComponents.find(item => item.code === selectedCode)
  const component = equipment.components?.find(item => item.code === selectedCode)
  const configured = component?.life !== null && component?.life !== undefined
  const condition = equipmentCondition(component?.life)
  const overdue = component?.next && component.next < new Date().toLocaleDateString('sv-SE')

  function select(code) {
    if (saving) return
    setSelectedCode(code); setEditing(false); setError(''); setMessage('')
  }
  async function save(event) {
    event.preventDefault()
    if (!canWrite || saving || !definition) return
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setSaving(true); setError(''); setMessage('')
    try {
      const updated = await catalogApi(`/${encodeURIComponent(equipment.code)}/components/${encodeURIComponent(selectedCode)}`, 'PUT', {
        name: definition.name,
        life: form.life === '' ? null : Number(form.life),
        last: form.last || null, next: form.next || null, note: form.note,
        sort_order: fusionComponents.findIndex(item => item.code === selectedCode),
      })
      onChange(updated); setEditing(false); setMessage('Fiche enregistrée dans la base des équipements.')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }

  return <div className="page page-frame conveyor-page fusion-page">
    <header className="conveyor-heading">
      <div className="eyebrow"><button type="button" disabled={saving} onClick={onBack}>ÉQUIPEMENTS</button><span>/ {equipment.code}</span></div>
      <div className="hero-copy"><h1>{equipment.name}</h1></div>
    </header>
    <section className="conveyor-stage fusion-stage" aria-label="Vue isométrique des deux fours de fusion avec aspirations et vérins de basculement">
      <FusionSketch components={equipment.components ?? []} selectedCode={selectedCode} onSelect={select} disabled={saving}/>
    </section>
    <aside id="fusion-component-detail" className="conveyor-detail fusion-detail" aria-labelledby="fusion-component-title">
      {definition ? <>
        <div className="section-heading"><span className="section-kicker">FICHE COMPOSANT / {equipment.code}</span><button className="icon-button" disabled={saving} onClick={() => select(null)} aria-label="Fermer la fiche"><X size={20}/></button></div>
        <h2 id="fusion-component-title">{definition.name}</h2>
        {editing && canWrite ? <form key={selectedCode} onSubmit={save} className="conveyor-form"><fieldset className="fusion-form-fields" disabled={saving}>
          <label>Niveau de vie estimé (%)<input className="form-control" name="life" type="number" min="0" max="100" step="0.01" defaultValue={component?.life ?? ''}/></label>
          <label>Dernier préventif<input className="form-control" name="last" type="date" defaultValue={component?.last ?? ''}/></label>
          <label>Prochain préventif<input className="form-control" name="next" type="date" defaultValue={component?.next ?? ''}/></label>
          <label>Observations<textarea className="form-control" name="note" maxLength="2000" rows="3" defaultValue={component?.note ?? ''}/></label>
          <button type="submit" className="primary-cta">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          <button type="button" className="text-button" onClick={() => { setEditing(false); setError('') }}>Annuler</button>
        </fieldset></form> : <>
          <div className="shift-now"><strong>{configured ? `${Number(component.life)} %` : '—'}</strong><span style={{ color: condition.color }}>{configured ? `${condition.label} · Niveau de vie estimé` : 'Niveau de vie à renseigner'}</span>{configured && <div className="progress"><i style={{ width: `${component.life}%`, background: condition.color }}/></div>}</div>
          <dl><dt>Dernier préventif</dt><dd>{dateLabel(component?.last)}</dd><dt>Prochain préventif</dt><dd>{dateLabel(component?.next)}{overdue && ' · En retard'}</dd></dl>
          <p>{component?.note || 'Aucune observation.'}</p>
          {canWrite ? <button className="primary-cta" disabled={saving} onClick={() => { if (canWrite) { setEditing(true); setError(''); setMessage('') } }}>Mettre à jour la fiche<Wrench size={16}/></button> : <p className="equipment-form-help">Lecture seule</p>}
        </>}
        {error && <p className="equipment-error" role="alert">{error}</p>}<p className="equipment-message" role="status">{message}</p>
      </> : <div className="conveyor-detail-empty"><span className="section-kicker">FICHE COMPOSANT / {equipment.code}</span><h2 id="fusion-component-title">Vos fours, en détail</h2><p>Sélectionnez une bobine, un couvercle ou les vérins de basculement pour consulter sa fiche de maintenance.</p><Wrench size={28} strokeWidth={1}/></div>}
      <EquipmentActions onEdit={canWrite ? onEdit : undefined} onMove={canWrite ? onMove : undefined} disabled={saving || !canWrite}/>
    </aside>
    <footer className="conveyor-footer fusion-footer"><button className="text-button" disabled={saving} onClick={onBack}><ArrowLeft size={15}/>Retour aux équipements</button><span>CROQUIS TECHNIQUE · FOURS DE FUSION</span></footer>
  </div>
}
