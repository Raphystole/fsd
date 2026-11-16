import { useEffect, useId, useState } from 'react'
import { Wrench, X } from 'lucide-react'
import './Conveyor.css'

const initialParts = [
  { id: 'tail', name: 'Tambour de pied', life: 85, last: '2026-10-12', next: '2026-12-12', note: 'Roulements graissés. Contrôler la tension au prochain passage.' },
  { id: 'belt', name: 'Bande transporteuse', life: 42, last: '2026-10-20', next: '2026-11-12', note: 'Usure des rives et jonction à surveiller. Prévoir un contrôle visuel.' },
  { id: 'head', name: 'Tambour de tête', life: 72, last: '2026-10-15', next: '2026-11-15', note: 'Garnissage correct. Vérifier l’alignement et les paliers.' },
  { id: 'rollers', name: 'Rouleaux porteurs et de retour', life: 28, last: '2026-09-18', next: '2026-10-30', note: 'Bruit sur deux rouleaux porteurs. Contrôle et remplacement à prévoir.' },
  { id: 'drive', name: 'Motoréducteur', life: 91, last: '2026-10-05', next: '2027-01-05', note: 'Niveau d’huile contrôlé. Aucun échauffement relevé.' },
]
const storageKey = 'fsd-conveyor-cv01-v1'
const equipmentCode = '1SB105'
const subcomponentNames = { motor: 'Moteur', reducer: 'Réducteur' }
const status = life => life <= 30 ? { label: 'À traiter', color: '#c44638' } : life <= 60 ? { label: 'À surveiller', color: '#ab6b0a' } : { label: 'Bon état', color: '#208062' }
const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR') : 'Non renseignée'
async function equipmentApi(path, method = 'GET', body) {
  const response = await fetch('/api/equipments' + path, { method, headers: { 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    const failure = new Error(typeof error?.detail === 'string' ? error.detail : 'Le service des équipements est indisponible.')
    failure.status = response.status
    throw failure
  }
  return response.json()
}
const fromEquipment = equipment => equipment.components.map(component => ({
  id: component.code,
  parentCode: component.parent_code,
  name: component.name,
  life: component.life === null ? null : Number(component.life),
  last: component.last ?? '',
  next: component.next ?? '',
  note: component.note ?? '',
}))
function saveLegacyCache(components) {
  const roots = components.filter(component => !component.parentCode)
  const legacy = initialParts.map(initial => ({ ...initial, ...roots.find(component => component.id === initial.id), id: initial.id, name: initial.name }))
  try { localStorage.setItem(storageKey, JSON.stringify(legacy)) } catch { /* The database remains the source of truth. */ }
}
function readParts() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved) && saved.length === initialParts.length && initialParts.every(p => saved.some(s => s.id === p.id && Number.isFinite(s.life) && s.life >= 0 && s.life <= 100 && ['last', 'next', 'note'].every(k => typeof s[k] === 'string')))) return initialParts.map(p => ({ ...p, ...saved.find(s => s.id === p.id), name: p.name }))
  } catch { /* Use demo data when storage is unavailable. */ }
  return initialParts
}

