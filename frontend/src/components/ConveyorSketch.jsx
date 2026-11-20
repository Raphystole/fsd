import { useId } from 'react'
import EquipmentCallout from './EquipmentCallout'

export default function ConveyorSketch({ parts = [], selectedCode = null, onSelect, detailOpen = false, showCallouts = true, detailId = 'conveyor-detail', disabled = false, ...svgProps }) {
  const rollerClipId = useId()
  const interactive = id => {
    if (typeof onSelect !== 'function') return {}
    const part = parts.find(item => (item.id ?? item.code) === id)
    return {
      role: 'button',
      tabIndex: disabled ? -1 : 0,
      'aria-label': part ? `${part.name}, niveau de vie ${part.life} %` : id,
      'aria-pressed': detailOpen && selectedCode === id,
      'aria-controls': detailId,
      'aria-disabled': disabled || undefined,
      onClick: () => { if (!disabled) onSelect(id) },
      onKeyDown: event => {
        if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onSelect(id)
        }
      },
      className: `cv-part ${detailOpen && selectedCode === id ? 'selected' : ''}`,
    }
  }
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
  return <svg viewBox={showCallouts ? '-30 0 940 520' : '170 45 575 425'} role={typeof onSelect === 'function' ? 'group' : 'img'} aria-label={showCallouts ? 'Vue isométrique du tapis à sable 1SB105, repères de maintenance numérotés de 1 à 5' : 'Vue isométrique du tapis à sable 1SB105'} {...svgProps}>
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
        {showCallouts && points.map(({ id, position, label: [lx, ly] }, index) => {
          const [x, y] = project(...position)
          const item = parts.find(p => (p.id ?? p.code) === id)
          if (!item) return null
          return <EquipmentCallout key={id} number={index + 1} name={id === 'rollers' ? 'Rouleaux sous bande' : item.name}
            position={[x, y]} label={[lx, ly]} life={item.life} selected={detailOpen && selectedCode === id}
            onSelect={() => onSelect?.(id)} controls={detailId} disabled={disabled || typeof onSelect !== 'function'}/>
        })}
  </svg>
}
