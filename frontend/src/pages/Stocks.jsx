import { useEffect, useRef, useState } from 'react'
import { Archive, Droplets, Package, Plus, Warehouse, X } from 'lucide-react'
import './Stocks.css'
import OilVessel from '../components/OilVessel'
import RawMaterials from './RawMaterials'

const areas = [
  { id: 'maintenance', name: 'Magasin maintenance', detail: 'Pièces et consommables', icon: Warehouse },
  { id: 'kardex', name: 'KARDEX', detail: 'Stockage automatisé', icon: Archive },
  { id: 'lubricants', name: 'Huiles / graisses', detail: 'Suivi des huiles', icon: Droplets },
  { id: 'outdoor', name: 'Matières premières', detail: 'Extérieur · tôles, profilés H / U / IPN…', icon: Package },
]
const number = value => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 3 })
const movementNames = { entree: 'Entrée', sortie: 'Sortie', inventaire: 'Inventaire' }
const HISTORY_PAGE_SIZE = 20
async function api(path, method = 'GET', body) {
  const response = await fetch(`/api/stocks${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(typeof error?.detail === 'string' ? error.detail : 'Enregistrement impossible. Vérifiez les champs et la connexion au serveur.')
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Le service de stocks est indisponible. Vérifiez que le serveur est démarré.')
  return response.json()
}

export default function Stocks({ onBreadcrumbChange }) {
  const [area, setArea] = useState('lubricants')
  const [oils, setOils] = useState([])
  const [movements, setMovements] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [selectedMaterialName, setSelectedMaterialName] = useState(null)
  const [historyOil, setHistoryOil] = useState('')
  const [historyHasMore, setHistoryHasMore] = useState(true)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [historyRefresh, setHistoryRefresh] = useState(0)
  const historyRequest = useRef(0)
  async function load() {
    setLoading(true)
    setError('')
    try {
      const items = await api('/oils')
      setOils(items)
    } catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])
  useEffect(() => {
    const requestId = ++historyRequest.current
    let active = true
    setMovements([])
    setHistoryError('')
    if (area !== 'lubricants') {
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
  }, [area, historyOil, historyRefresh])
  async function loadMoreHistory() {
    if (historyLoading || !historyHasMore) return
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
  function openForm(value) { if (value.oil) setSelectedId(value.oil.id); setForm(value); setError(''); setMessage('') }
  async function save(event) {
    event.preventDefault()
    if (saving) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (fields.minimum === '') fields.minimum = '0'
    setSaving(true)
    setError('')
    try {
      const moving = form.mode === 'movement'
      const savedOil = await api(moving ? `/oils/${form.oil.id}/movements` : form.oil ? `/oils/${form.oil.id}` : '/oils', form.mode === 'edit' ? 'PUT' : 'POST', fields)
      setSelectedId(savedOil.id)
      setForm(null)
      setMessage(moving ? 'Mouvement enregistré.' : 'Fiche huile enregistrée.')
      if (moving || form.mode === 'create') setHistoryRefresh(value => value + 1)
      await load()
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const selectedOil = oils.find(oil => oil.id === selectedId)
  const visible = oils.filter(oil => `${oil.name} ${oil.reference} ${oil.grade} ${oil.location}`.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')))
  const criticalOils = oils.filter(oil => Number(oil.quantity) < Number(oil.minimum ?? 0))
  const selectedArea = areas.find(item => item.id === area)
  const selectedName = selectedOil?.name ?? (area === 'outdoor' ? selectedMaterialName : null)
  useEffect(() => {
    const crumb = ['RESSOURCES', 'STOCKS', selectedArea.id === 'lubricants' ? 'HUILES & GRAISSES' : selectedArea.name.toLocaleUpperCase('fr')]
    if (selectedName) crumb.push(selectedName.toLocaleUpperCase('fr'))
    onBreadcrumbChange?.(crumb)
  }, [area, selectedArea.name, selectedArea.id, selectedName, onBreadcrumbChange])
  return <div className="page page-frame stocks-page">
    <header className="stocks-heading"><div className="eyebrow"><span>{['RESSOURCES', 'STOCKS', selectedArea.id === 'lubricants' ? 'HUILES & GRAISSES' : selectedArea.name.toLocaleUpperCase('fr'), ...(selectedName ? [selectedName.toLocaleUpperCase('fr')] : [])].join(' / ')}</span></div><div className="stocks-title-row"><div className="hero-copy"><h1>{selectedArea.id === 'lubricants' ? 'Huiles & Graisses' : selectedArea.name}</h1></div><nav className="stock-areas" aria-label="Emplacements de stock">{areas.map(({ id, name, icon: Icon }) => <button type="button" key={id} aria-current={area === id ? 'page' : undefined} onClick={() => { setArea(id); setForm(null); setSelectedId(null); setSelectedMaterialName(null); setHistoryOil('') }}><Icon size={16}/><span>{name}</span></button>)}</nav></div></header>
    {area === 'outdoor' ? <RawMaterials onSelectedItemChange={setSelectedMaterialName} /> : area !== 'lubricants' ? <section className="stock-area-placeholder"><span className="section-kicker">RESSOURCES / STOCKS</span><h2>{selectedArea.name}</h2><p>{selectedArea.detail}. La présentation reprend les mêmes repères que le suivi des huiles ; la gestion de ce stock pourra être renseignée ensuite.</p></section> : <>
      <div className="stocks-content">
      <div className="stocks-actions"><span className="stock-count">{loading ? 'Chargement…' : `${number(oils.length)} bidon${oils.length === 1 ? '' : 's'} suivi${oils.length === 1 ? '' : 's'}`}</span><label className="stock-search"><span className="stock-sr-only">Rechercher une huile</span><input className="form-control" type="search" aria-label="Rechercher une huile" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nom, référence, grade, emplacement…"/></label><button className="primary-cta stock-add-button" disabled={loading || saving || !!error && !oils.length} onClick={() => openForm({ mode: 'create' })}><Plus size={17}/>Ajouter une huile</button></div>

      {error && <div className="stock-error" role="alert">{error}<button className="text-button" disabled={loading || saving} onClick={load}>Réessayer le chargement</button></div>}
      <p className="stock-message" role="status">{message}</p>
      <div className="oil-workspace"><div className="oil-workspace-main">
      {loading ? <p role="status">Chargement du stock…</p> : oils.length === 0 ? !error && <div className="stock-empty"><Droplets size={36} strokeWidth={1}/><h3>Votre première huile</h3><p>Ajoutez une référence et son stock initial pour commencer le suivi.</p><button className="outline-button" onClick={() => openForm({ mode: 'create' })}><Plus size={16}/>Ajouter une huile</button></div> : <><div className="oil-shelf-scroll" role="region" aria-label="Bidons d’huile" tabIndex="0"><div className="oil-shelf">{visible.map(oil => <button type="button" className={`oil-shelf-item ${selectedId === oil.id ? 'selected' : ''}`} key={oil.id} disabled={saving} aria-pressed={selectedId === oil.id} aria-controls="oil-selected-detail" aria-label={`${oil.name}, ${number(oil.quantity)} litres${oil.capacity ? ` sur ${number(oil.capacity)}` : ''}. Afficher les actions`} onClick={() => { setSelectedId(oil.id); setForm(null); setMessage(''); setError(''); setHistoryOil(oil.id) }}>
        <span className="oil-vessel-stage">{oil.capacity ? <OilVessel quantity={oil.quantity} capacity={Number(oil.capacity)} minimum={Number(oil.minimum ?? 0)} name={oil.name}/> : <span className="oil-capacity-missing"><Droplets size={32}/><strong>{oil.name}</strong><span>Capacité à renseigner</span></span>}</span>
        <span className="oil-shelf-level"><strong>{number(oil.quantity)} <small>L</small></strong><span>{oil.capacity ? `${number(oil.capacity)} L · ${Math.round(Number(oil.quantity) / Number(oil.capacity) * 100)} %` : 'disponibles'}</span></span>
      </button>)}</div></div>{!visible.length && <p className="stock-no-results">Aucune huile ne correspond à cette recherche.</p>}</>}
      </div>
      <aside id="oil-selected-detail" className={`oil-side-panel ${selectedOil || form ? 'is-open' : ''}`} aria-label="Fiche huile">
      {selectedOil && !form && <section className="oil-selected-detail" aria-labelledby="oil-selected-title"><div className="stock-section-title"><div><span className="section-kicker">HUILE SÉLECTIONNÉE</span><h2 id="oil-selected-title">{selectedOil.name}</h2></div><button className="icon-button" disabled={saving} aria-label="Fermer les détails de l’huile" onClick={() => { setSelectedId(null); setForm(null); setHistoryOil('') }}><X size={18}/></button></div>
        <dl><div><dt>Disponible</dt><dd>{number(selectedOil.quantity)} L{selectedOil.capacity ? ` / ${number(selectedOil.capacity)} L` : ' · Capacité à renseigner'}</dd></div><div><dt>Référence / grade</dt><dd>{[selectedOil.reference, selectedOil.grade].filter(Boolean).join(' · ') || 'Non renseigné'}</dd></div><div><dt>Emplacement</dt><dd>{selectedOil.location || 'Non renseigné'}</dd></div></dl>
        <div className="stock-row-actions"><button disabled={saving} className="outline-button" onClick={() => openForm({ mode: 'edit', oil: selectedOil })}>Modifier la fiche</button>{['inventaire', 'entree', 'sortie'].map(kind => <button key={kind} disabled={saving} className="outline-button" onClick={() => openForm({ mode: 'movement', kind, oil: selectedOil })}>{movementNames[kind]}</button>)}</div>
      </section>}
      {form && <section className="stock-editor" aria-labelledby="stock-editor-title"><div className="stock-section-title"><h2 id="stock-editor-title">{form.mode === 'movement' ? `${movementNames[form.kind]} · ${form.oil.name}` : form.mode === 'edit' ? 'Modifier la fiche huile' : 'Nouvelle référence d’huile'}</h2><button disabled={saving} className="icon-button" aria-label="Fermer le formulaire" onClick={() => { setForm(null); setSelectedId(null); setHistoryOil('') }}><X size={18}/></button></div>
        <form key={`${form.mode}-${form.oil?.id}-${form.kind}`} onSubmit={save}><fieldset disabled={saving}>
          {form.mode === 'movement' ? <><input type="hidden" name="kind" value={form.kind}/><p className="stock-form-help">Stock actuel : <strong>{number(form.oil.quantity)} L</strong>. {form.kind === 'inventaire' ? 'Saisissez la quantité réellement comptée : elle remplacera le stock actuel.' : 'La quantité sera ajoutée au stock ou déduite de celui-ci.'}</p><label>{form.kind === 'inventaire' ? 'Quantité comptée (L)' : 'Quantité du mouvement (L)'}<input className="form-control" autoFocus name="quantity" type="number" min={form.kind === 'inventaire' ? '0' : '0.001'} max="999999999" step="0.001" required/></label><label>Motif / équipement concerné<input className="form-control" name="note" maxLength={500} required placeholder="Ex. appoint hydraulique sur 1SB105"/></label></> : <>
            <label>Désignation<input className="form-control" autoFocus name="name" defaultValue={form.oil?.name} maxLength={150} required placeholder="Ex. huile hydraulique"/></label><label>Référence / marque<input className="form-control" name="reference" defaultValue={form.oil?.reference} maxLength={150}/></label><label>Grade / viscosité<input className="form-control" name="grade" defaultValue={form.oil?.grade} maxLength={100} placeholder="Ex. ISO VG 46"/></label><label>Emplacement précis<input className="form-control" name="location" defaultValue={form.oil?.location} maxLength={150} placeholder="Ex. local huiles · bac 2"/></label>{form.mode === 'create' && <label>Stock initial (L)<input className="form-control" name="quantity" type="number" min="0" max="999999999" step="0.001" required defaultValue="0"/></label>}<label>Capacité du contenant (L)<input className="form-control" name="capacity" type="number" min="1" max="1000" step="1" required defaultValue={form.oil?.capacity ?? ''} placeholder="De 1 à 1 000 L"/></label><label>Seuil minimum (L)<input className="form-control" name="minimum" type="number" min="0" max="999999999" step="1"/></label>
          </>}
          <div className="stock-form-actions"><button className="primary-cta" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}</button><button className="text-button" type="button" onClick={() => setForm(null)}>Annuler</button></div>
        </fieldset></form></section>}

      {!selectedOil && !form && <section className="oil-panel-critical"><span className="section-kicker">SUIVI DES SEUILS</span><h2>Huiles en état critique</h2><p className="oil-critical-summary">Stock inférieur au seuil minimum défini.</p>{criticalOils.length ? <ul>{criticalOils.map(oil => <li key={oil.id}><button type="button" className="oil-critical-item" onClick={() => { setSelectedId(oil.id); setForm(null); setMessage(''); setError(''); setHistoryOil(oil.id) }}><span><strong>{oil.name}</strong><small>{number(oil.quantity)} L · seuil {number(oil.minimum)} L</small></span><span className="stock-badge alert">Critique</span></button></li>)}</ul> : <p className="oil-critical-none">Aucune huile sous son seuil minimum.</p>}</section>}
      </aside>
      </div>
      <section className="stock-history">
        <div className="stock-section-title"><div><span className="section-kicker">TRAÇABILITÉ</span><h2>Historique des mouvements</h2></div><label>Filtrer par huile<select className="form-control" value={historyOil} onChange={e => setHistoryOil(e.target.value)}><option value="">Toutes les huiles</option>{oils.map(oil => <option key={oil.id} value={oil.id}>{oil.name}</option>)}</select></label></div>
        {historyLoading && !movements.length && <p role="status">Chargement des mouvements…</p>}
        {historyError && <p className="stock-history-error" role="alert">{historyError} <button className="text-button" onClick={() => movements.length ? loadMoreHistory() : setHistoryRefresh(value => value + 1)}>Réessayer</button></p>}
        {!historyLoading && !historyError && !movements.length && <p>Aucun mouvement enregistré{historyOil ? ' pour cette huile' : ''}.</p>}
        {movements.length > 0 && <div className="stock-table-wrap"><table className="stock-table"><caption className="stock-sr-only">Journal des mouvements de stock</caption><thead><tr><th>Date</th><th>Huile</th><th>Mouvement</th><th>Quantité</th><th>Stock après</th><th>Motif</th></tr></thead><tbody>{movements.map(item => <tr key={item.id}><td>{new Date(item.created_at.endsWith('Z') || /[+-]\d\d:\d\d$/.test(item.created_at) ? item.created_at : `${item.created_at}Z`).toLocaleString('fr-FR')}</td><td>{oils.find(oil => oil.id === item.oil_id)?.name || '—'}</td><td>{movementNames[item.kind]}</td><td>{item.kind === 'entree' ? '+' : item.kind === 'sortie' ? '−' : ''}{number(item.quantity)} L</td><td>{number(item.balance)} L</td><td>{item.note}</td></tr>)}</tbody></table></div>}
        {historyLoading && movements.length > 0 && <p role="status">Chargement de la suite…</p>}
        {historyHasMore && <button className="outline-button" disabled={historyLoading} onClick={loadMoreHistory}>{historyLoading ? 'Chargement…' : 'Voir les mouvements précédents'}</button>}
      </section>
      </div>


    </>}
  </div>
}
