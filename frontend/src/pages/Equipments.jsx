import { useEffect, useId, useState } from 'react'
import { Link, useLocation, useMatches, useNavigate, useSearchParams } from 'react-router'
import RouteBreadcrumb from '../components/RouteBreadcrumb'
import { equipmentPath, pagePath, useRouteParams } from '../data/navigation'
import { ArrowLeft, ArrowUpRight, Check, GitBranch, LayoutGrid, Map, MapPin, Plus, Search, X } from 'lucide-react'
import Conveyor from './Conveyor'
import Fusion from './Fusion'
import EquipmentTree from './EquipmentTree'
import EquipmentIllustration, { EquipmentPlanSymbol } from '../components/EquipmentIllustration'
import { EquipmentComponentList, EquipmentSheetHeader } from '../components/EquipmentSheet'
import EquipmentDialog from '../components/EquipmentDialog'
import { useAuth } from '../auth/AuthContext'
import { bmdAspirationComponents, catalogApi, equipmentDescription, equipmentKinds, initialCatalog, kindLabel, sk60Components, withConveyor } from '../data/equipmentCatalog'
import './Equipments.css'

const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
const assemblyComponent = { code: 'main', name: 'Ensemble de la machine' }
const illustratedComponents = {
  sk60: [assemblyComponent, ...sk60Components],
  'aspiration-bmd': bmdAspirationComponents,
}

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

