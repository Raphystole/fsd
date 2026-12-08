import { useEffect, useState } from 'react'
import RouteBreadcrumb from '../components/RouteBreadcrumb'
import { Wrench, X } from 'lucide-react'
import ConveyorSketch from '../components/ConveyorSketch'
import { EquipmentComponentList, EquipmentSheetHeader } from '../components/EquipmentSheet'
import { useAuth } from '../auth/AuthContext'
import { apiFetch } from '../auth/api'
import './Conveyor.css'

const initialParts = [
  { id: 'tail', name: 'Tambour de pied', life: 85, last: '2026-10-12', next: '2026-12-12', note: 'Roulements graissés. Contrôler la tension au prochain passage.' },
  { id: 'belt', name: 'Bande transporteuse', life: 42, last: '2026-10-20', next: '2026-11-12', note: 'Usure des rives et jonction à surveiller. Prévoir un contrôle visuel.' },
  { id: 'head', name: 'Tambour de tête', life: 72, last: '2026-10-15', next: '2026-11-15', note: 'Garnissage correct. Vérifier l’alignement et les paliers.' },
  { id: 'rollers', name: 'Rouleaux porteurs et de retour', life: 28, last: '2026-09-18', next: '2026-10-30', note: 'Bruit sur deux rouleaux porteurs. Contrôle et remplacement à prévoir.' },
  { id: 'drive', name: 'Motoréducteur', life: 91, last: '2026-10-05', next: '2027-01-05', note: 'Niveau d’huile contrôlé. Aucun échauffement relevé.' },
]
const storageKey = 'fsd-conveyor-cv01-v1'
const equipmentCode = '1SB105'
const subcomponentNames = { motor: 'Moteur', reducer: 'Réducteur' }
const status = life => life === null || life === undefined ? { label: 'À renseigner', color: '#777f7c' } : life <= 30 ? { label: 'À traiter', color: '#c44638' } : life <= 60 ? { label: 'À surveiller', color: '#ab6b0a' } : { label: 'Bon état', color: '#208062' }
const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR') : 'Non renseignée'
async function equipmentApi(path, method = 'GET', body) {
  const response = await apiFetch('/api/equipments' + path, { method, headers: { 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    const failure = new Error(typeof error?.detail === 'string' ? error.detail : 'Le service des équipements est indisponible.')
    failure.status = response.status
    throw failure
  }
  return response.json()
}
const fromEquipment = equipment => equipment.components.map(component => ({
  id: component.code,
  parentCode: component.parent_code,
  sortOrder: component.sort_order,
  name: component.name,
  life: component.life === null ? null : Number(component.life),
  last: component.last ?? '',
  next: component.next ?? '',
  note: component.note ?? '',
}))
function saveLegacyCache(components) {
  const roots = components.filter(component => !component.parentCode)
  const legacy = initialParts.map(initial => ({ ...initial, ...roots.find(component => component.id === initial.id), id: initial.id, name: initial.name }))
  try { sessionStorage.setItem(storageKey, JSON.stringify(legacy)) } catch { /* The database remains the source of truth. */ }
  try { localStorage.removeItem(storageKey) } catch { /* Confirmed database records are already persisted. */ }
}
function readParts() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || localStorage.getItem(storageKey))
    if (Array.isArray(saved) && saved.length === initialParts.length && initialParts.every(p => saved.some(s => s.id === p.id && Number.isFinite(s.life) && s.life >= 0 && s.life <= 100 && ['last', 'next', 'note'].every(k => typeof s[k] === 'string')))) return initialParts.map(p => ({ ...p, ...saved.find(s => s.id === p.id), name: p.name }))
  } catch { /* Use demo data when storage is unavailable. */ }
  return initialParts
}

