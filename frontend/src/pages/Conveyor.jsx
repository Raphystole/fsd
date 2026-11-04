import { useState } from 'react'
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
const status = life => life <= 30 ? { label: 'À traiter', color: '#c44638' } : life <= 60 ? { label: 'À surveiller', color: '#ab6b0a' } : { label: 'Bon état', color: '#208062' }
const dateLabel = value => value ? new Date(`${value}T12:00:00`).toLocaleDateString('fr-FR') : 'Non renseignée'
function readParts() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    if (Array.isArray(saved) && saved.length === initialParts.length && initialParts.every(p => saved.some(s => s.id === p.id && Number.isFinite(s.life) && s.life >= 0 && s.life <= 100 && ['last', 'next', 'note'].every(k => typeof s[k] === 'string')))) return initialParts.map(p => ({ ...p, ...saved.find(s => s.id === p.id), name: p.name }))
  } catch { /* Use demo data when storage is unavailable. */ }
  return initialParts
}

export default function Conveyor() {
  const [parts, setParts] = useState(readParts)
  const [selected, setSelected] = useState('belt')
  const [editing, setEditing] = useState(false)
  const [message, setMessage] = useState('')
  const part = parts.find(p => p.id === selected)
  const [detailOpen, setDetailOpen] = useState(false)
  const choose = id => { setSelected(id); setEditing(false); setMessage(''); setDetailOpen(true) }
  const overdue = p => p.next && p.next < new Date().toLocaleDateString('sv-SE')
  function save(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const updated = parts.map(p => p.id === selected ? { ...p, life: Number(form.get('life')), last: form.get('last'), next: form.get('next'), note: form.get('note') } : p)
    setParts(updated)
    try { localStorage.setItem(storageKey, JSON.stringify(updated)); setMessage('Fiche enregistrée dans ce navigateur.') }
    catch { setMessage('Modifications appliquées pour cette session uniquement : stockage indisponible.') }
    setEditing(false)
  }
  const color = id => status(parts.find(p => p.id === id).life).color
  const interactive = id => ({ role: 'button', tabIndex: 0, 'aria-label': `${parts.find(p => p.id === id).name}, niveau de vie ${parts.find(p => p.id === id).life} %`, 'aria-pressed': detailOpen && selected === id, 'aria-controls': 'conveyor-detail', onClick: () => choose(id), onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(id) } }, className: `cv-part ${detailOpen && selected === id ? 'selected' : ''}` })
  // Isometric projection: both horizontal axes are 30° from the screen horizontal.
  const project = (u, v, z) => [310 + (u - v) * Math.sqrt(3) / 2, 155 + (u + v) / 2 - z]
  const polygon = vertices => vertices.map(vertex => project(...vertex).join(',')).join(' ')
  // The belt holds its trough between the idlers and flattens only at the drums.
  const trough = u => {
    const t = Math.max(0, Math.min(1, u / 65, (460 - u) / 65))
    return t * t * (3 - 2 * t)
  }
  const beltHeight = (u, v) => {
    const wing = Math.max(0, Math.abs(v - 60) - 24)
    const bend = wing < 6 ? wing * wing / 12 : wing - 3
    return 94 + .8 * bend * trough(u)
  }
  const beltStations = Array.from({ length: 93 }, (_, i) => i * 5)
  const prism = (u, v, z, length, width, height, key) => <g key={key}>
    <polygon points={polygon([[u,v,z+height],[u+length,v,z+height],[u+length,v+width,z+height],[u,v+width,z+height]])} fill="#eceeeb"/>
    <polygon points={polygon([[u,v+width,z],[u+length,v+width,z],[u+length,v+width,z+height],[u,v+width,z+height]])} fill="#d9ddda"/>
    <polygon points={polygon([[u+length,v,z],[u+length,v+width,z],[u+length,v+width,z+height],[u+length,v,z+height]])} fill="#c5ccc8"/>
  </g>
  const points = [
    { id: 'tail', position: [-13, 60, 81], label: [82, 55] },
    { id: 'belt', position: [220, 60, 92], label: [595, 110] },
    { id: 'head', position: [469, 60, 90], label: [790, 245] },
    { id: 'rollers', position: [195, 134, beltHeight(195, 134) - 9], label: [250, 330] },
    { id: 'drive', position: [470, 161, 58], label: [705, 470] },
  ]
  return <div className="page conveyor-page">
    <header className="conveyor-heading">
      <div className="eyebrow"><span>ÉQUIPEMENTS / 1SB105</span></div>
      <div className="hero-copy"><h1>Tapis 1SB105</h1></div>
    </header>
    <section className="conveyor-stage" aria-label="Vue en perspective du convoyeur">
      <svg viewBox="-30 0 940 520" role="group" aria-label="Vue isométrique du tapis à sable 1SB105, repères de maintenance numérotés de 1 à 5">

        <g className="conveyor-sketch" stroke="#727b77" strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
          {/* Four vertical supports, without floor crossmembers or base plates. */}
          {[35, 405].flatMap(u => [12, 104].map(v => prism(u, v, 0, 13, 13, 64, `${u}-${v}`)))}
          {prism(0, 0, 63, 460, 9, 14, 'back-rail')}
          <polygon points={polygon([[0,0,68],[460,0,68],[460,120,68],[0,120,68]])} fill="#7a827d" stroke="#59625d"/>
          {/* End drums sit beneath the carrying belt, with bearing housings. */}
          {[{ id: 'tail', u: 0 }, { id: 'head', u: 460 }].map(({ id, u }) => <g key={id} {...interactive(id)}>
            <polygon points={polygon([[u,0,91],[u,120,91],[u,120,70],[u,0,70]])} fill="#dce0dc"/>
            <ellipse cx={project(u,121,81)[0]} cy={project(u,121,81)[1]} rx="12" ry="17" transform={`rotate(30 ${project(u,121,81).join(' ')})`} fill="#f0f1ed"/>
            <ellipse cx={project(u,122,81)[0]} cy={project(u,122,81)[1]} rx="5" ry="7" transform={`rotate(30 ${project(u,122,81).join(' ')})`} fill="#abb4af"/>
          </g>)}
          {/* Draw supporting rollers before the belt so the rubber covers their upper faces. */}
          <g {...interactive('rollers')}>
            {[55,125,195,265,335,405].map(u => {
              const rise = beltHeight(u, 134) - 94
              const inner = project(u, 88, beltHeight(u, 88) - 9)
              const outer = project(u, 134, 85 + rise)
              const rotation = Math.atan2(outer[1]-inner[1], outer[0]-inner[0]) * 180 / Math.PI
              return <g key={u}>
                <polyline points={polygon([[u,142,77],[u,142,85+rise],[u,134,85+rise]])} fill="none" stroke="#929c96" strokeWidth="4"/>
                <path d={`M${inner}L${outer}`} stroke="#525e57" strokeWidth="12"/>
                <path d={`M${inner[0]} ${inner[1]-2}L${outer[0]} ${outer[1]-2}`} stroke="#a6b1aa" strokeWidth="5"/>
                <ellipse cx={outer[0]} cy={outer[1]} rx="3.5" ry="6" transform={`rotate(${rotation} ${outer.join(' ')})`} fill="#d3d9d4" stroke="#57635b"/>
              </g>
            })}
          </g>
          {/* Rubber belt: flat carrying bed, inclined wings and rounded folds. */}
          <g {...interactive('belt')}>
            {Array.from({ length: 30 }, (_, strip) => {
              const v0 = strip * 4
              const v1 = v0 + 4
              const vertices = [...beltStations.map(u => [u, v0, beltHeight(u, v0)]), ...beltStations.toReversed().map(u => [u, v1, beltHeight(u, v1)])]
              const shade = v0 < 36 ? 38 + Math.round(v0 / 6) : v0 < 84 ? 47 : 59 - Math.round((v0 - 84) / 6)
              const rubber = `rgb(${shade}, ${shade+3}, ${shade+5})`
              return <polygon key={strip} points={polygon(vertices)} fill={rubber} stroke={rubber} strokeWidth="0.5"/>
            })}
            {[0,120].map(v => <g key={v}>
              <polygon points={polygon([...beltStations.map(u => [u,v,beltHeight(u,v)]), ...beltStations.toReversed().map(u => [u,v,beltHeight(u,v)-3])])} fill="#171b1e" stroke="#171b1e" strokeWidth=".6"/>
              <polyline points={polygon(beltStations.map(u => [u,v,beltHeight(u,v)]))} fill="none" stroke="#737b7e" strokeWidth=".8"/>
            </g>)}
            {[34,86].map(v => <polyline key={v} points={polygon(beltStations.map(u => [u,v,beltHeight(u,v)]))} fill="none" stroke="#92999b" strokeOpacity=".18" strokeWidth=".7"/>)}
            {[{ u: 0, direction: -1 }, { u: 460, direction: 1 }].map(({u, direction}) => {
              const arc = Array.from({ length: 19 }, (_, i) => {
                const angle = Math.PI * i / 18
                return [u + direction * 13 * Math.sin(angle), 81 + 13 * Math.cos(angle)]
              })
              return <g key={u}>
                <polygon points={polygon([...arc.map(([a,z]) => [a,0,z]), ...arc.toReversed().map(([a,z]) => [a,120,z])])} fill="#292d30" stroke="#1b2023"/>
                <polyline points={arc.map(([a,z]) => project(a,120,z).join(',')).join(' ')} fill="none" stroke="#89918d" strokeWidth="1.2"/>
              </g>
            })}
          </g>
          {prism(0, 120, 61, 460, 9, 13, 'front-rail')}
          {[30,100,170,240,310,380,445].map(u => <circle key={u} cx={project(u,130,68)[0]} cy={project(u,130,68)[1]} r="2" fill="#727b77" stroke="none"/>)}
          <g {...interactive('drive')}>
            <path d={`M${project(460,120,81)}L${project(460,160,81)}`} strokeWidth="6"/>
            {prism(446, 142, 50, 28, 30, 34, 'gearbox')}
            {prism(435, 172, 52, 48, 39, 27, 'motor')}
            {[180,187,194,201].map(v => <polyline key={v} points={polygon([[435,v,53],[435,v,79],[483,v,79],[483,v,53]])} fill="none" strokeWidth="1"/>)}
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
      <div className="section-heading"><span className="section-kicker">FICHE COMPOSANT / 1SB105</span><button className="icon-button" aria-label="Fermer la fiche" onClick={() => { setDetailOpen(false); setEditing(false); setMessage('') }}><X size={20}/></button></div>
      <h2 id="component-title">{part.name}</h2>
      {editing ? <form key={part.id} onSubmit={save} className="conveyor-form"><label>Niveau de vie estimé (%)<input name="life" type="number" min="0" max="100" required defaultValue={part.life}/></label><label>Dernier préventif<input name="last" type="date" defaultValue={part.last}/></label><label>Prochain préventif<input name="next" type="date" defaultValue={part.next}/></label><label>Observations<textarea name="note" rows="3" defaultValue={part.note}/></label><button type="submit" className="primary-cta">Enregistrer</button><button type="button" className="text-button" onClick={() => setEditing(false)}>Annuler</button></form> : <><div className="shift-now"><strong>{part.life} %</strong><span style={{ color: status(part.life).color }}>{status(part.life).label} · Niveau de vie estimé</span><div className="progress"><i style={{ width: `${part.life}%`, background: status(part.life).color }}/></div></div><dl><dt>Dernier préventif</dt><dd>{dateLabel(part.last)}</dd><dt>Prochain préventif</dt><dd>{dateLabel(part.next)}{overdue(part) && ' · En retard'}</dd></dl><p>{part.note || 'Aucune observation.'}</p><button className="primary-cta" onClick={() => setEditing(true)}>Mettre à jour la fiche<Wrench size={16}/></button></>}
      <p role="status">{message}</p>
      </> : <div className="conveyor-detail-empty"><span className="section-kicker">FICHE COMPOSANT / 1SB105</span><h2 id="component-title">Votre équipement, en détail</h2><p>Sélectionnez un point sur le convoyeur pour consulter son niveau de vie, ses observations et ses maintenances préventives.</p><Wrench size={28} strokeWidth={1}/></div>}
    </aside>
    <footer className="conveyor-footer"><span className="shift-label">CROQUIS TECHNIQUE · TAPIS 1SB105</span><span>Évaluations manuelles · Données d’exemple · Sauvegarde locale</span></footer>
  </div>
}
