import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import './SearchableSelect.css'

function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr')
}

export default function SearchableSelect({ label, options, value, onChange, placeholder, disabled, help }) {
  const id = useId()
  const inputRef = useRef(null)
  const listRef = useRef(null)
  const [query, setQuery] = useState(null)
  const [activeIndex, setActiveIndex] = useState(-1)
  const open = query !== null && !disabled
  const selected = options.find(option => option.value === value)
  const terms = open ? normalize(query).trim().split(/\s+/).filter(Boolean) : []
  const matches = terms.length ? options.filter(option => {
    const labelText = normalize(option.label)
    return terms.every(term => labelText.includes(term))
  }) : options
  const activeOption = open ? matches[activeIndex] : undefined
  const listId = `${id}-options`
  const optionId = index => `${listId}-${index}`

  useEffect(() => {
    const list = listRef.current
    const option = list?.children[activeIndex]
    if (!open || !option) return
    const bounds = option.getBoundingClientRect()
    const viewport = list.getBoundingClientRect()
    if (bounds.top < viewport.top) list.scrollTop += bounds.top - viewport.top
    else if (bounds.bottom > viewport.bottom) list.scrollTop += bounds.bottom - viewport.bottom
  }, [open, activeIndex, query])

  useEffect(() => {
    const input = inputRef.current
    if (!open && input === document.activeElement) input.select()
  }, [open])

  function openList() {
    setQuery('')
    setActiveIndex(-1)
  }

  function closeList() {
    setQuery(null)
    setActiveIndex(-1)
  }

  function select(option) {
    onChange(option.value)
    inputRef.current?.focus()
    closeList()
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing) return

    if (event.key === 'Escape' && open) {
      event.preventDefault()
      closeList()
    } else if (event.key === 'Enter' && open) {
      event.preventDefault()
      if (activeOption) select(activeOption)
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) setQuery('')
      if (!matches.length) return
      if (event.key === 'ArrowDown') {
        setActiveIndex(Math.min(activeIndex + 1, matches.length - 1))
      } else {
        setActiveIndex(activeIndex < 0 ? matches.length - 1 : Math.max(0, activeIndex - 1))
      }
    }
  }

  return (
    <div className="searchable-select-field">
      <label htmlFor={id}>{label}</label>
      <div className="searchable-select" onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) closeList()
      }}>
        <input
          ref={inputRef}
          id={id}
          className="form-control searchable-select-input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={activeOption ? optionId(activeIndex) : undefined}
          aria-describedby={help ? `${id}-help` : undefined}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          value={open ? query : selected?.label ?? ''}
          placeholder={placeholder}
          onFocus={openList}
          onClick={() => { if (!open) openList() }}
          onChange={event => {
            setQuery(event.target.value)
            setActiveIndex(0)
            if (listRef.current) listRef.current.scrollTop = 0
          }}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="searchable-select-toggle"
          tabIndex={-1}
          disabled={disabled}
          aria-label={`${open ? 'Masquer' : 'Afficher'} les choix · ${label}`}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            if (open) closeList()
            else {
              inputRef.current?.focus()
              openList()
            }
          }}
        >
          <ChevronDown size={15} aria-hidden="true" />
        </button>
        {open && (
          <div className="searchable-select-menu">
            <ul id={listId} ref={listRef} className="searchable-select-options" role="listbox" aria-label={label}>
              {matches.map((option, index) => (
                <li
                  key={option.value}
                  id={optionId(index)}
                  role="option"
                  aria-selected={option.value === value}
                  className={`searchable-select-option${index === activeIndex ? ' is-active' : ''}`}
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => select(option)}
                >
                  <span>{option.label}</span>
                  {option.value === value && <Check size={14} aria-hidden="true" />}
                </li>
              ))}
            </ul>
            {!matches.length && <p className="searchable-select-empty" role="status">Aucun résultat.</p>}
          </div>
        )}
      </div>
      {help && <small id={`${id}-help`}>{help}</small>}
    </div>
  )
}
