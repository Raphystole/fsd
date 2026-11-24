import { useEffect, useId, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, GitBranch, LayoutGrid, Map, MapPin, Plus, Search, Wrench, X } from 'lucide-react'
import Conveyor from './Conveyor'
import Fusion from './Fusion'
import EquipmentTree from './EquipmentTree'
import EquipmentIllustration, { EquipmentPlanSymbol } from '../components/EquipmentIllustration'
import EquipmentActions from '../components/EquipmentActions'
import EquipmentDialog from '../components/EquipmentDialog'
import { useAuth } from '../auth/AuthContext'
import { catalogApi, equipmentDescription, equipmentKinds, fusionComponents, initialCatalog, kindLabel, withConveyor } from '../data/equipmentCatalog'
import './Equipments.css'

const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR') : 'Non renseigné'
const lifeStatus = value => Number(value) <= 30 ? { label: 'À traiter', color: '#c44638' } : Number(value) <= 60 ? { label: 'À surveiller', color: '#ab6b0a' } : { label: 'Bon état', color: '#208062' }
const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')

function FactoryPlan({ items, selected, positioning, onSelect, onPlace }) {
  const patternId = useId()
  function place(event) {
    if (!positioning) return
    const svg = event.currentTarget
    const matrix = svg.getScreenCTM()
    if (!matrix) return
    const point = svg.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const coordinates = point.matrixTransform(matrix.inverse())
    onPlace(Math.max(0, Math.min(100, Math.round(coordinates.x / 10))), Math.max(0, Math.min(100, Math.round(coordinates.y / 10))))
  }
  return <div className={`equipment-plan ${positioning ? 'is-positioning' : ''}`}>
    <div className="equipment-plan-caption"><span>FONDERIES DE SAINT-DIZIER</span><span>PLAN SCHÉMATIQUE · VUE DE DESSUS</span></div>
    <svg viewBox="0 0 1000 1000" aria-label="Plan de l’usine et emplacement des équipements" onClick={place}>
      <defs><pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#cbd0c9"/></pattern></defs>
      <rect width="1000" height="1000" fill={`url(#${patternId})`}/>
      <path className="factory-footprint" d="M230 50H880V950H40V710H230Z"/>
      <g className="factory-rooms">
        <path d="M665 80H850V490H665Z" fill="#e5e7e0"/>
        <path d="M665 520H850V710H665Z" fill="#e9e9e2"/>
        <path d="M460 750H640V920H460Z" fill="#eef0e9"/>
        <path d="M665 750H850V920H665Z" fill="#e9e9e2"/>
        <path d="M270 330H625V570H270Z" fill="#e8ece5"/>
        <path d="M260 80H410V290H260Z" fill="#edf0e9"/>
        <path d="M435 80H640V335H435Z" fill="#edf0e9"/>
        <path d="M640 50V950M230 710H880" fill="none" stroke="#d0d5cc" strokeWidth="2"/>
        <path d="M292 238V620" stroke="#c4d2c7" strokeWidth="12" fill="none"/>
      </g>
      <g className="factory-zone-labels">
        <text x="335" y="105">MOULAGE</text><text x="540" y="105">FUSION</text>
        <text x="445" y="365">SABLERIE</text><text x="755" y="265">COUR</text>
        <text x="755" y="610">STOCKAGE</text><text x="755" y="631">PIÈCES</text>
        <text x="550" y="870">ATELIER</text><text x="550" y="891">MAINTENANCE</text>
        <text x="755" y="850">MAGASIN</text><text x="755" y="871">MAINTENANCE</text>
        <text x="180" y="930">GRENAILLAGE</text>
      </g>
      {items.filter(item => item.plan_x !== null && item.plan_y !== null).map(item => <g
        key={item.code} className={`factory-machine ${selected === item.code ? 'is-selected' : ''}`}
        transform={`translate(${Number(item.plan_x) * 10} ${Number(item.plan_y) * 10})`}
        role="button" tabIndex={positioning ? -1 : 0} aria-label={`${item.name}, ${item.zone || 'emplacement sur le plan'}`} aria-pressed={selected === item.code}
        onClick={event => { if (!positioning) { event.stopPropagation(); onSelect(item.code) } }}
        onKeyDown={event => { if (!positioning && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onSelect(item.code) } }}>
        <rect className="factory-machine-hit" x="-62" y="-37" width="124" height="110" rx="6"/>
        <g transform={item.kind === 'conveyor' ? 'rotate(90)' : undefined}><EquipmentPlanSymbol kind={item.kind}/></g>
        <rect className="factory-machine-label" x="-68" y="40" width="136" height="31" rx="3"/>
        <text x="0" y="60">{item.code === 'KUTTNER' ? 'Décocheuse' : item.name.length > 18 ? item.name.slice(0, 17) + '…' : item.name}</text>
      </g>)}
    </svg>
    <div className="equipment-plan-legend"><span><i/>Équipement</span><span><i/>Zone de l’usine</span><span>Cliquer sur une machine pour ouvrir sa fiche</span></div>
  </div>
}