function DriveComponents({ parts, canWrite, saving, onEdit }) {
  const childrenByParent = new Map()
  for (const component of parts) {
    if (!component.parentCode || component.id === 'drive') continue
    if (!childrenByParent.has(component.parentCode)) childrenByParent.set(component.parentCode, [])
    childrenByParent.get(component.parentCode).push(component)
  }
  const defaults = Object.entries(subcomponentNames)
    .filter(([id]) => !parts.some(component => component.id === id))
    .map(([id, name]) => ({ id, name, life: null }))
  childrenByParent.set('drive', [...(childrenByParent.get('drive') ?? []), ...defaults])

  function renderChildren(parentCode) {
    const children = childrenByParent.get(parentCode)
    if (!children?.length) return null

    return <ul className="drive-subcomponent-list">{children.map(child => {
      const configured = child.life != null
      const details = status(child.life)
      const action = !canWrite ? 'Lecture seule' : configured ? 'Modifier la fiche' : 'Compléter la fiche'
      return <li key={child.id}>
        <button type="button" className="drive-subcomponent" disabled={saving || !canWrite}
          aria-label={`${child.name}, ${action.toLocaleLowerCase('fr')}`} onClick={() => onEdit(child.id)}>
          <span className="drive-subcomponent-copy">
            <strong>{child.name}</strong>
            {configured && <small className="drive-subcomponent-status" style={{ color: details.color }}>{child.life} % · {details.label}</small>}
            <small className={`drive-subcomponent-action ${configured ? '' : 'is-complete'}`}>{action}</small>
          </span>
          {configured && <span className="drive-subcomponent-dates"><small>Dernier préventif · {dateLabel(child.last)}</small><small>Prochain préventif · {dateLabel(child.next)}</small></span>}
          {configured && child.note && <span className="drive-subcomponent-note">{child.note}</span>}
          <Wrench className="drive-subcomponent-icon" size={17} aria-hidden="true"/>
        </button>
        {renderChildren(child.id)}
      </li>
    })}</ul>
  }

  return <section className="drive-subcomponents" aria-labelledby="conveyor-drive-components-title">
    <h3 id="conveyor-drive-components-title" className="section-kicker">COMPOSANTS INDIVIDUELS</h3>
    {renderChildren('drive')}
  </section>
}

