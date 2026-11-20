import { useEffect, useRef } from 'react'

export default function EquipmentDialog({ children, labelledBy, onClose, disabled = false, position = false }) {
  const dialogRef = useRef(null)
  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const first = dialogRef.current?.querySelector('input:not(:disabled):not([readonly])') ?? dialogRef.current?.querySelector('button:not(:disabled)')
    first?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [])
  function handleKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!disabled) onClose()
      return
    }
    if (event.key !== 'Tab') return
    const controls = [...dialogRef.current.querySelectorAll('button:not(:disabled), input:not(:disabled):not([readonly]), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]:not([aria-disabled="true"])')]
    if (!controls.length) { event.preventDefault(); return }
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }
  return <div className="equipment-editor-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !disabled) onClose() }}>
    <div ref={dialogRef} className={`equipment-editor-dialog ${position ? 'equipment-position-dialog' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-busy={disabled} onKeyDown={handleKey}>
      {children}
    </div>
  </div>
}