function EquipmentEditor({ item, saving, onSave, onClose }) {
  return <section className="equipment-editor" aria-labelledby="equipment-editor-title">
    <div className="equipment-panel-heading"><div><span className="section-kicker">PARC ÉQUIPEMENTS</span><h2 id="equipment-editor-title">{item ? 'Modifier l’équipement' : 'Nouvel équipement'}</h2></div><button className="icon-button" disabled={saving} onClick={onClose} aria-label="Fermer le formulaire"><X size={18}/></button></div>
    <form key={item?.code ?? 'create'} onSubmit={onSave}><fieldset disabled={saving}>
      <label>Nom de l’équipement<input className="form-control" name="name" maxLength="150" required defaultValue={item?.name} autoFocus/></label>
      <label>Repère / code<input className="form-control" name="code" maxLength="50" required defaultValue={item?.code} readOnly={!!item} placeholder="Ex. 1SB106"/></label>
      <label>Type<select className="form-control" name="kind" defaultValue={item?.kind ?? 'other'}>{equipmentKinds.map(kind => <option value={kind.value} key={kind.value}>{kind.label}</option>)}</select></label>
      <label>Zone / atelier<input className="form-control" name="zone" maxLength="150" defaultValue={item?.zone} placeholder="Ex. Sablerie"/></label>
      <p className="equipment-form-help">L’emplacement peut être choisi directement sur le plan après l’enregistrement.</p>
      <button className="primary-cta" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}<Check size={16}/></button>
      <button className="text-button" type="button" onClick={onClose}>Annuler</button>
    </fieldset></form>
  </section>
}

