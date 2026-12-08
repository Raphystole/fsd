import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { stockPath } from '../data/navigation'
import { Plus } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { MAX_PART_QUANTITY, partConditions, partLabel, sparePartsRequest, stockPartsPath } from '../data/spareParts'
import './SpareParts.css'

function StockFields({ initial }) {
  return <>
    <label>Source / emplacement
      <input className="form-control" name="source" required maxLength={150} placeholder="KARDEX, SAGE, magasin…" />
    </label>
    <label>État
      <select className="form-control" name="condition">
        {Object.entries(partConditions).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>
    </label>
    <label>{initial ? 'Quantité initiale' : 'Quantité à ajouter'}
      <input className="form-control" name="quantity" type="number" min={initial ? 0 : 1}
        max={MAX_PART_QUANTITY} step="1" defaultValue={initial ? '0' : ''} required />
    </label>
  </>
}

export default function SpareParts({ selectedId, onSelectedItemChange }) {
  const { can } = useAuth()
  const navigate = useNavigate()
  const canWrite = can('stocks.maintenance', 'write')
  const [parts, setParts] = useState(null)
  const [search, setSearch] = useState('')
  const [editor, setForm] = useState(null)
  const form = editor?.part?.id === selectedId ? editor : null
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    sparePartsRequest(stockPartsPath, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setParts(data)
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [revision])

  const selectedPart = parts?.find(part => part.id === selectedId)
  useEffect(() => {
    if (selectedPart) onSelectedItemChange({ id: selectedPart.id, name: selectedPart.name, area: 'maintenance' })
  }, [selectedPart, onSelectedItemChange])

  function openForm(mode, part) {
    if (part?.id !== selectedId) navigate(stockPath('maintenance', part?.id))
    setError('')
    setNotice('')
    setForm({ mode, part })
  }

  async function save(event) {
    event.preventDefault()
    if (!canWrite || saving) return
    const fields = new FormData(event.currentTarget)
    const entry = {
      source: fields.get('source'),
      condition: fields.get('condition'),
      quantity: Number(fields.get('quantity')),
    }
    const details = Object.fromEntries(['name', 'reference', 'category'].map(key => [key, fields.get(key)]))
    setSaving(true)
    setError('')
    try {
      const path = form.part ? `${stockPartsPath}/${form.part.id}` : stockPartsPath
      const request = {
        create: [path, { method: 'POST', body: { ...details, initial_stock: entry } }],
        edit: [path, { method: 'PUT', body: details }],
        entry: [`${path}/entries`, { method: 'POST', body: entry }],
      }[form.mode]
      const saved = await sparePartsRequest(...request)
      setParts(current => [...current.filter(part => part.id !== saved.id), saved]
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')))
      if (saved.id !== selectedId) navigate(stockPath('maintenance', saved.id))
      setForm(null)
      setNotice(form.mode === 'entry' ? 'Entrée enregistrée.' : 'Fiche enregistrée.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const term = search.trim().toLocaleLowerCase('fr')
  const shown = selectedId ? (selectedPart ? [selectedPart] : []) : parts?.filter(part => [
    part.name, part.reference, part.category,
    ...part.balances.map(balance => balance.source),
  ].join(' ').toLocaleLowerCase('fr').includes(term))

  return <section aria-label="Catalogue des pièces détachées">
    <div className="stocks-actions">
      <span className="stock-count">{parts ? `${parts.length} référence(s)` : ''}</span>
      <label className="stock-search">
        <span className="stock-sr-only">Rechercher une pièce</span>
        <input className="form-control" type="search" placeholder="Pièce, référence, catégorie, source…"
          value={search} onChange={event => setSearch(event.target.value)} />
      </label>
      {canWrite && <button className="primary-cta stock-add-button" disabled={!parts || saving}
        onClick={() => openForm('create')} type="button"><Plus size={16} /> Ajouter une pièce</button>}
    </div>
    {error && <div className="stock-error" role="alert">{error}
      {!parts && <button className="text-button" type="button" onClick={() => { setError(''); setRevision(value => value + 1) }}>Réessayer</button>}
    </div>}
    <p className="stock-message" role="status">{notice}</p>
    <div className="spare-catalog">
      {form && <section className="stock-editor">
        <div className="stock-section-title"><h2>{{
          create: 'Nouvelle pièce', edit: 'Modifier la pièce', entry: 'Enregistrer une entrée',
        }[form.mode]}</h2></div>
        <form key={`${form.mode}-${form.part?.id ?? 'new'}`} onSubmit={save}>
          <fieldset disabled={saving}>
            {form.mode !== 'entry' && <>
              <label>Nom<input className="form-control" name="name" defaultValue={form.part?.name} maxLength={150} required /></label>
              <label>Catégorie<input className="form-control" name="category" defaultValue={form.part?.category} maxLength={150} required /></label>
              <label>Référence<input className="form-control" name="reference" defaultValue={form.part?.reference} maxLength={150} /></label>
            </>}
            {form.mode === 'entry' && <p className="stock-form-help">{partLabel(form.part)}</p>}
            {form.mode !== 'edit' && <StockFields initial={form.mode === 'create'} />}
            <div className="stock-form-actions">
              <button className="primary-cta stock-add-button" type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
              <button className="text-button" type="button" onClick={() => { setForm(null); setError('') }}>Annuler</button>
            </div>
          </fieldset>
        </form>
      </section>}
      {!parts && !error && <p role="status">Chargement des pièces…</p>}
      {parts && shown.length === 0 && <p className="stock-empty">{selectedId ? 'Pièce introuvable.' : parts.length ? 'Aucune pièce ne correspond à cette recherche.' : 'Aucune pièce dans le catalogue.'}</p>}
      {shown?.length > 0 && <div className="stock-table-wrap">
        <table className="stock-table">
          <thead><tr><th scope="col">Pièce</th><th scope="col">Catégorie</th><th scope="col">Stock par état et source</th>
            {canWrite && <th scope="col">Actions</th>}</tr></thead>
          <tbody>{shown.map(part => <tr key={part.id}>
            <th scope="row">{selectedId ? part.name : <Link to={stockPath('maintenance', part.id)}>{part.name}</Link>}
              {part.reference && <small>{part.reference}</small>}</th>
            <td>{part.category}</td>
            <td><ul className="spare-stock-balances">{part.balances.map(balance =>
              <li key={balance.id}><strong>{balance.quantity}</strong> · {partConditions[balance.condition]} · {balance.source}</li>)}</ul></td>
            {canWrite && <td><div className="stock-row-actions">
              <button className="text-button" type="button" disabled={saving} onClick={() => openForm('edit', part)}>Modifier</button>
              <button className="text-button" type="button" disabled={saving} onClick={() => openForm('entry', part)}>Entrée de stock</button>
            </div></td>}
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  </section>
}
