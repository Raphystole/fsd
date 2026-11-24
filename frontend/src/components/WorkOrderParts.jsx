import { useEffect, useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { MAX_PART_QUANTITY, partConditions, partLabel, sparePartsRequest } from '../data/spareParts'
import SearchableSelect from './SearchableSelect'
import '../pages/SpareParts.css'

export default function WorkOrderParts({ order }) {
  const titleId = useId()
  const { can } = useAuth()
  const cancelled = order.status === 'annule'
  const canPlan = can('interventions', 'write') && !cancelled
  const canIssue = canPlan && can('stocks.spare_parts_issue', 'write')
  const path = `/api/work-orders/${order.id}/spare-parts`
  const [lines, setLines] = useState(null)
  const [catalog, setCatalog] = useState(null)
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [working, setWorking] = useState(false)
  const [revision, setRevision] = useState(0)
  const adding = form?.mode === 'add'

  useEffect(() => {
    const controller = new AbortController()
    sparePartsRequest(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setLines(data)
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [path, revision])

  useEffect(() => {
    if (!adding) return
    const controller = new AbortController()
    sparePartsRequest('/api/work-orders/spare-part-options', { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setCatalog(data)
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [adding])

  function start(mode, line) {
    setError('')
    setNotice('')
    if (mode === 'add') setCatalog(null)
    const quantity = mode === 'issue'
      ? Math.min(line.quantity - line.issued_quantity, line.balance.quantity)
      : line?.quantity ?? 1
    setForm({ mode, balanceId: line?.balance.id ?? '', quantity: String(quantity) })
  }

  async function mutate(url, options, message) {
    setWorking(true)
    setError('')
    setNotice('')
    try {
      await sparePartsRequest(url, options)
      setForm(null)
      setNotice(message)
    } catch (err) {
      setError(err.message)
    } finally {
      setRevision(value => value + 1)
      setWorking(false)
    }
  }

  function submit(event) {
    event.preventDefault()
    if (!canPlan || !form.balanceId || working) return
    const quantity = Number(form.quantity)
    const linePath = `${path}/${form.balanceId}`
    if (form.mode === 'issue') {
      if (!canIssue || !selectedLine) return
      mutate(`${linePath}/issue`, {
        method: 'POST', body: { quantity, expected_issued_quantity: selectedLine.issued_quantity },
      }, 'Sortie de stock enregistrée.')
    } else {
      mutate(linePath, { method: 'PUT', body: { quantity } }, 'Liste de pièces enregistrée.')
    }
  }

  const selectedLine = lines?.find(line => line.balance.id === form?.balanceId)
  const choices = catalog?.flatMap(part => part.balances
    .filter(balance => !lines?.some(line => line.balance.id === balance.id))
    .map(balance => ({
      value: balance.id,
      label: `${partLabel(part)} · ${part.category} · ${partConditions[balance.condition]} · ${balance.source} · ${balance.quantity} en stock`,
    }))) ?? []
  const issuing = form?.mode === 'issue'
  const maximum = issuing && selectedLine
    ? Math.min(selectedLine.quantity - selectedLine.issued_quantity, selectedLine.balance.quantity)
    : MAX_PART_QUANTITY
  const minimum = form?.mode === 'edit' ? Math.max(1, selectedLine?.issued_quantity ?? 0) : 1

  return <section className="ot-spare-parts" aria-labelledby={titleId}>
    <h4 id={titleId}>Pièces à sortir</h4>
    {cancelled && <p className="ot-muted">OT annulé · Sorties clôturées.</p>}
    {error && <div className="ot-message ot-error" role="alert">{error}
      {!lines && <button type="button" onClick={() => { setError(''); setRevision(value => value + 1) }}>Réessayer</button>}
    </div>}
    {notice && <p className="ot-message ot-success" role="status">{notice}</p>}
    {!lines && !error && <p className="ot-muted" role="status">Chargement des pièces…</p>}
    {lines?.length === 0 && <p className="ot-muted">Aucune pièce prévue.</p>}
    <ul className="ot-spare-lines">{lines?.map(line => {
      const remaining = line.quantity - line.issued_quantity
      const missing = cancelled ? 0 : Math.max(0, remaining - line.balance.quantity)
      return <li key={line.balance.id}>
        <strong>{partLabel(line)}</strong>
        <p>{partConditions[line.balance.condition]} · {line.balance.source}</p>
        <p>Prévu {line.quantity} · Sorti {line.issued_quantity}{!cancelled && <> · <strong>{remaining} à sortir</strong></>}</p>
        <p className={missing ? 'spare-shortage' : undefined}>
          {line.balance.quantity} en stock{missing > 0 ? ` · Manque ${missing}` : ''}
        </p>
        {canPlan && !form && <div className="ot-spare-actions">
          {canIssue && remaining > 0 && <button className="ot-button" type="button"
            disabled={working || line.balance.quantity === 0} onClick={() => start('issue', line)}>Enregistrer une sortie</button>}
          <button className="text-button" type="button" disabled={working} onClick={() => start('edit', line)}>Modifier</button>
          {line.issued_quantity === 0 && <button className="text-button" type="button" disabled={working}
            onClick={() => mutate(`${path}/${line.balance.id}`, { method: 'DELETE' }, 'Pièce retirée de la liste.')}>Retirer</button>}
        </div>}
      </li>
    })}</ul>
    {canPlan && !form && <div className="ot-spare-actions">
      <button className="ot-button" type="button" disabled={!lines || working}
        onClick={() => start('add')}><Plus size={15} /> Prévoir une pièce</button>
    </div>}
    {canPlan && form && <form className="ot-spare-form" onSubmit={submit}>
      {adding && choices.length > 0 && <SearchableSelect
        label="Pièce, état et source" options={choices} value={form.balanceId} placeholder="Rechercher une pièce…"
        onChange={balanceId => setForm({ ...form, balanceId })} disabled={working}
      />}
      {adding && catalog && choices.length === 0 && <p className="ot-muted">Aucune autre ligne de stock à ajouter.</p>}
      {adding && !catalog && !error && <p role="status">Chargement du catalogue…</p>}
      {!adding && selectedLine && <strong>{partLabel(selectedLine)} · {partConditions[selectedLine.balance.condition]} · {selectedLine.balance.source}</strong>}
      {form.balanceId && <label>{issuing ? 'Quantité réellement sortie' : 'Quantité prévue'}
        <input className="form-control" type="number" min={minimum} max={maximum} step="1" required
          disabled={working} value={form.quantity} onChange={event => setForm({ ...form, quantity: event.target.value })} />
      </label>}
      {issuing && <p className="ot-muted">La confirmation déduira la quantité saisie du stock.</p>}
      {adding && form.balanceId && <p className="ot-muted">La quantité prévue est ajoutée à la liste de l’OT.</p>}
      <div className="ot-spare-actions">
        <button className="ot-button ot-button-primary" type="submit"
          disabled={working || !form.balanceId || (issuing && (!selectedLine || maximum < 1))}>
          {issuing ? 'Confirmer la sortie' : 'Enregistrer la quantité prévue'}
        </button>
        <button className="text-button" type="button" disabled={working} onClick={() => { setForm(null); setError('') }}>Annuler</button>
      </div>
    </form>}
  </section>
}
