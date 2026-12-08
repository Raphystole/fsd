import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { stockPath } from '../data/navigation'
import { Layers3, Package, Plus, Ruler, X } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { apiFetch } from '../auth/api'
import MaterialIcon from '../components/MaterialIcon'

const categories = [
  { id: 'toles', name: 'Tôles', detail: 'Tôles et plaques', icon: Layers3 },
  { id: 'profils', name: 'Fers & profilés', detail: 'H, U, IPN…', icon: Ruler },
  { id: 'autres', name: 'Autres matières', detail: 'Autres références', icon: Package },
]
const number = value => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 3 })

async function api(path, method = 'GET', body) {
  const response = await apiFetch(`/api/stocks${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    throw new Error(typeof error?.detail === 'string' ? error.detail : 'Enregistrement impossible. Vérifiez les champs et la connexion au serveur.')
  }
  if (response.status === 204) return null
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Le service de stocks est indisponible. Vérifiez que le serveur est démarré.')
  return response.json()
}

export default function RawMaterials({ selectedId, onSelectedItemChange }) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const canRead = can('stocks.outdoor')
  const canWrite = can('stocks.outdoor', 'write')
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [editor, setForm] = useState(null)
  const form = editor?.item?.id === selectedId ? editor : null
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!canRead) return
    setLoading(true)
    setError('')
    try { setItems(await api('/materials')) }
    catch (err) { setError(err.message) }
    finally { setLoading(false) }
  }, [canRead])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- Loading the route starts a server request.
  useEffect(() => { load() }, [load])

  const selectedItem = items.find(item => item.id === selectedId)
  const previousQuantity = form?.item ? Number(form.item.quantity) : null
  const hasFractionalQuantity = previousQuantity !== null && !Number.isInteger(previousQuantity)
  const visibleItems = useMemo(() => {
    const query = search.toLocaleLowerCase('fr')
    return items.filter(item => `${item.name} ${item.reference} ${item.specification} ${item.location} ${item.category}`.toLocaleLowerCase('fr').includes(query))
  }, [items, search])

  useEffect(() => {
    if (selectedItem) onSelectedItemChange({ id: selectedItem.id, name: selectedItem.name, area: 'outdoor' })
  }, [selectedItem, onSelectedItemChange])

  function selectItem(id) {
    if (saving) return
    navigate(stockPath('outdoor', id))
    setForm(null)
    setError('')
  }

  function openCreate(category = '') {
    if (!canWrite) return
    if (selectedId) navigate(stockPath('outdoor'))
    setForm({ mode: 'create', category })
    setError('')
  }

  async function save(event) {
    event.preventDefault()
    if (!canWrite || saving || !form) return
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    fields.quantity = Number(fields.quantity)
    setSaving(true)
    setError('')
    try {
      const saved = await api(form.item ? `/materials/${form.item.id}` : '/materials', form.item ? 'PUT' : 'POST', fields)
      if (saved.id !== selectedId) navigate(stockPath('outdoor', saved.id))
      setForm(null)
      await load()
    } catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }

  return <>
    <div className="stocks-actions raw-material-actions">
      <span className="stock-count">{loading ? 'Chargement…' : `${number(items.length)} référence${items.length === 1 ? '' : 's'} suivie${items.length === 1 ? '' : 's'}`}</span>
      <label className="stock-search"><span className="stock-sr-only">Rechercher une matière première</span><input className="form-control" type="search" aria-label="Rechercher une matière première" value={search} onChange={event => setSearch(event.target.value)} placeholder="Désignation, référence, dimensions…" /></label>
      {canWrite && <button className="primary-cta stock-add-button" disabled={loading || saving} onClick={() => openCreate()}><Plus size={17} />Ajouter un article</button>}
    </div>

    {error && <div className="stock-error raw-material-error" role="alert">{error}<button className="text-button" disabled={loading || saving} onClick={load}>Réessayer</button></div>}

    <div className="oil-workspace raw-material-workspace">
      <div className="raw-material-board" aria-label="Stocks de matières premières">
        {categories.map(category => {
          const categoryItems = visibleItems.filter(item => item.category === category.id)
          const Icon = category.icon
          return <section className="raw-material-column" key={category.id} aria-labelledby={`raw-material-${category.id}`}>
            <header><div className="raw-material-column-title"><Icon size={17} strokeWidth={1.7} /><div><h2 id={`raw-material-${category.id}`}>{category.name}</h2><span>{category.detail}</span></div></div>{canWrite && <button className="icon-button" disabled={saving} aria-label={`Ajouter dans ${category.name}`} onClick={() => openCreate(category.id)}><Plus size={17} /></button>}</header>
            <div className="raw-material-column-count">{categoryItems.length} article{categoryItems.length === 1 ? '' : 's'}</div>
            {loading ? <p className="raw-material-empty">Chargement du stock…</p> : categoryItems.length ? (
              <ul>{categoryItems.map(item => <li key={item.id}>
                <button type="button" className={`raw-material-item ${selectedId === item.id ? 'selected' : ''}`}
                  aria-pressed={selectedId === item.id} onClick={() => selectItem(item.id)}>
                  <MaterialIcon item={item} />
                  <span className="raw-material-item-name">{item.name}</span>
                  <strong>{number(item.quantity)}</strong>
                  <span className="raw-material-item-meta">{[item.specification, item.location].filter(Boolean).join(' · ') || item.reference || 'Détails à renseigner'}</span>
                </button>
              </li>)}</ul>
            ) : <div className="raw-material-empty"><span>{search ? 'Aucun résultat' : 'Aucun article suivi'}</span>{canWrite && !search && <button className="text-button" onClick={() => openCreate(category.id)}>Ajouter dans cette catégorie</button>}</div>}
          </section>
        })}
      </div>

      <aside className={`oil-side-panel raw-material-side-panel ${selectedItem || form ? 'is-open' : ''}`} aria-label="Détail des matières premières">
        {selectedId && !loading && !selectedItem && !error && <p role="status">Article introuvable.</p>}
        {selectedItem && !form && <section className="raw-material-detail"><div className="stock-section-title"><div><span className="section-kicker">ARTICLE SÉLECTIONNÉ</span><h2>{selectedItem.name}</h2></div><button className="icon-button" disabled={saving} aria-label="Fermer les détails de l’article" onClick={() => selectItem()}><X size={18} /></button></div>
          <dl>
            <div><dt>Catégorie</dt><dd>{categories.find(category => category.id === selectedItem.category)?.name}</dd></div>
            <div><dt>Stock disponible</dt><dd>{number(selectedItem.quantity)}</dd></div>
            {selectedItem.specification && <div><dt>Dimensions / précision</dt><dd>{selectedItem.specification}</dd></div>}
            {selectedItem.reference && <div><dt>Référence</dt><dd>{selectedItem.reference}</dd></div>}
            {selectedItem.location && <div><dt>Emplacement</dt><dd>{selectedItem.location}</dd></div>}
          </dl>
          {canWrite ? <button className="outline-button" disabled={saving} onClick={() => { if (canWrite) setForm({ mode: 'edit', item: selectedItem }) }}>Modifier l’article</button> : <p className="stock-form-help">Lecture seule</p>}
        </section>}

        {form && canWrite && <section className="raw-material-editor"><div className="stock-section-title"><h2>{form.item ? 'Modifier l’article' : 'Nouvel article'}</h2><button disabled={saving} className="icon-button" aria-label="Fermer le formulaire" onClick={() => selectItem()}><X size={18} /></button></div>
          <form key={`${form.mode}-${form.item?.id ?? form.category}`} onSubmit={save}><fieldset disabled={saving}>
            <label>Catégorie<select className="form-control" name="category" required defaultValue={form.item?.category ?? form.category ?? ''}><option value="" disabled>Choisir une catégorie</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label>Désignation<input className="form-control" name="name" defaultValue={form.item?.name ?? ''} maxLength={150} required placeholder="Ex. Tôle acier 10 mm" /></label>
            <label>Quantité disponible
              <input className="form-control" name="quantity" inputMode="numeric" pattern="[0-9]+" maxLength={9}
                title="Saisissez un nombre entier." defaultValue={hasFractionalQuantity ? '' : previousQuantity ?? ''}
                aria-describedby={hasFractionalQuantity ? 'raw-material-legacy-quantity' : undefined} required />
            </label>
            <label>Dimensions / précision<input className="form-control" name="specification" defaultValue={form.item?.specification ?? ''} maxLength={200} placeholder="Ex. 2000 × 1000 × 10 mm" /></label>
            {hasFractionalQuantity && <p className="stock-form-help" id="raw-material-legacy-quantity">
              Quantité enregistrée : {number(previousQuantity)}. Saisissez la quantité entière à conserver.
            </p>}
            <label className="raw-material-wide">Référence<input className="form-control" name="reference" defaultValue={form.item?.reference ?? ''} maxLength={150} /></label>
            <label className="raw-material-wide">Emplacement<input className="form-control" name="location" defaultValue={form.item?.location ?? ''} maxLength={150} placeholder="Ex. parc extérieur, travée 2" /></label>
            <div className="stock-form-actions"><button className="primary-cta" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}</button><button className="text-button" type="button" onClick={() => setForm(null)}>Annuler</button></div>
          </fieldset></form>
        </section>}

        {!selectedItem && !form && <section className="raw-material-summary"><span className="section-kicker">VUE DU STOCK</span><h2>Références par catégorie</h2><p>Les trois colonnes regroupent le stock extérieur par famille.</p><ul>{categories.map(category => <li key={category.id}><span>{category.name}</span><strong>{items.filter(item => item.category === category.id).length}</strong></li>)}</ul></section>}
      </aside>
    </div>
  </>
}
