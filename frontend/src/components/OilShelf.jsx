import { useEffect, useId, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Droplets } from 'lucide-react'
import OilVessel from './OilVessel'
import { moveOil, oilPositions } from '../data/oilOrder'

const number = value => Number(value).toLocaleString('fr-FR', { maximumFractionDigits: 3 })
const returnDuration = 200

export default function OilShelf({ visible, selectedId, canReorder, disabled, reordering, onSelect, onReorder }) {
  const [preview, setPreview] = useState(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const dragged = useRef(null)
  const viewport = useRef(null)
  const shelf = useRef(null)
  const items = useRef(new Map())
  const returnTimer = useRef(null)
  const blockClickUntil = useRef(0)
  const hintId = useId()
  const viewportId = useId()
  useEffect(() => () => window.clearTimeout(returnTimer.current), [])

  useEffect(() => {
    const scroller = viewport.current
    function updateScrollControls() {
      setCanScrollLeft(scroller.scrollLeft > 1)
      setCanScrollRight(scroller.scrollWidth - scroller.clientWidth - scroller.scrollLeft > 1)
    }

    const observer = new ResizeObserver(updateScrollControls)
    observer.observe(scroller)
    observer.observe(shelf.current)
    scroller.addEventListener('scroll', updateScrollControls, { passive: true })
    return () => {
      observer.disconnect()
      scroller.removeEventListener('scroll', updateScrollControls)
    }
  }, [])

  function scrollShelf(direction) {
    const scroller = viewport.current
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scroller.scrollBy({ left: direction * scroller.clientWidth * 0.8, behavior: reducedMotion ? 'instant' : 'smooth' })
  }

  function returnToStart(session) {
    setPreview({ ...session, order: session.original, phase: 'returning' })
    window.clearTimeout(returnTimer.current)
    returnTimer.current = window.setTimeout(() => setPreview(null), returnDuration)
  }

  function endDrag(event) {
    const session = dragged.current
    dragged.current = null
    blockClickUntil.current = event.timeStamp + 250
    if (session) returnToStart(session)
  }

  function startDrag(event, oil) {
    if (!canReorder || preview) { event.preventDefault(); return }
    const origin = shelf.current.getBoundingClientRect().left
    const layout = visible.map(item => [item.id, items.current.get(item.id).getBoundingClientRect()])
    const original = visible.map(item => item.id)
    const session = {
      id: oil.id, items: visible, original, order: original, phase: 'dragging',
      lefts: new Map(layout.map(([id, box]) => [id, box.left - origin])),
      widths: new Map(layout.map(([id, box]) => [id, box.width])),
      gap: Number.parseFloat(getComputedStyle(shelf.current).columnGap) || 0,
      start: layout[0][1].left - origin,
    }
    dragged.current = session
    blockClickUntil.current = Infinity
    setPreview(session)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', oil.id)
  }

  function previewAtPointer(event) {
    const session = dragged.current
    if (!canReorder || !session) return null
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const x = event.clientX - shelf.current.getBoundingClientRect().left
    const positions = oilPositions(session.order, session.widths, session.gap, session.start)
    const others = session.order.filter(id => id !== session.id)
    const before = others.findIndex(id => x < positions.get(id) + session.widths.get(id) / 2)
    const order = moveOil(session.order, session.id, before < 0 ? others.length : before)
    if (order === session.order) return session
    const next = { ...session, order }
    dragged.current = next
    setPreview(next)
    return next
  }

  async function drop(event) {
    const session = previewAtPointer(event)
    if (!session) return
    dragged.current = null
    blockClickUntil.current = event.timeStamp + 250
    if (session.order.every((id, index) => id === session.original[index])) { setPreview(null); return }
    // Keep the measured layout until the parent has committed its new order.
    setPreview({ ...session, phase: 'settling' })
    let saved
    try { saved = await onReorder(session.order) !== false }
    catch { saved = false }
    if (saved) setPreview(null)
    else returnToStart(session)
  }

  function moveWithKeyboard(event, oil) {
    if (!canReorder || preview || !event.altKey || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    const ids = visible.map(item => item.id)
    const index = ids.indexOf(oil.id)
    const order = moveOil(ids, oil.id, index + (event.key === 'ArrowLeft' ? -1 : 1))
    if (order !== ids) void onReorder(order)
  }

  const displayed = preview?.items ?? visible
  const positions = preview ? oilPositions(preview.order, preview.widths, preview.gap, preview.start) : null
  return <div className="oil-shelf-container">
    <p id={hintId} className="stock-sr-only">Glissez un bidon à la position souhaitée. Les autres se décalent pour lui laisser la place. Au clavier, utilisez Alt et les flèches gauche ou droite.</p>
    <div id={viewportId} ref={viewport} className="oil-shelf-scroll" role="region" aria-label="Bidons d’huile" tabIndex="0" onDragOver={previewAtPointer} onDrop={drop}><div ref={shelf} className={`oil-shelf${preview ? ' is-previewing' : ''}`} aria-busy={reordering}>
      {displayed.map(oil => <button type="button" ref={node => { if (node) items.current.set(oil.id, node); else items.current.delete(oil.id) }} style={preview ? { transform: `translate3d(${positions.get(oil.id) - preview.lefts.get(oil.id)}px, 0, 0)` } : undefined} className={`oil-shelf-item ${selectedId === oil.id ? 'selected' : ''} ${preview?.phase === 'dragging' && preview.id === oil.id ? 'oil-order-dragged' : ''}`} key={oil.id} disabled={disabled} draggable={canReorder && (!preview || preview.phase === 'dragging')} aria-pressed={selectedId === oil.id} aria-controls="oil-selected-detail" aria-describedby={canReorder ? hintId : undefined} aria-label={`${oil.name}, ${number(oil.quantity)} litres${oil.capacity ? ` sur ${number(oil.capacity)}` : ''}. Afficher les actions.`} onClick={event => { if (event.timeStamp >= blockClickUntil.current) onSelect(oil) }} onKeyDown={event => moveWithKeyboard(event, oil)} onDragStart={event => startDrag(event, oil)} onDragEnd={endDrag}>
        <span className="oil-vessel-stage">{oil.capacity ? <OilVessel quantity={oil.quantity} capacity={Number(oil.capacity)} minimum={Number(oil.minimum ?? 0)} name={oil.name}/> : <span className="oil-capacity-missing"><Droplets size={32}/><strong>{oil.name}</strong><span>Capacité à renseigner</span></span>}</span>
        <span className="oil-shelf-level"><strong>{number(oil.quantity)} <small>L</small></strong><span>{oil.capacity ? `${number(oil.capacity)} L · ${Math.round(Number(oil.quantity) / Number(oil.capacity) * 100)} %` : 'disponibles'}</span></span>
      </button>)}
    </div></div>
    {(canScrollLeft || canScrollRight) && <div className="oil-shelf-navigation">
      <button type="button" className="icon-button" disabled={!canScrollLeft}
        aria-label="Faire défiler les bidons vers la gauche" aria-controls={viewportId} onClick={() => scrollShelf(-1)}>
        <ChevronLeft size={16} aria-hidden="true"/>
      </button>
      <button type="button" className="icon-button" disabled={!canScrollRight}
        aria-label="Faire défiler les bidons vers la droite" aria-controls={viewportId} onClick={() => scrollShelf(1)}>
        <ChevronRight size={16} aria-hidden="true"/>
      </button>
    </div>}
  </div>
}
