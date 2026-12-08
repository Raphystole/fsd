import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, useMatches, useNavigate, useSearchParams } from 'react-router'
import RouteBreadcrumb from '../components/RouteBreadcrumb'
import { stockPath, useRouteParams } from '../data/navigation'
import { Archive, ArrowDownToLine, ArrowUpFromLine, Droplets, Package, Plus, Trash2, Warehouse, X } from 'lucide-react'
import './Stocks.css'
import OilShelf from '../components/OilShelf'
import RawMaterials from './RawMaterials'
import SpareParts from './SpareParts'
import { useAuth } from '../auth/AuthContext'
import { apiFetch } from '../auth/api'
import { mergeVisibleOilOrder } from '../data/oilOrder'

const areas = [
  { id: 'maintenance', name: 'Magasin maintenance', icon: Warehouse },
  { id: 'kardex', name: 'KARDEX', detail: 'Pièces et consommables stockés dans le KARDEX.', icon: Archive },
  { id: 'lubricants', name: 'Huiles / graisses', detail: 'Suivi des huiles', icon: Droplets },
  { id: 'outdoor', name: 'Matières premières', detail: 'Extérieur · tôles, profilés H / U / IPN…', icon: Package },
]
const number = value => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 3 })
const movementNames = { entree: 'Entrée', sortie: 'Sortie', inventaire: 'Inventaire' }
const HISTORY_PAGE_SIZE = 20
async function api(path, method = 'GET', body) {
  const response = await apiFetch(`/api/stocks${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(typeof error?.detail === 'string' ? error.detail : 'Enregistrement impossible. Vérifiez les champs et la connexion au serveur.')
  }
  if (response.status === 204) return null
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Le service de stocks est indisponible. Vérifiez que le serveur est démarré.')
  return response.json()
}

export default function Stocks() {
  const { can } = useAuth()
  const navigate = useNavigate()
  const matches = useMatches()
  const { stockItem } = useRouteParams()
  const [query, setQuery] = useSearchParams()
  const firstArea = can('stocks.lubricants') ? areas.find(item => item.id === 'lubricants') : areas.find(item => can(`stocks.${item.id}`))
  const area = matches.find(match => match.handle?.area)?.handle.area
  const selectedArea = areas.find(item => item.id === area)
  const selectedId = area === 'lubricants' ? stockItem : undefined
  const canReadOils = can('stocks.lubricants')
  const canWriteOils = can('stocks.lubricants', 'write')
  const [oils, setOils] = useState([])
  const [movements, setMovements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [messagePlacement, setMessagePlacement] = useState('panel')
  const [editor, setForm] = useState(null)
  const form = area === 'lubricants' && editor?.selectedId === selectedId ? editor : null
  const [saving, setSaving] = useState(false)
  const [reordering, setReordering] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteTargetId, setDeleteTargetId] = useState(null)
  const [shelfVersion, setShelfVersion] = useState(0)
  const [search, setSearch] = useState('')
  const [itemLabel, setItemLabel] = useState(null)
  const historyOil = query.get('historique') ?? selectedId ?? ''
  const [historyHasMore, setHistoryHasMore] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [historyRefresh, setHistoryRefresh] = useState(0)
  const historyRequest = useRef(0)
  const mutationRequest = useRef(false)
  const loadBlocked = useRef(false)
  const mutating = saving || reordering || deleting
  const confirmingDeletion = deleteTargetId != null && deleteTargetId === selectedId
  const canReorderOils = canWriteOils && area === 'lubricants' && !loading && !mutating && !form && !confirmingDeletion && oils.length > 1
  const load = useCallback(async () => {
    if (!canReadOils || area !== 'lubricants' || loadBlocked.current) return
    setLoading(true)
    setError('')
    try {
      const items = await api('/oils')
      setOils(items)
    } catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }, [area, canReadOils])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Entering the stock section refreshes the server inventory.
  useEffect(() => { load() }, [load])
  useEffect(() => {
    historyRequest.current += 1
    let active = true
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear the previous route's history before starting the next request.
    setMovements([])
    setHistoryError('')
    if (!canReadOils || area !== 'lubricants') {
      setHistoryHasMore(false)
      setHistoryLoading(false)
      return () => { active = false; historyRequest.current += 1 }
    }
    setHistoryHasMore(true)
    setHistoryLoading(true)
    const query = new URLSearchParams({ limit: String(HISTORY_PAGE_SIZE + 1), offset: '0' })
    if (historyOil) query.set('oil_id', historyOil)
    api(`/movements?${query}`)
      .then(page => {
        if (!active) return
        setMovements(page.slice(0, HISTORY_PAGE_SIZE))
        setHistoryHasMore(page.length > HISTORY_PAGE_SIZE)
      })
      .catch(err => { if (active) setHistoryError(err.message) })
      .finally(() => { if (active) setHistoryLoading(false) })
    return () => { active = false; historyRequest.current += 1 }
  }, [area, canReadOils, historyOil, historyRefresh])
  async function loadMoreHistory() {
    if (!canReadOils || area !== 'lubricants' || historyLoading || !historyHasMore) return
    const requestId = ++historyRequest.current
    const query = new URLSearchParams({ limit: String(HISTORY_PAGE_SIZE + 1), offset: String(movements.length) })
    if (historyOil) query.set('oil_id', historyOil)
    setHistoryLoading(true)
    setHistoryError('')
    try {
      const page = await api(`/movements?${query}`)
      if (requestId !== historyRequest.current) return
      setMovements(current => [...current, ...page.slice(0, HISTORY_PAGE_SIZE)])
      setHistoryHasMore(page.length > HISTORY_PAGE_SIZE)
    } catch (err) {
      if (requestId === historyRequest.current) setHistoryError(err.message)
    } finally {
      if (requestId === historyRequest.current) setHistoryLoading(false)
    }
  }
  async function reorderOils(nextIds) {
    if (!canReorderOils || mutationRequest.current) return false
    const orderedOils = mergeVisibleOilOrder(oils, visible.map(oil => oil.id), nextIds)
    if (!orderedOils) { setOrderError('La liste des bidons a changé. Actualisez le stock avant de modifier son ordre.'); return false }
    if (orderedOils.every((oil, index) => oil.id === oils[index].id)) return true
    const previous = oils
    mutationRequest.current = true
    loadBlocked.current = true
    setReordering(true)
    setOrderError('')
    setMessage('')
    setOils(orderedOils.map((oil, display_order) => ({ ...oil, display_order })))
    try {
      const ordered = await api('/oils/order', 'PUT', { oil_ids: orderedOils.map(oil => oil.id) })
      setOils(ordered)
      return true
    } catch (err) {
      setOils(previous)
      setOrderError(`${err.message} L’ordre précédent a été rétabli.`)
      return false
    } finally {
      mutationRequest.current = false
      loadBlocked.current = false
      setReordering(false)
    }
  }
  function showOil(id) {
    navigate(stockPath('lubricants', id))
    setDeleteTargetId(null); setForm(null); setMessage(''); setError('')
  }
  function filterHistory(id) {
    const next = new URLSearchParams(query)
    if (id === (selectedId ?? '')) next.delete('historique')
    else next.set('historique', id)
    setQuery(next)
  }
  function openForm(value) {
    if (!canWriteOils || area !== 'lubricants' || mutating || mutationRequest.current) return
    setDeleteTargetId(null); setForm({ ...value, selectedId }); setError(''); setMessage('')
  }
  async function save(event) {
    event.preventDefault()
    if (!canWriteOils || area !== 'lubricants' || mutating || mutationRequest.current || !form) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (fields.minimum === '') fields.minimum = '0'
    mutationRequest.current = true
    setSaving(true)
    setError('')
    try {
      const moving = form.mode === 'movement'
      const savedOil = await api(moving ? `/oils/${form.oil.id}/movements` : form.oil ? `/oils/${form.oil.id}` : '/oils', form.mode === 'edit' ? 'PUT' : 'POST', fields)
      if (savedOil.id !== selectedId) navigate(stockPath('lubricants', savedOil.id))
      setForm(null)
      setMessagePlacement('panel')
      setMessage(moving ? 'Mouvement enregistré.' : 'Fiche huile enregistrée.')
      if (moving || form.mode === 'create') setHistoryRefresh(value => value + 1)
      await load()
    } catch (err) { setError(err.message) }
    finally { mutationRequest.current = false; setSaving(false) }
  }
  async function deleteOil() {
    if (!canWriteOils || area !== 'lubricants' || mutating || mutationRequest.current || !deleteTargetId || selectedId !== deleteTargetId) return
    const target = oils.find(oil => oil.id === deleteTargetId)
    if (!target) return
    mutationRequest.current = true
    loadBlocked.current = true
    setDeleting(true)
    setError('')
    setMessage('')
    try {
      await api(`/oils/${target.id}`, 'DELETE')
      setOils(current => current.filter(oil => oil.id !== target.id))
      setForm(null)
      setDeleteTargetId(null)
      navigate(stockPath('lubricants'), { replace: true })
      setHistoryRefresh(value => value + 1)
      setShelfVersion(value => value + 1)
      setMessagePlacement('stock')
      setMessage('Bidon supprimé du stock. Son historique est conservé.')
    } catch (err) { setError(err.message) }
    finally { mutationRequest.current = false; loadBlocked.current = false; setDeleting(false) }
  }
  const selectedOil = area === 'lubricants' ? oils.find(oil => oil.id === selectedId) : undefined
  const visible = oils.filter(oil => `${oil.name} ${oil.reference} ${oil.grade} ${oil.location}`.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')))
  const criticalOils = oils.filter(oil => Number(oil.quantity) < Number(oil.minimum ?? 0))
  const selectedName = selectedOil?.name ?? (itemLabel?.id === stockItem && itemLabel?.area === area ? itemLabel?.name : undefined)
  if (!area && firstArea) return <Navigate to={stockPath(firstArea.id)} replace/>
  if (!selectedArea) return <div className="page page-frame stocks-page"><p>Vous n’avez accès à aucun espace de stock.</p></div>
  if (!can(`stocks.${area}`)) return <div className="page page-frame stocks-page">
    <RouteBreadcrumb/><p className="access-empty" role="alert">Vous n’avez pas accès à cet espace de stock.</p>
  </div>
  return <div className="page page-frame stocks-page">
    <header className="stocks-heading">
      <RouteBreadcrumb labels={{ stockItem: selectedName }}/>
      <div className="stocks-title-row">
        <div className="hero-copy"><h1>{selectedArea.id === 'lubricants' ? 'Huiles & Graisses' : selectedArea.name}</h1></div>
        <nav className="stock-areas" aria-label="Emplacements de stock">
          {areas.map(({ id, name, icon: Icon }) => {
            const allowed = can(`stocks.${id}`)
            return <button type="button" key={id}
              className={allowed ? undefined : 'stock-area-locked'}
              disabled={!allowed || mutating}
              title={allowed ? undefined : 'Vous n’avez pas accès à cette rubrique.'}
              aria-current={area === id ? 'page' : undefined}
              onClick={() => {
                if (!allowed || mutating || mutationRequest.current) return
                setDeleteTargetId(null)
                navigate(stockPath(id))
                setForm(null)
              }}>
              <Icon size={16} /><span>{name}</span>
            </button>
          })}
        </nav>
      </div>
    </header>
    {area === 'outdoor' ? <RawMaterials selectedId={stockItem} onSelectedItemChange={setItemLabel}/> : area === 'maintenance' ? <SpareParts selectedId={stockItem} onSelectedItemChange={setItemLabel}/> : area !== 'lubricants' ? <section className="stock-area-placeholder"><span className="section-kicker">STOCKS</span><h2>{selectedArea.name}</h2><p>{selectedArea.detail}</p></section> : <>
      <div className="stocks-content">
      <div className="stocks-actions"><span className="stock-count">{loading ? 'Chargement…' : `${number(oils.length)} bidon${oils.length === 1 ? '' : 's'} suivi${oils.length === 1 ? '' : 's'}`}</span><label className="stock-search"><span className="stock-sr-only">Rechercher une huile</span><input className="form-control" type="search" aria-label="Rechercher une huile" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom, référence, grade, emplacement…"/></label>{canWriteOils && <button className="primary-cta stock-add-button" disabled={loading || mutating || !!error && !oils.length} onClick={() => openForm({ mode: 'create' })}><Plus size={17}/>Ajouter une huile</button>}</div>

      {error && <div className="stock-error" role="alert">{error}<button className="text-button" disabled={loading || mutating} onClick={load}>Réessayer le chargement</button></div>}
      <p className="stock-message" role="status">{messagePlacement === 'stock' ? message : ''}</p>
      {orderError && <p className="stock-error oil-order-error" role="alert">{orderError}</p>}
      <div className="oil-workspace"><div className="oil-workspace-main">
      {loading ? <p role="status">Chargement du stock…</p> : oils.length === 0 ? !error && <div className="stock-empty"><Droplets size={36} strokeWidth={1}/><h3>Votre première huile</h3><p>Ajoutez une référence et son stock initial pour commencer le suivi.</p>{canWriteOils && <button className="outline-button" onClick={() => openForm({ mode: 'create' })}><Plus size={16}/>Ajouter une huile</button>}</div> : <><OilShelf key={shelfVersion} visible={visible} selectedId={selectedId} canReorder={canReorderOils} disabled={mutating} reordering={reordering} onReorder={reorderOils} onSelect={oil => showOil(oil.id)}/>{!visible.length && <p className="stock-no-results">Aucune huile ne correspond à cette recherche.</p>}</>}
      </div>
      <aside id="oil-selected-detail" className={`oil-side-panel ${selectedOil || form ? 'is-open' : ''}`} aria-label="Fiche huile">
      <p className="stock-message oil-panel-message" role="status">{messagePlacement === 'panel' && (selectedOil || form) ? message : ''}</p>
      {selectedId && !loading && !selectedOil && !error && <p role="status">Bidon indisponible dans le stock.</p>}
      {selectedOil && !form && <section className="oil-selected-detail" aria-labelledby="oil-selected-title"><div className="stock-section-title"><div><span className="section-kicker">HUILE SÉLECTIONNÉE</span><h2 id="oil-selected-title">{selectedOil.name}</h2></div><button className="icon-button" disabled={mutating} aria-label="Fermer les détails de l’huile" onClick={() => showOil()}><X size={18}/></button></div>
        <dl><div><dt>Disponible</dt><dd>{number(selectedOil.quantity)} L{selectedOil.capacity ? ` / ${number(selectedOil.capacity)} L` : ' · Capacité à renseigner'}</dd></div><div><dt>Référence / grade</dt><dd>{[selectedOil.reference, selectedOil.grade].filter(Boolean).join(' · ') || 'Non renseigné'}</dd></div><div><dt>Emplacement</dt><dd>{selectedOil.location || 'Non renseigné'}</dd></div></dl>
        {canWriteOils ? <div className="stock-row-actions">
          <button type="button" disabled={mutating} className="outline-button" onClick={() => openForm({ mode: 'edit', oil: selectedOil })}>Modifier la fiche</button>
          {['inventaire', 'entree', 'sortie'].map(kind => <button type="button" key={kind} disabled={mutating} className="outline-button" onClick={() => openForm({ mode: 'movement', kind, oil: selectedOil })}>
            {kind === 'entree' && <ArrowDownToLine size={16} aria-hidden="true"/>}
            {kind === 'sortie' && <ArrowUpFromLine size={16} aria-hidden="true"/>}
            {movementNames[kind]}
          </button>)}
        </div> : <p className="stock-form-help">Lecture seule</p>}
        {canWriteOils && <div className="oil-delete-actions">{confirmingDeletion ? <>
          <p className="oil-delete-question">Supprimer le bidon « {selectedOil.name} » ?</p>
          <p className="stock-form-help">Le bidon sera retiré du stock. Son historique sera conservé.</p>
          <div className="oil-delete-confirm"><button type="button" className="outline-button button--danger" disabled={mutating} onClick={deleteOil}>{deleting ? 'Suppression…' : 'Supprimer'}</button><button type="button" className="text-button" disabled={mutating} onClick={() => setDeleteTargetId(null)}>Annuler</button></div>
        </> : <button type="button" className="text-button button--danger" disabled={mutating} onClick={() => { if (!canWriteOils || mutating || mutationRequest.current) return; setDeleteTargetId(selectedOil.id); setError(''); setMessage('') }}><Trash2 size={15} aria-hidden="true"/>Supprimer le bidon</button>}</div>}
      </section>}
      {form && canWriteOils && <section className="stock-editor" aria-labelledby="stock-editor-title"><div className="stock-section-title"><h2 id="stock-editor-title">{form.mode === 'movement' ? `${movementNames[form.kind]} · ${form.oil.name}` : form.mode === 'edit' ? 'Modifier la fiche huile' : 'Nouvelle référence d’huile'}</h2><button disabled={mutating} className="icon-button" aria-label="Fermer le formulaire" onClick={() => showOil()}><X size={18}/></button></div>
        <form key={`${form.mode}-${form.oil?.id}-${form.kind}`} onSubmit={save}><fieldset disabled={mutating}>
          {form.mode === 'movement' ? <><input type="hidden" name="kind" value={form.kind}/><p className="stock-form-help">Stock actuel : <strong>{number(form.oil.quantity)} L</strong>. {form.kind === 'inventaire' ? 'Saisissez la quantité réellement comptée : elle remplacera le stock actuel.' : 'La quantité sera ajoutée au stock ou déduite de celui-ci.'}</p><label>{form.kind === 'inventaire' ? 'Quantité comptée (L)' : 'Quantité du mouvement (L)'}<input className="form-control" autoFocus name="quantity" type="number" min={form.kind === 'inventaire' ? '0' : '0.001'} max="999999999" step="0.001" required/></label><label>Motif / équipement concerné<input className="form-control" name="note" maxLength={500} required placeholder="Ex. appoint hydraulique sur 1SB105"/></label></> : <>
            <label>Désignation<input className="form-control" autoFocus name="name" defaultValue={form.oil?.name} maxLength={150} required placeholder="Ex. huile hydraulique"/></label><label>Référence / marque<input className="form-control" name="reference" defaultValue={form.oil?.reference} maxLength={150}/></label><label>Grade / viscosité<input className="form-control" name="grade" defaultValue={form.oil?.grade} maxLength={100} placeholder="Ex. ISO VG 46"/></label><label>Emplacement précis<input className="form-control" name="location" defaultValue={form.oil?.location} maxLength={150} placeholder="Ex. local huiles · bac 2"/></label>{form.mode === 'create' && <label>Stock initial (L)<input className="form-control" name="quantity" type="number" min="0" max="999999999" step="0.001" required defaultValue="0"/></label>}<label>Capacité du contenant (L)<input className="form-control" name="capacity" type="number" min="1" max="1000" step="1" required defaultValue={form.oil?.capacity ?? ''} placeholder="De 1 à 1 000 L"/></label><label>Seuil minimum (L)<input className="form-control" name="minimum" type="number" min="0" max="999999999" step="1"/></label>
          </>}
          <div className="stock-form-actions"><button className="primary-cta primary-cta--compact" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}</button><button className="text-button" type="button" onClick={() => setForm(null)}>Annuler</button></div>
        </fieldset></form></section>}

      {!selectedOil && !form && <section className="oil-panel-critical"><span className="section-kicker">SUIVI DES SEUILS</span><h2>Huiles en état critique</h2><p className="oil-critical-summary">Stock inférieur au seuil minimum défini.</p>{criticalOils.length ? <ul>{criticalOils.map(oil => <li key={oil.id}><button type="button" className="oil-critical-item" disabled={mutating} onClick={() => showOil(oil.id)}><span><strong>{oil.name}</strong><small>{number(oil.quantity)} L · seuil {number(oil.minimum)} L</small></span><span className="stock-badge alert">Critique</span></button></li>)}</ul> : <p className="oil-critical-none">Aucune huile sous son seuil minimum.</p>}</section>}
      </aside>
      </div>
      <section className="stock-history">
        <div className="stock-section-title"><div><span className="section-kicker">TRAÇABILITÉ</span><h2>Historique des mouvements</h2></div><label>Filtrer par huile<select className="form-control" value={historyOil} onChange={e => filterHistory(e.target.value)}><option value="">Toutes les huiles</option>{oils.map(oil => <option key={oil.id} value={oil.id}>{oil.name}</option>)}</select></label></div>
        {historyLoading && !movements.length && <p role="status">Chargement des mouvements…</p>}
        {historyError && <p className="stock-history-error" role="alert">{historyError} <button className="text-button" onClick={() => movements.length ? loadMoreHistory() : setHistoryRefresh(value => value + 1)}>Réessayer</button></p>}
        {!historyLoading && !historyError && !movements.length && <p>Aucun mouvement enregistré{historyOil ? ' pour cette huile' : ''}.</p>}
        {movements.length > 0 && <div className="stock-table-wrap">
          <table className="stock-table">
            <caption className="stock-sr-only">Journal des mouvements de stock</caption>
            <thead><tr><th>Date</th><th>Huile</th><th>Mouvement</th><th>Quantité</th><th>Stock après</th><th>Motif</th></tr></thead>
            <tbody>{movements.map(item => {
              const oilName = item.oil_name || oils.find(oil => oil.id === item.oil_id)?.name || '—'
              return <tr key={item.id} className={item.oil_deleted ? 'stock-history-deleted-row' : undefined}>
                <td>{new Date(item.created_at.endsWith('Z') || /[+-]\d\d:\d\d$/.test(item.created_at) ? item.created_at : `${item.created_at}Z`).toLocaleString('fr-FR')}</td>
                <td>{oilName}{item.oil_deleted && <span className="stock-sr-only"> (huile supprimée)</span>}</td>
                <td>{movementNames[item.kind]}</td>
                <td>{item.kind === 'entree' ? '+' : item.kind === 'sortie' ? '−' : ''}{number(item.quantity)} L</td>
                <td>{number(item.balance)} L</td>
                <td>{item.note}</td>
              </tr>
            })}</tbody>
          </table>
        </div>}
        {historyLoading && movements.length > 0 && <p role="status">Chargement de la suite…</p>}
        {historyHasMore && <button className="outline-button" disabled={historyLoading} onClick={loadMoreHistory}>{historyLoading ? 'Chargement…' : 'Voir les mouvements précédents'}</button>}
      </section>
      </div>



    </>}
  </div>
}