export default function Conveyor() {
  const rollerClipId = useId()
  const [parts, setParts] = useState(readParts)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState('belt')
  const [editing, setEditing] = useState(false)
  const [editingComponent, setEditingComponent] = useState(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const part = parts.find(p => p.id === selected)
  const [detailOpen, setDetailOpen] = useState(false)
  const choose = id => { setSelected(id); setEditing(false); setEditingComponent(null); setMessage(''); setDetailOpen(true) }
  useEffect(() => {
    let active = true
    async function loadEquipment() {
      setLoading(true)
      setLoadError('')
      try {
        let equipment
        try {
          equipment = await equipmentApi('/' + equipmentCode)
        } catch (error) {
          if (error.status !== 404) throw error
          const legacy = readParts()
          try {
            equipment = await equipmentApi('', 'POST', {
              code: equipmentCode,
              name: 'Tapis 1SB105',
              components: legacy.map((component, sort_order) => ({
                code: component.id,
                name: component.name,
                life: component.life,
                last: component.last || null,
                next: component.next || null,
                note: component.note || '',
                sort_order,
              })),
            })
          } catch (createError) {
            if (createError.status !== 409) throw createError
            equipment = await equipmentApi('/' + equipmentCode)
          }
        }
        if (active) {
          const loaded = fromEquipment(equipment)
          setParts(loaded)
          saveLegacyCache(loaded)
        }
      } catch (error) {
        if (active) {
          setParts(readParts())
          setLoadError(error.message + ' Les données locales sont affichées.')
        }
      } finally { if (active) setLoading(false) }
    }
    loadEquipment()
    return () => { active = false }
  }, [])
  const overdue = p => p.next && p.next < new Date().toLocaleDateString('sv-SE')
  async function save(event) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    const code = editingComponent ?? selected
    const current = parts.find(component => component.id === code)
    const isSubcomponent = Boolean(editingComponent)
    const fields = {
      name: isSubcomponent ? String(form.get('name')).trim() : current.name,
      parent_code: isSubcomponent ? 'drive' : null,
      life: Number(form.get('life')),
      last: form.get('last') || null,
      next: form.get('next') || null,
      note: String(form.get('note') || '').trim(),
      sort_order: isSubcomponent ? (code === 'motor' ? 0 : 1) : initialParts.findIndex(item => item.id === code),
    }
    setSaving(true)
    setMessage('')
    try {
      const equipment = await equipmentApi('/' + equipmentCode + '/components/' + encodeURIComponent(code), 'PUT', fields)
      const updated = fromEquipment(equipment)
      setParts(updated)
      saveLegacyCache(updated)
      setMessage('Fiche enregistrée dans la base des équipements.')
      setEditing(false)
      setEditingComponent(null)
    } catch (error) {
      setMessage('Enregistrement impossible : ' + error.message)
    } finally { setSaving(false) }
  }
  const color = id => status(parts.find(p => p.id === id).life).color
  const interactive = id => ({ role: 'button', tabIndex: 0, 'aria-label': `${parts.find(p => p.id === id).name}, niveau de vie ${parts.find(p => p.id === id).life} %`, 'aria-pressed': detailOpen && selected === id, 'aria-controls': 'conveyor-detail', onClick: () => choose(id), onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(id) } }, className: `cv-part ${detailOpen && selected === id ? 'selected' : ''}` })
  // Isometric projection: both horizontal axes are 30° from the screen horizontal.
  const project = (u, v, z) => [310 + (u - v) * Math.sqrt(3) / 2, 155 + (u + v) / 2 - z]
  const polygon = vertices => vertices.map(vertex => project(...vertex).join(',')).join(' ')
  const rollerStations = [110,190,270,350]
  // The trough opens between the outermost supporting rollers and each flat drum.
  const trough = u => {
    const t = Math.max(0, Math.min(1, u / rollerStations[0], (460 - u) / (460 - rollerStations.at(-1))))
    const easing = .12
    if (t < easing) return t * t / (2 * easing * (1 - easing))
    if (t > 1 - easing) return 1 - (1 - t) ** 2 / (2 * easing * (1 - easing))
    return (t - easing / 2) / (1 - easing)
  }
  const drumCenterHeight = 69
  const drumFaceRadius = 19
  const beltThickness = 3
  const drumRadius = drumFaceRadius + beltThickness + .5
  const rollerRadius = 9.75
  const rollerHighlightOffset = rollerRadius / 3
  const beltHeight = (u, v) => {
    const wing = Math.max(0, Math.abs(v - 60) - 24)
    const bend = wing < 6 ? wing * wing / 12 : wing - 3
    const transition = trough(u)
    return drumCenterHeight + drumRadius + (12 + .8 * bend) * transition
  }
  const beltStations = Array.from({ length: 93 }, (_, i) => i * 5)
  const rollerCenter = (u, v) => [u, v, beltHeight(u, v) - rollerRadius - beltThickness]
  // A single ribbon runs from the lower return, over both drums and across the trough.
  const drumArc = (u, direction, v, radius = drumRadius) => Array.from({ length: 25 }, (_, i) => {
    const angle = Math.PI * i / 24
    return [u + direction * radius * Math.sin(angle), v, drumCenterHeight + radius * Math.cos(angle)]
  })
  const beltProfile = (v, inset = 0) => [
    ...drumArc(0, -1, v, drumRadius - inset).toReversed(),
    ...beltStations.slice(1, -1).map(u => [u, v, beltHeight(u, v) - inset]),
    ...drumArc(460, 1, v, drumRadius - inset),
  ]
  const drumFace = (u, v, radius) => polygon(Array.from({ length: 48 }, (_, i) => {
    const angle = 2 * Math.PI * i / 48
    return [u + radius * Math.sin(angle), v, drumCenterHeight + radius * Math.cos(angle)]
  }))
  const prism = (u, v, z, length, width, height, key) => <g key={key}>
    <polygon points={polygon([[u,v,z+height],[u+length,v,z+height],[u+length,v+width,z+height],[u,v+width,z+height]])} fill="#eceeeb"/>
    <polygon points={polygon([[u,v+width,z],[u+length,v+width,z],[u+length,v+width,z+height],[u,v+width,z+height]])} fill="#d9ddda"/>
    <polygon points={polygon([[u+length,v,z],[u+length,v+width,z],[u+length,v+width,z+height],[u+length,v,z+height]])} fill="#c5ccc8"/>
  </g>
  // The motor follows the drum's transverse axis, using the same projection as the frame.
  const motorPoint = (v, radius, angle) => [460 + radius * Math.cos(angle), v, 65 + radius * Math.sin(angle)]
  const motorRing = (v, radius) => Array.from({ length: 48 }, (_, i) => motorPoint(v, radius, i * Math.PI / 24))
  const motorArc = (v, radius) => Array.from({ length: 17 }, (_, i) => motorPoint(v, radius, -Math.PI / 4 + i * Math.PI / 16))
  const motorCylinder = (start, end, radius, endRadius, key) => <g key={key}>
    {Array.from({ length: 16 }, (_, i) => {
      const a = -Math.PI / 4 + i * Math.PI / 16
      const b = a + Math.PI / 16
      const shade = 183 + Math.round(28 * Math.sin((a + b) / 2))
      return <polygon key={i} points={polygon([motorPoint(start, radius, a), motorPoint(end, endRadius, a), motorPoint(end, endRadius, b), motorPoint(start, radius, b)])} fill={`rgb(${shade}, ${shade + 6}, ${shade + 1})`} stroke="none"/>
    })}
    <polygon points={polygon([...motorArc(start, radius), ...motorArc(end, endRadius).toReversed()])} fill="none" strokeWidth="1"/>
    <polygon points={polygon(motorRing(end, endRadius))} fill="#c6cec7" strokeWidth="1"/>
  </g>
  const points = [
    { id: 'tail', position: [-drumRadius, 60, drumCenterHeight], label: [82, 55] },
    { id: 'belt', position: [220, 60, beltHeight(220, 60)], label: [595, 110] },
    { id: 'head', position: [460 + drumRadius * .7, 60, drumCenterHeight + drumRadius * .7], label: [790, 245] },
    { id: 'rollers', position: rollerCenter(rollerStations[1], 134), label: [250, 330] },
    { id: 'drive', position: [470, 161, 58], label: [705, 470] },
  ]
  const driveChildren = parts.filter(component => component.parentCode === 'drive')
  const editorPart = parts.find(component => component.id === (editingComponent ?? selected)) ?? (editingComponent ? { id: editingComponent, name: subcomponentNames[editingComponent], life: null, last: '', next: '', note: '' } : part)
  const editChild = code => { setEditingComponent(code); setEditing(true); setMessage('') }
  return <div className="page page-frame conveyor-page">
    <header className="conveyor-heading">
      <div className="eyebrow"><span>ÉQUIPEMENTS / 1SB105</span></div>
      <div className="hero-copy"><h1>Tapis 1SB105</h1></div>
    </header>
    {loadError && <p className="equipment-data-notice" role="status">{loadError}</p>}
    <section className="conveyor-stage" aria-label="Vue en perspective du convoyeur">
      <svg viewBox="-30 0 940 520" role="group" aria-label="Vue isométrique du tapis à sable 1SB105, repères de maintenance numérotés de 1 à 5">
        <defs>
          <clipPath id={rollerClipId}>
            <polygon points={[
              ...beltStations.map(u => project(u, 120, beltHeight(u, 120) - beltThickness)),
              [1000, 1000], [-1000, 1000],
            ].map(point => point.join(',')).join(' ')}/>
          </clipPath>
        </defs>
        <g className="conveyor-sketch" stroke="#727b77" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
          {/* Four vertical supports, without floor crossmembers or base plates. */}
          {[35, 405].flatMap(u => [12, 104].map(v => prism(u, v, 0, 13, 13, 64, `${u}-${v}`)))}
          {prism(0, 0, 63, 460, 9, 14, 'back-rail')}
          <polygon points={polygon([[0,0,drumCenterHeight-drumRadius],[460,0,drumCenterHeight-drumRadius],[460,120,drumCenterHeight-drumRadius],[0,120,drumCenterHeight-drumRadius]])} fill="#292d30" stroke="#1b2023"/>
          {/* End drums sit beneath the carrying belt, with bearing housings. */}
          {[{ id: 'tail', u: 0 }, { id: 'head', u: 460 }].map(({ id, u }) => <g key={id} {...interactive(id)}>
            <polygon points={polygon([[u,0,drumCenterHeight+drumFaceRadius],[u,120,drumCenterHeight+drumFaceRadius],[u,120,drumCenterHeight-drumFaceRadius],[u,0,drumCenterHeight-drumFaceRadius]])} fill="#dce0dc"/>
          </g>)}
          {/* Draw supporting rollers before the belt so the rubber covers their upper faces. */}
          <g {...interactive('rollers')}>
            {rollerStations.map(u => {
              const inner = project(...rollerCenter(u, 88))
              const outer = project(...rollerCenter(u, 134))
              return <g key={u}>
                <path d={`M${inner}L${outer}`} stroke="#525e57" strokeWidth={rollerRadius * 2} style={{ vectorEffect: 'none' }}/>
                <path d={`M${inner[0]} ${inner[1]-rollerHighlightOffset}L${outer[0]} ${outer[1]-rollerHighlightOffset}`} stroke="#a6b1aa" strokeWidth={rollerRadius * 5 / 6} style={{ vectorEffect: 'none' }}/>
              </g>
            })}
          </g>
          {/* One continuous rubber surface, including the wraps around both drums. */}
          <g {...interactive('belt')}>
            {Array.from({ length: 30 }, (_, strip) => {
              const v0 = strip * 4
              const v1 = v0 + 4
              const vertices = [...beltProfile(v0), ...beltProfile(v1).toReversed()]
              const shade = v0 < 36 ? 38 + Math.round(v0 / 6) : v0 < 84 ? 47 : 59 - Math.round((v0 - 84) / 6)
              const rubber = `rgb(${shade}, ${shade+3}, ${shade+5})`
              return <polygon key={strip} points={polygon(vertices)} fill={rubber} stroke={rubber} strokeWidth="0.5"/>
            })}
            {/* The rear wraps are hidden by the rubber surface, not drawn over it. */}
            <polyline points={polygon(beltStations.map(u => [u,0,beltHeight(u,0)]))} fill="none" stroke="#737b7e" strokeWidth=".8"/>
            <path d={`M${polygon(beltProfile(120))}Z M${polygon(beltProfile(120, beltThickness))}Z`} fillRule="evenodd" fill="#171b1e" stroke="none"/>
            <polygon points={polygon(beltProfile(120))} fill="none" stroke="#51595c" strokeWidth=".8"/>
            {[34,86].map(v => <polyline key={v} points={polygon(beltStations.map(u => [u,v,beltHeight(u,v)]))} fill="none" stroke="#92999b" strokeOpacity=".18" strokeWidth=".7"/>)}
          </g>
          {/* End faces share the drum geometry and fit inside the rubber wrap. */}
          {[{ id: 'tail', u: 0 }, { id: 'head', u: 460 }].map(({ id, u }) => <g key={id} {...interactive(id)}>
            <polygon points={drumFace(u, 120, drumFaceRadius)} fill="#c5ccc8" stroke="#727b77" strokeWidth=".8"/>
            <polygon points={drumFace(u, 120, 7)} fill="#737e78" stroke="none"/>
          </g>)}
          {/* Reveal the near-side barrels below the rubber edge, without painting over the carrying surface. */}
          <g {...interactive('rollers')}>
            {rollerStations.map(u => {
              const inner = project(...rollerCenter(u, 88))
              const outer = project(...rollerCenter(u, 134))
              const rotation = Math.atan2(outer[1]-inner[1], outer[0]-inner[0]) * 180 / Math.PI
              return <g key={u}>
                <g clipPath={`url(#${rollerClipId})`}>
                  <path d={`M${inner}L${outer}`} fill="none" stroke="#525e57" strokeWidth={rollerRadius * 2} style={{ vectorEffect: 'none' }}/>
                  <path d={`M${inner[0]} ${inner[1]-rollerHighlightOffset}L${outer[0]} ${outer[1]-rollerHighlightOffset}`} fill="none" stroke="#a6b1aa" strokeWidth={rollerRadius * 5 / 6} style={{ vectorEffect: 'none' }}/>
                </g>
                <ellipse cx={outer[0]} cy={outer[1]} rx={rollerRadius * 2 / 3} ry={rollerRadius} transform={`rotate(${rotation} ${outer.join(' ')})`} fill="#d3d9d4" stroke="#57635b" strokeWidth="1"/>
                <path d={`M${project(u,134,77)}L${outer}`} fill="none" stroke="#929c96" strokeWidth="6"/>
                <circle cx={outer[0]} cy={outer[1]} r={rollerRadius / 4} fill="#727b77" stroke="none"/>
              </g>
            })}
          </g>
          {prism(0, 120, 61, 460, 9, 13, 'front-rail')}
          {[30,100,170,240,310,380,445].map(u => <circle key={u} cx={project(u,130,68)[0]} cy={project(u,130,68)[1]} r="2" fill="#727b77" stroke="none"/>)}
          <g {...interactive('drive')}>
            <path d={`M${project(460,120,drumCenterHeight)}L${project(460,160,drumCenterHeight)}`} strokeWidth="6"/>
            {prism(446, 142, 50, 28, 30, 34, 'gearbox')}
            {prism(467, 185, 46, 10, 7, 4, 'motor-foot-front')}
            {prism(467, 205, 46, 10, 7, 4, 'motor-foot-rear')}
            {motorCylinder(172, 180, 17, 17, 'motor-flange')}
            {motorCylinder(180, 214, 16, 16, 'motor-body')}
            {/* Cooling fins run along the cylindrical motor housing. */}
            {[-.45, .05, .55, 1.05, 1.55, 2.05].map(angle => <polyline key={angle} points={polygon([motorPoint(182, 17.4, angle), motorPoint(213, 17.4, angle)])} fill="none" stroke="#7f8b82" strokeWidth="1.1"/>)}
            {motorCylinder(214, 224, 17, 15.5, 'motor-fan-cover')}
            {[-7, -2.4, 2.4, 7].map(offset => {
              const halfHeight = Math.sqrt(10 * 10 - offset * offset)
              return <polyline key={offset} points={polygon([[460 + offset, 224.2, 65 - halfHeight], [460 + offset, 224.2, 65 + halfHeight]])} fill="none" stroke="#87938a" strokeWidth="1"/>
            })}
            {prism(452, 187, 78, 14, 13, 11, 'motor-terminal-box')}
            {prism(451, 186, 88, 16, 15, 2, 'motor-terminal-lid')}
          </g>
        </g>
        {points.map(({ id, position, label: [lx, ly] }, index) => {
          const [x, y] = project(...position)
          const item = parts.find(p => p.id === id)
          const edgeX = Math.max(lx-98, Math.min(lx+98, x))
          const edgeY = y > ly ? ly+29 : ly-29
          return <g key={id} {...interactive(id)}>
            <path className="conveyor-leader" d={`M${x} ${y}L${edgeX} ${edgeY}`} fill="none"/>
            <rect className="conveyor-callout-box" x={lx-105} y={ly-29} width="210" height="58" rx="5"/>
            <text x={lx} y={ly-5} className="conveyor-label">{index+1} · {id === 'rollers' ? 'Rouleaux sous bande' : item.name}</text>
            <text x={lx} y={ly+15} className="conveyor-state" fill={color(id)}>{item.life} % · {status(item.life).label}</text>
            <circle cx={x} cy={y} r="12" fill="var(--paper)" stroke="var(--blue)" strokeWidth="2"/>
            <text x={x} y={y+4} className="conveyor-marker" fill={color(id)}>{index+1}</text>
          </g>
        })}
      </svg>
    </section>
    <aside id="conveyor-detail" className="conveyor-detail" aria-labelledby="component-title">
      {detailOpen ? <>
      <div className="section-heading"><span className="section-kicker">FICHE COMPOSANT / 1SB105</span><button className="icon-button" aria-label="Fermer la fiche" onClick={() => { setDetailOpen(false); setEditing(false); setEditingComponent(null); setMessage('') }}><X size={20}/></button></div>
      <h2 id="component-title">{editing ? editorPart.name : part.name}</h2>
      {editing ? <form key={editorPart.id} onSubmit={save} className="conveyor-form">{editingComponent && <label>Nom du sous-composant<input className="form-control" name="name" maxLength="150" required defaultValue={editorPart.name}/></label>}<label>Niveau de vie estimé (%)<input className="form-control" name="life" type="number" min="0" max="100" step="0.01" required defaultValue={editorPart.life ?? ''}/></label><label>Dernier préventif<input className="form-control" name="last" type="date" defaultValue={editorPart.last}/></label><label>Prochain préventif<input className="form-control" name="next" type="date" defaultValue={editorPart.next}/></label><label>Observations<textarea className="form-control" name="note" rows="3" defaultValue={editorPart.note}/></label><button type="submit" className="primary-cta" disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button><button type="button" className="text-button" disabled={saving} onClick={() => { setEditing(false); setEditingComponent(null) }}>Annuler</button></form> : <>
        <div className="shift-now"><strong>{part.life} %</strong><span style={{ color: status(part.life).color }}>{status(part.life).label} · Niveau de vie estimé</span><div className="progress"><i style={{ width: `${part.life}%`, background: status(part.life).color }}/></div></div>
        <dl><dt>Dernier préventif</dt><dd>{dateLabel(part.last)}</dd><dt>Prochain préventif</dt><dd>{dateLabel(part.next)}{overdue(part) && ' · En retard'}</dd></dl>
        <p>{part.note || 'Aucune observation.'}</p>
        <button className="primary-cta" disabled={saving} onClick={() => { setEditingComponent(null); setEditing(true) }}>Mettre à jour la fiche<Wrench size={16}/></button>
        {part.id === 'drive' && <section className="drive-subcomponents" aria-label="Sous-composants du motoréducteur">
          <span className="section-kicker">COMPOSANTS INDIVIDUELS</span><h3>Moteur et réducteur</h3>
          {['motor', 'reducer'].map(code => {
            const child = driveChildren.find(component => component.id === code)
            const configured = child?.life !== null && child?.life !== undefined
            const details = configured ? status(child.life) : null
            const childName = child?.name ?? subcomponentNames[code]
            return <button type="button" className="drive-subcomponent" key={code} disabled={saving} aria-label={`${childName}, ${configured ? 'modifier la fiche' : 'compléter la fiche'}`} onClick={() => editChild(code)}>
              <span className="drive-subcomponent-copy"><strong>{childName}</strong>{configured && <small className="drive-subcomponent-status" style={{ color: details.color }}>{child.life} % · {details.label}</small>}<small className={`drive-subcomponent-action ${configured ? '' : 'is-complete'}`}>{configured ? 'Modifier la fiche' : 'Compléter la fiche'}</small></span>
              {configured && <span className="drive-subcomponent-dates"><small>Dernier préventif · {dateLabel(child.last)}</small><small>Prochain préventif · {dateLabel(child.next)}</small></span>}
              {configured && child.note && <span className="drive-subcomponent-note">{child.note}</span>}
              <Wrench className="drive-subcomponent-icon" size={17} aria-hidden="true"/>
            </button>
          })}
        </section>}
      </>}
      <p role="status">{message}</p>
      </> : <div className="conveyor-detail-empty"><span className="section-kicker">FICHE COMPOSANT / 1SB105</span><h2 id="component-title">Votre équipement, en détail</h2><p>Sélectionnez un point sur le convoyeur pour consulter son niveau de vie, ses observations et ses maintenances préventives.</p><Wrench size={28} strokeWidth={1}/></div>}
    </aside>
    <footer className="conveyor-footer"><span className="shift-label">CROQUIS TECHNIQUE · TAPIS 1SB105</span><span>{loading ? 'Chargement des fiches…' : loadError ? 'Fiches locales · Base équipements indisponible' : 'Fiches équipements · Base PostgreSQL'}</span></footer>
  </div>
}
