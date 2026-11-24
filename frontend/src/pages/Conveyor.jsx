import { useEffect, useState } from 'react'
import { Wrench, X } from 'lucide-react'
import ConveyorSketch from '../components/ConveyorSketch'
import EquipmentActions from '../components/EquipmentActions'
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

export default function Conveyor({ onBack, onEdit, onMove, equipment }) {
  const { can } = useAuth()
  const canRead = can('equipment')
  const canWrite = can('equipment', 'write')
  const [parts, setParts] = useState(readParts)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState('belt')
  const [editing, setEditing] = useState(false)
  const [editingComponent, setEditingComponent] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const part = parts.find(p => p.id === selected)
  const [detailOpen, setDetailOpen] = useState(false)
  const choose = id => { setSelected(id); setEditing(false); setEditingComponent(null); setMessage(''); setDetailOpen(true) }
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
    if (!canWrite || saving) return
    const form = new FormData(event.currentTarget)
    const code = editingComponent ?? selected
    const current = parts.find(component => component.id === code)
    const isSubcomponent = Boolean(editingComponent)
    const fields = {
      name: isSubcomponent ? String(form.get('name')).trim() : current.name,
      parent_code: current ? (current.parentCode ?? null) : (isSubcomponent ? 'drive' : null),
      life: Number(form.get('life')),
      last: form.get('last') || null,
      next: form.get('next') || null,
      note: String(form.get('note') || '').trim(),
      sort_order: current?.sortOrder ?? (isSubcomponent ? (code === 'motor' ? 0 : 1) : initialParts.findIndex(item => item.id === code)),
    }
    setSaving(true)
    setMessage('')
    try {
      const equipment = await equipmentApi('/' + equipmentCode + '/components/' + encodeURIComponent(code), 'PUT', fields)
      const updated = fromEquipment(equipment)
      setParts(updated)
      saveLegacyCache(updated)
      setMessage('Fiche enregistrée dans la base des équipements.')
      setEditing(false)
      setEditingComponent(null)
    } catch (error) {
      setMessage('Enregistrement impossible : ' + error.message)
    } finally { setSaving(false) }
  }
  const driveChildren = parts.filter(component => component.parentCode === 'drive')
  const editorPart = parts.find(component => component.id === (editingComponent ?? selected)) ?? (editingComponent ? { id: editingComponent, name: subcomponentNames[editingComponent], life: null, last: '', next: '', note: '' } : part)
  const editChild = code => { if (canWrite) { setEditingComponent(code); setEditing(true); setMessage('') } }
  return <div className="page page-frame conveyor-page">
    <header className="conveyor-heading">
      <div className="eyebrow">{onBack ? <><button type="button" onClick={onBack}>ÉQUIPEMENTS</button><span>/ 1SB105</span></> : <span>ÉQUIPEMENTS / 1SB105</span>}</div>
      <div className="hero-copy"><h1>{equipment?.name ?? 'Tapis 1SB105'}</h1></div>
    </header>
    {loadError && <p className="equipment-data-notice" role="status">{loadError}</p>}
    <section className="conveyor-stage" aria-label="Vue en perspective du convoyeur">
      <ConveyorSketch parts={parts} selectedCode={selected} onSelect={choose} detailOpen={detailOpen}/>
    </section>
    <aside id="conveyor-detail" className="conveyor-detail" aria-labelledby="component-title">
      {detailOpen ? <>
      <div className="section-heading"><span className="section-kicker">FICHE COMPOSANT / 1SB105</span><button className="icon-button" aria-label="Fermer la fiche" onClick={() => { setDetailOpen(false); setEditing(false); setEditingComponent(null); setMessage('') }}><X size={20}/></button></div>
      <h2 id="component-title">{editing && canWrite ? editorPart.name : part.name}</h2>
      {editing && canWrite ? <form key={editorPart.id} onSubmit={save} className="conveyor-form">{editingComponent && <label>Nom du sous-composant<input className="form-control" name="name" maxLength="150" required defaultValue={editorPart.name}/></label>}<label>Niveau de vie estimé (%)<input className="form-control" name="life" type="number" min="0" max="100" step="0.01" required defaultValue={editorPart.life ?? ''}/></label><label>Dernier préventif<input className="form-control" name="last" type="date" defaultValue={editorPart.last}/></label><label>Prochain préventif<input className="form-control" name="next" type="date" defaultValue={editorPart.next}/></label><label>Observations<textarea className="form-control" name="note" rows="3" defaultValue={editorPart.note}/></label><button type="submit" className="primary-cta" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button><button type="button" className="text-button" disabled={saving} onClick={() => { setEditing(false); setEditingComponent(null) }}>Annuler</button></form> : <>
        <div className="shift-now"><strong>{part.life === null ? '—' : `${part.life} %`}</strong><span style={{ color: status(part.life).color }}>{status(part.life).label} · Niveau de vie estimé</span><div className="progress"><i style={{ width: `${part.life ?? 0}%`, background: status(part.life).color }}/></div></div>
        <dl><dt>Dernier préventif</dt><dd>{dateLabel(part.last)}</dd><dt>Prochain préventif</dt><dd>{dateLabel(part.next)}{overdue(part) && ' · En retard'}</dd></dl>
        <p>{part.note || 'Aucune observation.'}</p>
        {canWrite ? <button className="primary-cta" disabled={saving} onClick={() => { if (canWrite) { setEditingComponent(null); setEditing(true) } }}>Mettre à jour la fiche<Wrench size={16}/></button> : <p className="equipment-form-help">Lecture seule</p>}
        {part.id === 'drive' && <section className="drive-subcomponents" aria-label="Sous-composants du motoréducteur">
          <span className="section-kicker">COMPOSANTS INDIVIDUELS</span><h3>Moteur et réducteur</h3>
          {['motor', 'reducer'].map(code => {
            const child = driveChildren.find(component => component.id === code)
            const configured = child?.life !== null && child?.life !== undefined
            const details = configured ? status(child.life) : null
            const childName = child?.name ?? subcomponentNames[code]
            return <button type="button" className="drive-subcomponent" key={code} disabled={saving || !canWrite} aria-label={`${childName}, ${!canWrite ? 'lecture seule' : configured ? 'modifier la fiche' : 'compléter la fiche'}`} onClick={() => editChild(code)}>
              <span className="drive-subcomponent-copy"><strong>{childName}</strong>{configured && <small className="drive-subcomponent-status" style={{ color: details.color }}>{child.life} % · {details.label}</small>}<small className={`drive-subcomponent-action ${configured ? '' : 'is-complete'}`}>{!canWrite ? 'Lecture seule' : configured ? 'Modifier la fiche' : 'Compléter la fiche'}</small></span>
              {configured && <span className="drive-subcomponent-dates"><small>Dernier préventif · {dateLabel(child.last)}</small><small>Prochain préventif · {dateLabel(child.next)}</small></span>}
              {configured && child.note && <span className="drive-subcomponent-note">{child.note}</span>}
              <Wrench className="drive-subcomponent-icon" size={17} aria-hidden="true"/>
            </button>
          })}
        </section>}
      </>}
      <p role="status">{message}</p>
      </> : <div className="conveyor-detail-empty"><span className="section-kicker">FICHE COMPOSANT / 1SB105</span><h2 id="component-title">Votre équipement, en détail</h2><p>Sélectionnez un point sur le convoyeur pour consulter son niveau de vie, ses observations et ses maintenances préventives.</p><Wrench size={28} strokeWidth={1}/></div>}
      <EquipmentActions onEdit={canWrite ? onEdit : undefined} onMove={canWrite ? onMove : undefined} disabled={!canWrite || saving || loading || !!loadError}/>
    </aside>
    <footer className="conveyor-footer"><span className="shift-label">CROQUIS TECHNIQUE · TAPIS 1SB105</span><span>{loading ? 'Chargement des fiches…' : loadError ? 'Fiches locales · Base équipements indisponible' : 'Fiches équipements · Base PostgreSQL'}</span></footer>
  </div>
}