function MachineDetail({ equipment, onBack, onChange, onEdit, onMove }) {
  const { can } = useAuth()
  const canWrite = can('equipment', 'write')
  const [componentCode, setComponentCode] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const definitions = equipment.kind === 'fusion' ? fusionComponents : [{ code: 'main', name: 'Ensemble de la machine' }]
  const definition = definitions.find(item => item.code === componentCode)
  const component = equipment.components?.find(item => item.code === componentCode)
  async function save(event) {
    event.preventDefault()
    if (!canWrite || saving) return
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setSaving(true); setError(''); setMessage('')
    try {
      const updated = await catalogApi(`/${encodeURIComponent(equipment.code)}/components/${componentCode}`, 'PUT', {
        name: definition.name, life: form.life === '' ? null : Number(form.life),
        last: form.last || null, next: form.next || null, note: form.note,
        sort_order: definitions.findIndex(item => item.code === componentCode),
      })
      onChange(updated); setComponentCode(null); setMessage('Fiche enregistrée.')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  return <div className="page page-frame equipment-machine-page">
    <header className="equipment-machine-heading"><div className="eyebrow"><button onClick={onBack}>ÉQUIPEMENTS</button><span>/ {equipment.name.toLocaleUpperCase('fr')}</span></div><div className="hero-copy"><h1>{equipment.name}</h1></div></header>
    <section className="equipment-machine-stage" aria-label={`Dessin de ${equipment.name}`}><EquipmentIllustration kind={equipment.kind} detailed/></section>
    <aside className="equipment-machine-panel">
      <div className="equipment-panel-heading"><span className="section-kicker">FICHE ÉQUIPEMENT / {equipment.code}</span><button className="icon-button" onClick={onBack} aria-label="Retour aux équipements"><X size={18}/></button></div>
      {definition ? <>
        <h2>{definition.name}</h2>
        {!canWrite && <p className="equipment-form-help">Lecture seule</p>}
        <form className="equipment-component-form" key={componentCode} onSubmit={save}><fieldset disabled={saving || !canWrite}>
          <label>Niveau de vie estimé (%)<input className="form-control" name="life" type="number" min="0" max="100" step="0.01" defaultValue={component?.life ?? ''}/></label>
          <label>Dernier préventif<input className="form-control" name="last" type="date" defaultValue={component?.last ?? ''}/></label>
          <label>Prochain préventif<input className="form-control" name="next" type="date" defaultValue={component?.next ?? ''}/></label>
          <label>Observations<textarea className="form-control" name="note" maxLength="2000" rows="3" defaultValue={component?.note ?? ''}/></label>
          {canWrite && <button className="primary-cta" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}<Check size={16}/></button>}
        </fieldset><button type="button" className="text-button" onClick={() => { setComponentCode(null); setError('') }}>{canWrite ? 'Annuler' : 'Retour à la fiche'}</button></form>
      </> : <>
        <h2>{equipment.name}</h2><p>{equipmentDescription(equipment)}</p>
        <dl className="equipment-metadata"><div><dt>Repère</dt><dd>{equipment.code}</dd></div><div><dt>Zone</dt><dd>{equipment.zone || 'Non renseignée'}</dd></div></dl>
        <section className="equipment-components"><span className="section-kicker">SUIVI DE MAINTENANCE</span><h3>{equipment.kind === 'fusion' ? 'Fours, aspirations et basculement' : 'Fiche de maintenance'}</h3>
          {definitions.map(item => {
            const record = equipment.components?.find(child => child.code === item.code)
            const configured = record?.life !== null && record?.life !== undefined
            const status = configured ? lifeStatus(record.life) : null
            return <button className="equipment-component-button" key={item.code} onClick={() => { setComponentCode(item.code); setError(''); setMessage('') }}>
              <span><strong>{item.name}</strong>{configured && <small style={{ color: status.color }}>{Number(record.life)} % · {status.label}</small>}{record && <small>Préventif · {dateLabel(record.next)}</small>}<small>{!canWrite ? 'Consulter la fiche' : record ? 'Modifier la fiche' : 'Compléter la fiche'}</small></span><Wrench size={17}/>
            </button>
          })}
        </section>
      </>}
      {error && <p className="equipment-error" role="alert">{error}</p>}<p className="equipment-message" role="status">{message}</p>
      <EquipmentActions onEdit={canWrite ? onEdit : undefined} onMove={canWrite ? onMove : undefined} disabled={!canWrite || saving}/>
    </aside>
    <footer className="equipment-machine-footer"><button className="text-button" onClick={onBack}><ArrowLeft size={15}/>Retour au parc</button><span>{equipment.kind === 'fusion' ? '2 FOURS À INDUCTION · ASPIRATIONS · BASCULEMENT' : kindLabel(equipment.kind).toLocaleUpperCase('fr')}</span></footer>
  </div>
}

export default function Equipments() {
  const { can } = useAuth()
  const canRead = can('equipment')
  const canWrite = can('equipment', 'write')
  const [items, setItems] = useState([])
  const [view, setView] = useState('grid')
  const [search, setSearch] = useState('')
  const [openedCode, setOpenedCode] = useState(null)
  const [editor, setEditor] = useState(null)
  const [positioning, setPositioning] = useState(null)
  const [loading, setLoading] = useState(true)
  const [apiReady, setApiReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  async function load() {
    if (!canRead) return
    setLoading(true); setError('')
    try { setItems(withConveyor(await (canWrite ? catalogApi('/catalog/initialize', 'POST') : catalogApi()))); setApiReady(true) }
    catch (err) {
      setApiReady(false)
      setError(err.message + ' Le plan et le catalogue indicatif restent consultables.')
      setItems(current => current.length ? current : initialCatalog.map(item => ({ ...item, pending: true, components: [] })))
    } finally { setLoading(false) }
  }
  useEffect(() => {
    if (!canRead) return
    let active = true
    const request = canWrite ? catalogApi('/catalog/initialize', 'POST') : catalogApi()
    request
      .then(catalog => { if (active) { setItems(withConveyor(catalog)); setApiReady(true) } })
      .catch(err => {
        if (!active) return
        setError(err.message + ' Le plan et le catalogue indicatif restent consultables.')
        setItems(initialCatalog.map(item => ({ ...item, pending: true, components: [] })))
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [canRead, canWrite])
  const opened = items.find(item => item.code === openedCode)
  const visible = items.filter(item => normalize(`${item.name} ${item.code} ${item.zone} ${kindLabel(item.kind)}`).includes(normalize(search)))
  const unplaced = visible.filter(item => item.plan_x === null || item.plan_y === null)
  function updateEquipment(updated) { setItems(current => current.map(item => item.code === updated.code ? updated : item)) }
  function openSheet(code) { setOpenedCode(code); setEditor(null); setPositioning(null); setMessage(''); window.scrollTo(0, 0) }
  function back() { setOpenedCode(null); setEditor(null); setMessage(''); load() }
  function openEditor(item) { if (canWrite) { setEditor({ item }); setError(''); setMessage('') } }
  function closeEditor() { if (!saving) { setEditor(null); setError('') } }
  function closePositioning() { if (!saving) { setPositioning(null); setError('') } }
  async function saveEquipment(event) {
    event.preventDefault()
    if (!canWrite || saving || !editor) return
    const form = Object.fromEntries(new FormData(event.currentTarget))
    const item = editor.item
    setSaving(true); setError('')
    try {
      const saved = await catalogApi(item ? `/${encodeURIComponent(item.code)}` : '', item ? 'PUT' : 'POST', {
        ...form, plan_x: item?.plan_x ?? null, plan_y: item?.plan_y ?? null,
      })
      setItems(current => item ? current.map(record => record.code === saved.code ? saved : record) : [...current, saved])
      setOpenedCode(saved.code); setEditor(null); setMessage('Équipement enregistré.')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  async function place(x, y) {
    if (!canWrite || !positioning || saving) return
    setSaving(true); setError('')
    try {
      const saved = await catalogApi(`/${encodeURIComponent(positioning.code)}`, 'PUT', { name: positioning.name, kind: positioning.kind, zone: positioning.zone, plan_x: x, plan_y: y })
      updateEquipment(saved); setPositioning(null); setMessage('Emplacement enregistré sur le plan.')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const sheetActions = {
    onEdit: canWrite && apiReady ? () => openEditor(opened) : undefined,
    onMove: canWrite && apiReady ? () => { if (canWrite) { setPositioning(opened); setError(''); setMessage('') } } : undefined,
  }
  let content
  if (opened?.code === '1SB105') content = <Conveyor equipment={opened} onBack={back} {...sheetActions}/>
  else if (opened?.kind === 'fusion') content = <Fusion key={opened.code} equipment={opened} onBack={back} onChange={updateEquipment} {...sheetActions}/>
  else if (opened) content = <MachineDetail key={opened.code} equipment={opened} onBack={back} onChange={updateEquipment} {...sheetActions}/>
  else content = <div className="page page-frame equipment-catalog-page">
    <header className="equipment-catalog-heading"><div className="eyebrow"><span>ÉQUIPEMENTS</span></div><div className="equipment-title-row"><div className="hero-copy"><h1>Équipements</h1></div><div className="equipment-view-switch" role="group" aria-label="Affichage des équipements"><button aria-pressed={view === 'plan'} onClick={() => setView('plan')}><Map size={15}/>Vue usine</button><button aria-pressed={view === 'grid'} onClick={() => { setView('grid'); setPositioning(null) }}><LayoutGrid size={15}/>Vue grille</button><button aria-pressed={view === 'tree'} onClick={() => { setView('tree'); setPositioning(null) }}><GitBranch size={15}/>Arborescence</button></div></div></header>
    <div className="equipment-catalog-toolbar"><span className="equipment-count">{loading ? 'Chargement…' : `${items.length} équipement${items.length === 1 ? '' : 's'}`}</span><label className="equipment-search"><Search size={16}/><input className="form-control" type="search" aria-label="Rechercher un équipement" placeholder="Machine, tapis, repère, atelier…" value={search} onChange={event => setSearch(event.target.value)}/></label>{canWrite && <button className="primary-cta equipment-add" disabled={loading || saving || !apiReady} onClick={() => openEditor(null)}><Plus size={16}/>Ajouter un équipement</button>}</div>
    {error && <div className="equipment-error equipment-catalog-notice" role="alert">{error}<button className="text-button" disabled={loading || saving} onClick={load}>Réessayer</button></div>}
    {message && <p className="equipment-message equipment-catalog-notice" role="status">{message}</p>}
    <div className="equipment-workspace"><div className="equipment-workspace-main">
      {loading && !items.length ? <div className="equipment-loading" role="status">Chargement du parc équipements…</div> : <>
        {view === 'tree' ? <EquipmentTree canEdit={canWrite && apiReady} onOpenEquipment={openSheet} search={search}/> : view === 'plan' ? <><FactoryPlan items={visible} selected={null} positioning={null} onSelect={openSheet}/>{unplaced.length > 0 && <section className="equipment-unplaced"><span className="section-kicker">À POSITIONNER SUR LE PLAN</span><div>{unplaced.map(item => <button className="outline-button" key={item.code} onClick={() => openSheet(item.code)}><MapPin size={15}/>{item.name}</button>)}</div></section>}</> : <div className="equipment-grid">{visible.map(item => <button className="equipment-card" key={item.code} onClick={() => openSheet(item.code)} aria-label={`Ouvrir la fiche de ${item.name}`}>
          <span className="equipment-card-code">{item.code}<ArrowUpRight size={16}/></span><EquipmentIllustration kind={item.kind} equipmentCode={item.code}/><span className="equipment-card-name">{item.name}</span><span className="equipment-card-zone">{item.zone || kindLabel(item.kind)}</span>{item.kind === 'fusion' && <span className="equipment-card-note">2 fours à induction · basculement hydraulique</span>}
        </button>)}</div>}
        {view !== 'tree' && !visible.length && <p className="equipment-no-results">Aucun équipement ne correspond à votre recherche.</p>}
      </>}
    </div></div>
  </div>
  return <>{content}
    {canWrite && editor && <EquipmentDialog labelledBy="equipment-editor-title" disabled={saving} onClose={closeEditor}>
      <EquipmentEditor item={editor.item} saving={saving} onSave={saveEquipment} onClose={closeEditor}/>
      {error && <p className="equipment-error" role="alert">{error}</p>}
    </EquipmentDialog>}
    {canWrite && positioning && <EquipmentDialog labelledBy="equipment-position-title" disabled={saving} onClose={closePositioning} position>
      <div className="equipment-panel-heading"><div><span className="section-kicker">EMPLACEMENT DE L’ÉQUIPEMENT</span><h2 id="equipment-position-title">{positioning.name}</h2></div><button type="button" className="icon-button" disabled={saving} aria-label="Fermer le plan" onClick={closePositioning}><X size={18}/></button></div>
      <p className="equipment-form-help">{saving ? 'Enregistrement de l’emplacement…' : 'Cliquez sur le plan pour choisir le nouvel emplacement.'}</p>
      <FactoryPlan items={items} selected={positioning.code} positioning={positioning} onPlace={place}/>
      {error && <p className="equipment-error" role="alert">{error}</p>}
    </EquipmentDialog>}
  </>
}