export default function Conveyor({ componentCode: selected, onSelectComponent, onBack, onEdit, onMove, equipment }) {
  const { can } = useAuth()
  const canRead = can('equipment')
  const canWrite = can('equipment', 'write')
  const [parts, setParts] = useState(readParts)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [editingCode, setEditingCode] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const part = parts.find(p => p.id === selected) ?? (Object.hasOwn(subcomponentNames, selected) ? {
    id: selected, parentCode: 'drive', name: subcomponentNames[selected], life: null, last: '', next: '', note: '',
  } : null)
  const detailOpen = Boolean(part)
  const editing = editingCode === selected
  function choose(id) {
    if (saving) return
    onSelectComponent(id)
    setEditingCode(null)
    setMessage('')
  }
  useEffect(() => {
    if (!canRead) return
    let active = true
    async function loadEquipment() {
      setLoading(true)
      setLoadError('')
      try {
        let equipment
        try {
          equipment = await equipmentApi('/' + equipmentCode)
        } catch (error) {
          if (error.status !== 404 || !canWrite) throw error
          const legacy = readParts()
          try {
            equipment = await equipmentApi('', 'POST', {
              code: equipmentCode,
              name: 'Tapis 1SB105',
              components: legacy.map((component, sort_order) => ({
                code: component.id,
                name: component.name,
                life: component.life,
                last: component.last || null,
                next: component.next || null,
                note: component.note || '',
                sort_order,
              })),
            })
          } catch (createError) {
            if (createError.status !== 409) throw createError
            equipment = await equipmentApi('/' + equipmentCode)
          }
        }
        if (active) {
          const loaded = fromEquipment(equipment)
          setParts(loaded)
          saveLegacyCache(loaded)
        }
      } catch (error) {
        if (active) {
          setParts(readParts())
          setLoadError(error.message + ' Les données locales sont affichées.')
        }
      } finally { if (active) setLoading(false) }
    }
    loadEquipment()
    return () => { active = false }
  }, [canRead, canWrite])
  const overdue = p => p.next && p.next < new Date().toLocaleDateString('sv-SE')
  async function save(event) {
    event.preventDefault()
    if (!canWrite || saving || !part) return
    const form = new FormData(event.currentTarget)
    const code = part.id
    const isSubcomponent = Boolean(part.parentCode)
    const fields = {
      name: isSubcomponent ? String(form.get('name')).trim() : part.name,
      parent_code: part.parentCode ?? null,
      life: Number(form.get('life')),
      last: form.get('last') || null,
      next: form.get('next') || null,
      note: String(form.get('note') || '').trim(),
      sort_order: part.sortOrder ?? (isSubcomponent ? (code === 'motor' ? 0 : 1) : initialParts.findIndex(item => item.id === code)),
    }
    setSaving(true)
    setMessage('')
    try {
      const equipment = await equipmentApi('/' + equipmentCode + '/components/' + encodeURIComponent(code), 'PUT', fields)
      const updated = fromEquipment(equipment)
      setParts(updated)
      saveLegacyCache(updated)
      setMessage('Fiche enregistrée dans la base des équipements.')
      setEditingCode(null)
    } catch (error) {
      setMessage('Enregistrement impossible : ' + error.message)
    } finally { setSaving(false) }
  }
  const maintenanceRecords = parts.filter(component => !component.parentCode).map(component => ({ ...component, code: component.id }))
  const editChild = code => { if (canWrite) { onSelectComponent(code); setEditingCode(code); setMessage('') } }
  const equipmentName = equipment?.name ?? 'Tapis 1SB105'
  return <div className="page page-frame conveyor-page">
    <header className="equipment-detail-heading">
      <RouteBreadcrumb labels={{ equipmentCode: equipmentName, componentCode: part?.name ?? (loading ? 'Chargement…' : 'Composant introuvable') }}/>
      <div className="hero-copy"><h1>{equipmentName}</h1></div>
    </header>
    {loadError && <p className="equipment-data-notice" role="status">{loadError}</p>}
    <section className="conveyor-stage" aria-label="Vue en perspective du convoyeur">
      <ConveyorSketch parts={parts} selectedCode={part?.parentCode ?? selected} onSelect={choose} detailOpen={detailOpen} disabled={saving}/>
    </section>
    <aside id="conveyor-detail" className="conveyor-detail" aria-labelledby="conveyor-equipment-title">
      <EquipmentSheetHeader code={equipmentCode} name={equipmentName} zone={equipment?.zone} titleId="conveyor-equipment-title"
        onBack={onBack} onEdit={canWrite ? onEdit : undefined} onMove={canWrite ? onMove : undefined}
        saving={saving} actionsDisabled={saving || loading || !!loadError}/>
      {detailOpen && part ? <section className="equipment-selected-component" aria-labelledby="component-title">
      <div className="section-heading"><span className="section-kicker">FICHE COMPOSANT</span><button type="button" className="icon-button" aria-label="Fermer la fiche" disabled={saving} onClick={() => choose(null)}><X size={20}/></button></div>
      <h2 id="component-title">{part.name}</h2>
      {editing && canWrite ? <form key={part.id} onSubmit={save} className="conveyor-form">{part.parentCode && <label>Nom du sous-composant<input className="form-control" name="name" maxLength="150" required defaultValue={part.name}/></label>}<label>Niveau de vie estimé (%)<input className="form-control" name="life" type="number" min="0" max="100" step="0.01" required defaultValue={part.life ?? ''}/></label><label>Dernier préventif<input className="form-control" name="last" type="date" defaultValue={part.last}/></label><label>Prochain préventif<input className="form-control" name="next" type="date" defaultValue={part.next}/></label><label>Observations<textarea className="form-control" name="note" rows="3" defaultValue={part.note}/></label><button type="submit" className="primary-cta" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button><button type="button" className="text-button" disabled={saving} onClick={() => setEditingCode(null)}>Annuler</button></form> : <>
        <div className="shift-now"><strong>{part.life === null ? '—' : `${part.life} %`}</strong><span style={{ color: status(part.life).color }}>{status(part.life).label} · Niveau de vie estimé</span><div className="progress"><i style={{ width: `${part.life ?? 0}%`, background: status(part.life).color }}/></div></div>
        <dl><dt>Dernier préventif</dt><dd>{dateLabel(part.last)}</dd><dt>Prochain préventif</dt><dd>{dateLabel(part.next)}{overdue(part) && ' · En retard'}</dd></dl>
        <p>{part.note || 'Aucune observation.'}</p>
        {canWrite ? <button className="primary-cta" disabled={saving} onClick={() => setEditingCode(selected)}>Mettre à jour la fiche<Wrench size={16}/></button> : <p className="equipment-form-help">Lecture seule</p>}
        {part.id === 'drive' && <DriveComponents parts={parts} canWrite={canWrite} saving={saving} onEdit={editChild}/>}
      </>}
      <p role="status">{message}</p>
      </section> : <EquipmentComponentList records={maintenanceRecords} canWrite={canWrite} onSelect={choose}/>}
    </aside>
    <footer className="conveyor-footer"><span className="shift-label">CROQUIS TECHNIQUE · TAPIS 1SB105</span><span>{loading ? 'Chargement des fiches…' : loadError ? 'Fiches locales · Base équipements indisponible' : 'Fiches équipements · Base PostgreSQL'}</span></footer>
  </div>
}
