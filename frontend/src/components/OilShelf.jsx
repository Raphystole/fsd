import { useId, useRef, useState } from 'react'
import { ArrowLeftRight, Droplets } from 'lucide-react'
import OilVessel from './OilVessel'

const number = value => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 3 })

export default function OilShelf({ oils, visible, selectedId, canWrite, canReorder, disabled, reordering, onSelect, onSwap }) {
  const [reorderMode, setReorderMode] = useState(false)
  const [pickedId, setPickedId] = useState(null)
  const [dropId, setDropId] = useState(null)
  const [draggedId, setDraggedId] = useState(null)
  const dragged = useRef(null)
  const blockClickUntil = useRef(0)
  const hintId = useId()
  const modeActive = reorderMode && canReorder
  const picked = oils.find(oil => oil.id === pickedId)

  function endDrag(event) {
    dragged.current = null
    setDraggedId(null)
    setDropId(null)
    blockClickUntil.current = event.timeStamp + 250
  }

  async function swap(firstId, secondId) {
    if (!canReorder || firstId === secondId) return
    setPickedId(null)
    await onSwap(firstId, secondId)
  }

  function select(event, oil) {
    if (event.timeStamp < blockClickUntil.current) return
    if (modeActive) {
      if (pickedId === oil.id) setPickedId(null)
      else if (pickedId) void swap(pickedId, oil.id)
      else setPickedId(oil.id)
      return
    }
    setReorderMode(false)
    setPickedId(null)
    onSelect(oil)
  }

  function startDrag(event, oil) {
    if (!canReorder) { event.preventDefault(); return }
    dragged.current = oil.id
    blockClickUntil.current = Infinity
    setDraggedId(oil.id)
    setPickedId(null)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', oil.id)
  }

  function dragOver(event, oil) {
    if (!canReorder || !dragged.current || dragged.current === oil.id) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setDropId(oil.id)
  }

  function drop(event, oil) {
    if (!canReorder || !dragged.current) return
    event.preventDefault()
    const firstId = dragged.current
    endDrag(event)
    void swap(firstId, oil.id)
  }

  return <div className="oil-shelf-container" onKeyDown={event => {
    if (event.key === 'Escape' && reorderMode) { setReorderMode(false); setPickedId(null) }
  }}>
    {canWrite && oils.length > 1 && <div className="oil-order-toolbar">
      <button type="button" className="outline-button oil-order-toggle" disabled={!canReorder} aria-pressed={reorderMode} aria-describedby={hintId} onClick={() => { setReorderMode(value => !value); setPickedId(null) }}><ArrowLeftRight size={14}/>{reorderMode ? 'Terminer' : 'Réorganiser'}</button>
      <p id={hintId} className={reorderMode || reordering ? 'oil-order-hint' : 'stock-sr-only'} role="status">{reordering ? 'Enregistrement de l’ordre…' : reorderMode ? picked ? `${picked.name} : choisissez le bidon avec lequel échanger sa place.` : 'Choisissez deux bidons pour échanger leurs places. Échap pour terminer.' : 'Glissez un bidon sur un autre pour échanger leurs places, ou utilisez le bouton Réorganiser.'}</p>
    </div>}
    <div className="oil-shelf-scroll" role="region" aria-label="Bidons d’huile" tabIndex="0"><div className="oil-shelf" aria-busy={reordering}>
      {visible.map(oil => <button type="button" className={`oil-shelf-item ${selectedId === oil.id ? 'selected' : ''} ${modeActive && pickedId === oil.id ? 'oil-order-picked' : ''} ${dropId === oil.id ? 'oil-order-target' : ''} ${draggedId === oil.id ? 'oil-order-dragged' : ''}`} key={oil.id} disabled={disabled} draggable={canReorder} aria-pressed={modeActive ? pickedId === oil.id : selectedId === oil.id} aria-controls={modeActive ? undefined : 'oil-selected-detail'} aria-describedby={modeActive ? hintId : undefined} aria-label={`${oil.name}, ${number(oil.quantity)} litres${oil.capacity ? ` sur ${number(oil.capacity)}` : ''}. ${modeActive ? pickedId === oil.id ? 'Bidon choisi. Cliquez à nouveau pour annuler.' : picked ? `Échanger avec ${picked.name}.` : 'Choisir ce bidon pour échanger sa place.' : 'Afficher les actions.'}`} onClick={event => select(event, oil)} onDragStart={event => startDrag(event, oil)} onDragOver={event => dragOver(event, oil)} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropId(null) }} onDrop={event => drop(event, oil)} onDragEnd={endDrag}>
        <span className="oil-vessel-stage">{oil.capacity ? <OilVessel quantity={oil.quantity} capacity={Number(oil.capacity)} minimum={Number(oil.minimum ?? 0)} name={oil.name}/> : <span className="oil-capacity-missing"><Droplets size={32}/><strong>{oil.name}</strong><span>Capacité à renseigner</span></span>}</span>
        <span className="oil-shelf-level"><strong>{number(oil.quantity)} <small>L</small></strong><span>{oil.capacity ? `${number(oil.capacity)} L · ${Math.round(Number(oil.quantity) / Number(oil.capacity) * 100)} %` : 'disponibles'}</span></span>
      </button>)}
    </div></div>
  </div>
}