function MachineDetail({ equipment, componentCode, onSelectComponent, onBack, onChange, onEdit, onMove }) {
  const { can } = useAuth()
  const canWrite = can('equipment', 'write')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const isTourbillon = componentCode === 'tourbillon-1' || componentCode === 'tourbillon-2'
  const [sk60Interior, setSk60Interior] = useState(isTourbillon)
  const isSk60 = equipment.kind === 'sk60'
  const detailId = useId()
  const illustrated = Object.hasOwn(illustratedComponents, equipment.kind)
  const definitions = illustrated ? illustratedComponents[equipment.kind] : [assemblyComponent]
  const component = equipment.components?.find(item => item.code === componentCode)
  const definition = definitions.find(item => item.code === componentCode) ?? component
  function selectComponent(code) {
    if (saving) return
    onSelectComponent(code)
    setError('')
    setMessage('')
    if (isSk60 && (code === 'tourbillon-1' || code === 'tourbillon-2')) setSk60Interior(true)
  }
  async function save(event) {
    event.preventDefault()
    if (!canWrite || saving || !definition) return
    const form = Object.fromEntries(new FormData(event.currentTarget))
    setSaving(true); setError(''); setMessage('')
    try {
      const updated = await catalogApi(`/${encodeURIComponent(equipment.code)}/components/${encodeURIComponent(componentCode)}`, 'PUT', {
        name: definition.name, life: form.life === '' ? null : Number(form.life),
        last: form.last || null, next: form.next || null, note: form.note,
        sort_order: component?.sort_order ?? definitions.findIndex(item => item.code === componentCode),
      })
      onChange(updated); onSelectComponent(null); setMessage('Fiche enregistrée.')
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  return <div className="page page-frame equipment-machine-page">
    <header className="equipment-detail-heading"><RouteBreadcrumb labels={{ equipmentCode: equipment.name, componentCode: definition?.name ?? 'Composant introuvable' }}/><div className="hero-copy"><h1>{equipment.name}</h1></div></header>
    <section className={`equipment-machine-stage${isSk60 ? ' equipment-sk60-stage' : ''}`} aria-label={`Dessin de ${equipment.name}`}>
      {isSk60 && (
        <button type="button" className="outline-button equipment-sk60-toggle" aria-pressed={sk60Interior}
          onClick={() => setSk60Interior(interior => !interior)}>Vue en coupe</button>
      )}
      <EquipmentIllustration kind={equipment.kind} detailed {...(illustrated ? {
        ...(isSk60 ? { interior: sk60Interior } : {}),
        components: equipment.components,
        selectedCode: componentCode,
        onSelect: selectComponent,
        detailId,
        disabled: saving,
      } : {})}/>
    </section>
    <aside className="equipment-machine-panel" id={detailId} aria-labelledby={`${detailId}-title`}>
      <EquipmentSheetHeader code={equipment.code} name={equipment.name} zone={equipmentDescription(equipment)} titleId={`${detailId}-title`}
        onBack={onBack} onEdit={canWrite ? onEdit : undefined} onMove={canWrite ? onMove : undefined} saving={saving}/>
      {definition ? <section className="equipment-selected-component" aria-labelledby={`${detailId}-component`}>
        <h2 id={`${detailId}-component`}>{definition.name}</h2>
        {!canWrite && <p className="equipment-form-help">Lecture seule</p>}
        <form className="equipment-component-form" key={componentCode} onSubmit={save}><fieldset disabled={saving || !canWrite}>
          <label>Niveau de vie estimé (%)<input className="form-control" name="life" type="number" min="0" max="100" step="0.01" defaultValue={component?.life ?? ''}/></label>
          <label>Dernier préventif<input className="form-control" name="last" type="date" defaultValue={component?.last ?? ''}/></label>
          <label>Prochain préventif<input className="form-control" name="next" type="date" defaultValue={component?.next ?? ''}/></label>
          <label>Observations<textarea className="form-control" name="note" maxLength="2000" rows="3" defaultValue={component?.note ?? ''}/></label>
          {canWrite && <button className="primary-cta" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}<Check size={16}/></button>}
        </fieldset><button type="button" className="text-button" disabled={saving} onClick={() => selectComponent(null)}>{canWrite ? 'Annuler' : 'Retour à la fiche'}</button></form>
      </section> : <EquipmentComponentList definitions={definitions} records={equipment.components} canWrite={canWrite} onSelect={selectComponent}/>}
      {error && <p className="equipment-error" role="alert">{error}</p>}<p className="equipment-message" role="status">{message}</p>
    </aside>
    <footer className="equipment-machine-footer"><button className="text-button" onClick={onBack}><ArrowLeft size={15}/>Retour au parc</button><span>{equipment.kind === 'fusion' ? '2 FOURS À INDUCTION · ASPIRATIONS · BASCULEMENT' : kindLabel(equipment.kind).toLocaleUpperCase('fr')}</span></footer>
  </div>
}

export default function Equipments() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const matches = useMatches()
  const { equipmentCode: openedCode, componentCode, treeEquipment, treeComponent } = useRouteParams()
  const [query, setQuery] = useSearchParams()
  const isTree = matches.some(match => match.handle?.view === 'tree')
  const view = isTree ? 'tree' : query.get('vue') === 'plan' ? 'plan' : 'grid'
  const search = query.get('q') ?? ''
  const canRead = can('equipment')
  const canWrite = can('equipment', 'write')
  const [items, setItems] = useState([])
  const [treeLabels, setTreeLabels] = useState({})
  const [editorState, setEditor] = useState(null)
  const [positioningState, setPositioning] = useState(null)
  const editor = editorState?.pathname === location.pathname ? editorState : null
  const positioning = positioningState?.pathname === location.pathname ? positioningState.item : null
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
  useEffect(() => {
    if (openedCode) window.scrollTo(0, 0)
  }, [openedCode])
  const opened = items.find(item => item.code === openedCode)
  const visible = items.filter(item => normalize(`${item.name} ${item.code} ${item.zone} ${kindLabel(item.kind)}`).includes(normalize(search)))
  const unplaced = visible.filter(item => item.plan_x === null || item.plan_y === null)
  function updateEquipment(updated) { setItems(current => current.map(item => item.code === updated.code ? updated : item)) }
  function setView(nextView) {
    const next = new URLSearchParams(query)
    if (nextView === 'plan') next.set('vue', 'plan')
    else next.delete('vue')
    navigate({ pathname: nextView === 'tree' ? pagePath('equipment', 'arborescence') : pagePath('equipment'), search: next.toString() })
    setPositioning(null)
  }
  function setSearch(value) {
    const next = new URLSearchParams(query)
    if (value) next.set('q', value)
    else next.delete('q')
    setQuery(next, { replace: true })
  }
  function sheetLocation(code) { return { pathname: equipmentPath(code), search: location.search } }
  const sheetState = { fromTree: isTree }
  function openSheet(code) {
    navigate(sheetLocation(code), { state: sheetState })
    setEditor(null); setPositioning(null); setMessage('')
  }
  function selectComponent(code) {
    navigate({ pathname: equipmentPath(openedCode, code), search: location.search }, { state: location.state })
  }
  function back() {
    navigate({ pathname: location.state?.fromTree ? pagePath('equipment', 'arborescence') : pagePath('equipment'), search: location.search })
    setEditor(null); setMessage(''); load()
  }
  function openEditor(item) { if (canWrite) { setEditor({ item, pathname: location.pathname }); setError(''); setMessage('') } }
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
      if (openedCode !== saved.code) navigate(sheetLocation(saved.code), { state: sheetState })
      setEditor(null); setMessage('Équipement enregistré.')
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
    componentCode,
    onSelectComponent: selectComponent,
    onEdit: canWrite && apiReady ? () => openEditor(opened) : undefined,
    onMove: canWrite && apiReady ? () => { setPositioning({ item: opened, pathname: location.pathname }); setError(''); setMessage('') } : undefined,
  }
  let content
  if (opened?.code === '1SB105') content = <Conveyor equipment={opened} onBack={back} {...sheetActions}/>
  else if (opened?.kind === 'fusion') content = <Fusion key={opened.code} equipment={opened} onBack={back} onChange={updateEquipment} {...sheetActions}/>
  else if (opened) content = <MachineDetail key={opened.code} equipment={opened} onBack={back} onChange={updateEquipment} {...sheetActions}/>
  else if (openedCode) content = <section className="page page-frame">
    <RouteBreadcrumb/>
    {loading ? <p role="status">Chargement de la fiche équipement…</p> : <>
      <h1>{error ? 'Fiche équipement indisponible' : 'Équipement introuvable'}</h1>
      {error && <p role="alert">{error}</p>}
      <button className="text-button" type="button" onClick={back}>Retour aux équipements</button>
    </>}
  </section>
  else content = <div className="page page-frame equipment-catalog-page">
    <header className="equipment-catalog-header">
      <div className="equipment-catalog-heading"><RouteBreadcrumb labels={treeLabels}/><div className="equipment-title-row"><div className="hero-copy"><h1>Équipements</h1></div><div className="equipment-view-switch" role="group" aria-label="Affichage des équipements"><button aria-pressed={view === 'plan'} onClick={() => setView('plan')}><Map size={15}/>Vue usine</button><button aria-pressed={view === 'grid'} onClick={() => setView('grid')}><LayoutGrid size={15}/>Vue grille</button><button aria-pressed={view === 'tree'} onClick={() => setView('tree')}><GitBranch size={15}/>Arborescence</button></div></div></div>
      <div className="equipment-catalog-toolbar"><span className="equipment-count">{loading ? 'Chargement…' : `${items.length} équipement${items.length === 1 ? '' : 's'}`}</span><label className="equipment-search"><Search size={16}/><input className="form-control" type="search" aria-label="Rechercher un équipement" placeholder="Machine, tapis, repère, atelier…" value={search} onChange={event => setSearch(event.target.value)}/></label>{canWrite && <button className="primary-cta equipment-add" disabled={loading || saving || !apiReady} onClick={() => openEditor(null)}><Plus size={16}/>Ajouter un équipement</button>}</div>
      {error && <div className="equipment-error equipment-catalog-notice" role="alert">{error}<button className="text-button" disabled={loading || saving} onClick={load}>Réessayer</button></div>}
      {message && <p className="equipment-message equipment-catalog-notice" role="status">{message}</p>}
    </header>
    <div key={view} className={`equipment-workspace${view === 'tree' ? ' equipment-workspace--tree' : ''}`}>
      {loading && !items.length ? <div className="equipment-loading" role="status">Chargement du parc équipements…</div> : <>
        {view === 'tree' ? <EquipmentTree canEdit={canWrite && apiReady} onOpenEquipment={openSheet} search={search}
          treeEquipment={treeEquipment} treeComponent={treeComponent} onLabelsChange={setTreeLabels}/>
          : view === 'plan' ? <><FactoryPlan items={visible} selected={null} positioning={null} onSelect={openSheet}/>{unplaced.length > 0 && <section className="equipment-unplaced"><span className="section-kicker">À POSITIONNER SUR LE PLAN</span><div>{unplaced.map(item => <button className="outline-button" key={item.code} onClick={() => openSheet(item.code)}><MapPin size={15}/>{item.name}</button>)}</div></section>}</> : <div className="equipment-grid">{visible.map(item => <Link className="equipment-card" key={item.code} to={sheetLocation(item.code)} state={sheetState} aria-label={`Ouvrir la fiche de ${item.name}`}>
          <span className="equipment-card-code">{item.code}<ArrowUpRight size={16}/></span><EquipmentIllustration kind={item.kind} equipmentCode={item.code}/><span className="equipment-card-name">{item.name}</span><span className="equipment-card-zone">{item.zone || kindLabel(item.kind)}</span>{item.kind === 'fusion' && <span className="equipment-card-note">2 fours à induction · basculement hydraulique</span>}
        </Link>)}</div>}
        {view !== 'tree' && !visible.length && <p className="equipment-no-results">Aucun équipement ne correspond à votre recherche.</p>}
      </>}
    </div>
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
