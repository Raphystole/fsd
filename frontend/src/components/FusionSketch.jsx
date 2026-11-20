import EquipmentCallout from './EquipmentCallout'
import { fusionComponents } from '../data/equipmentCatalog'

const colors = {
  outline: '#727d75',
  top: '#eef0ea',
  body: '#d8ded7',
  side: '#b7c2b8',
  darkSide: '#505c53',
  dark: '#343d38',
  sage: '#93a698',
  refractory: '#a3927b',
}

// Both centers share v=0: their row follows a true 30° isometric axis.
const project = (u, v, z) => [470 + (u - v) * Math.sqrt(3) / 2, 420 + (u + v) / 2 - z]
const points = vertices => vertices.map(vertex => project(...vertex).join(',')).join(' ')
const line = vertices => `M${vertices.map(vertex => project(...vertex).join(' ')).join('L')}`
const circle = (u, v, z, radius, start = 0, end = Math.PI * 2, steps = 64) => Array.from({ length: steps + 1 }, (_, index) => {
  const angle = start + (end - start) * index / steps
  return [u + Math.cos(angle) * radius, v + Math.sin(angle) * radius, z]
})
const frontArc = (u, v, z, radius) => circle(u, v, z, radius, -Math.PI / 4, Math.PI * .75, 32)
const interpolate = (a, b, t) => a.map((coordinate, index) => coordinate + (b[index] - coordinate) * t)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = vector => {
  const magnitude = Math.hypot(...vector)
  return vector.map(value => value / magnitude)
}
const rimHeight = 130
const pivotHeight = rimHeight - 7
const liftHeight = rimHeight - 7
const hoodTop = (across, depth) => {
  const t = Math.max(0, Math.min(1, (70 - depth) / 132))
  return 180 + .26 * (70 - depth) + 8 * t * Math.max(0, 1 - (across / 64) ** 2)
}
const hoodBottom = depth => 134 + (depth + 62) * 28 / 132

function Prism({ u, v, z, length, width, height, fill = colors.body, top = colors.top, side = colors.side }) {
  return <g>
    <polygon points={points([[u, v, z + height], [u + length, v, z + height], [u + length, v + width, z + height], [u, v + width, z + height]])} fill={top}/>
    <polygon points={points([[u, v + width, z], [u + length, v + width, z], [u + length, v + width, z + height], [u, v + width, z + height]])} fill={fill}/>
    <polygon points={points([[u + length, v, z], [u + length, v + width, z], [u + length, v + width, z + height], [u + length, v, z + height]])} fill={side}/>
  </g>
}

function VerticalCylinder({ u, v, bottom, top, radius }) {
  const contour = [...frontArc(u, v, top, radius), ...frontArc(u, v, bottom, radius).toReversed()]
  return <g>
    <polygon points={points(contour)} fill={colors.body}/>
    <polygon points={points([
      ...circle(u, v, top, radius, -Math.PI / 4, Math.PI / 4, 16),
      ...circle(u, v, bottom, radius, -Math.PI / 4, Math.PI / 4, 16).toReversed(),
    ])} fill={colors.side} stroke="none"/>
    <polygon points={points(circle(u, v, top, radius))} fill={colors.top}/>
    <polygon points={points(contour)} fill="none"/>
  </g>
}

// Circular sections remain perpendicular to the shaft, including inclined tilt cylinders.
function AxialCylinder({ start, end, radius, fill = colors.side, cap = colors.top, dark = colors.sage }) {
  const axis = unit(end.map((coordinate, index) => coordinate - start[index]))
  const reference = Math.abs(axis[2]) > .95 ? [0, 1, 0] : [0, 0, 1]
  const across = unit(cross(axis, reference))
  const normal = unit(cross(axis, across))
  const phase = Math.atan2(normal.reduce((sum, coordinate) => sum + coordinate, 0), across.reduce((sum, coordinate) => sum + coordinate, 0))
  const ring = (center, from, to, steps = 32) => Array.from({ length: steps + 1 }, (_, index) => {
    const angle = from + (to - from) * index / steps
    return center.map((coordinate, component) => coordinate + radius * (across[component] * Math.cos(angle) + normal[component] * Math.sin(angle)))
  })
  const from = phase - Math.PI / 2
  const to = phase + Math.PI / 2
  const outline = [...ring(start, from, to), ...ring(end, from, to).toReversed()]
  return <g>
    <polygon points={points(outline)} fill={fill}/>
    <polygon points={points([...ring(start, from, phase), ...ring(end, from, phase).toReversed()])} fill={dark} stroke="none"/>
    <polygon points={points(ring(end, 0, Math.PI * 2, 48))} fill={cap}/>
    <polygon points={points(outline)} fill="none"/>
  </g>
}

function SidePlate({ u, v }) {
  return <polygon points={points([
    [u, v - 41, 34], [u, v - 41, pivotHeight - 13], [u, v - 28, rimHeight - 2],
    [u, v + 30, rimHeight - 2], [u, v + 45, pivotHeight - 12], [u, v + 45, 34],
  ])} fill={colors.darkSide}/>
}

function Furnace({ u, v, interactive }) {
  return <g {...interactive}>
    <Prism u={u - 69} v={v + 23} z={17} length={15} width={26} height={pivotHeight - 18} fill={colors.side}/>
    <SidePlate u={u - 61} v={v}/>
    <VerticalCylinder u={u} v={v} bottom={26} top={rimHeight} radius={56}/>
    <polygon points={points(circle(u, v, rimHeight + 1, 47))} fill={colors.refractory}/>
    <polygon points={points(circle(u, v, rimHeight + 1.5, 39))} fill={colors.dark}/>
    <polyline points={points(frontArc(u, v, 73, 56))} fill="none"/>
    <polyline points={points(frontArc(u, v, 37, 56))} fill="none" stroke={colors.sage}/>
    {/* The open pouring channel narrows slightly and rises five units toward its outlet. */}
    <polygon points={points([[u - 18, v + 41, 132], [u + 18, v + 41, 132], [u + 12, v + 72, 137], [u - 12, v + 72, 137]])} fill={colors.refractory}/>
    {[-1, 1].map(side => <g key={side}>
      <polygon points={points([[u + side * 18, v + 41, 132], [u + side * 12, v + 72, 137], [u + side * 12, v + 72, 146], [u + side * 18, v + 41, 141]])} fill={colors.refractory}/>
      <polygon points={points([[u + side * 18, v + 41, 141], [u + side * 12, v + 72, 146], [u + side * 16, v + 72, 146], [u + side * 22, v + 41, 141]])} fill={colors.top}/>
      <polygon points={points([[u + side * 22, v + 41, 129], [u + side * 16, v + 72, 134], [u + side * 16, v + 72, 146], [u + side * 22, v + 41, 141]])} fill={colors.body}/>
    </g>)}
    <polygon points={points([[u - 12, v + 72, 137], [u + 12, v + 72, 137], [u + 12, v + 72, 134], [u - 12, v + 72, 134]])} fill={colors.body}/>
    <SidePlate u={u + 61} v={v}/>
    <Prism u={u + 54} v={v + 23} z={17} length={15} width={26} height={pivotHeight - 18} fill={colors.side}/>
    <AxialCylinder start={[u + 54, v + 35, pivotHeight]} end={[u + 71, v + 35, pivotHeight]} radius={10} fill={colors.sage} cap={colors.side}/>
    <AxialCylinder start={[u - 71, v + 35, pivotHeight]} end={[u - 54, v + 35, pivotHeight]} radius={10} fill={colors.sage} cap={colors.side}/>
  </g>
}

function TiltCylinders({ u, v, sides = [-1, 1], interactive }) {
  return <g {...interactive}>
    {sides.map(side => {
      const base = [u + side * 69, v - 20, 21]
      const lug = [u + side * 63, v - 24, liftHeight]
      const barrelEnd = interpolate(base, lug, .63)
      return <g key={side}>
        <Prism u={base[0] - 7} v={base[1] - 8} z={16} length={14} width={16} height={11} fill={colors.darkSide}/>
        <AxialCylinder start={base} end={barrelEnd} radius={5.5} fill={colors.side} cap={colors.body}/>
        <AxialCylinder start={barrelEnd} end={lug} radius={2.7} fill={colors.top} cap={colors.side} dark={colors.body}/>
        {/* The rod eye joins a BODY lug below the rim, independently of the hood. */}
        <polygon points={points([[lug[0], v - 35, liftHeight - 10], [lug[0], v - 35, liftHeight + 8], [lug[0], v - 16, liftHeight + 8], [lug[0], v - 16, liftHeight - 10]])} fill={colors.darkSide}/>
        <AxialCylinder start={[lug[0] - 4, lug[1], lug[2]]} end={[lug[0] + 4, lug[1], lug[2]]} radius={6} fill={colors.sage} cap={colors.darkSide}/>
      </g>
    })}
  </g>
}

function ExtractionHood({ u, v, interactive }) {
  // Rounded shoulders taper into the narrower rectangular aspiration mouth.
  const leftShoulder = Array.from({ length: 13 }, (_, index) => {
    const t = index / 12
    const s = 1 - t
    return [-46 * s * s - 136 * s * t - 62 * t * t, 70 * s * s + 50 * s * t - 6 * t * t]
  })
  const rear = Array.from({ length: 33 }, (_, index) => {
    const angle = Math.PI + index * Math.PI / 32
    return [62 * Math.cos(angle), -6 + 56 * Math.sin(angle)]
  })
  const outline = [...leftShoulder, ...rear.slice(1), ...leftShoulder.toReversed().slice(1).map(([across, depth]) => [-across, depth])]
  const top = outline.map(([across, depth]) => [u + across, v + depth, hoodTop(across, depth)])
  const bottom = outline.map(([across, depth]) => [u + across, v + depth, hoodBottom(depth)])
  const edges = top.slice(0, -1).map((point, index) => ({
    index,
    vertices: [point, top[index + 1], bottom[index + 1], bottom[index]],
    visible: outline[index + 1][1] - outline[index][1] - (outline[index + 1][0] - outline[index][0]) > 0,
  }))
  const sideFaces = visible => edges.filter(edge => edge.visible === visible).map(edge => <polygon key={edge.index}
    points={points(edge.vertices)} fill={visible ? colors.side : colors.body} stroke="none"/>)
  const mouthTop = hoodTop(46, 70)
  return <g {...interactive}>
    {/* The rounded extraction shell tapers into its narrow, open front mouth. */}
    {sideFaces(false)}
    <polygon points={points(top)} fill={colors.top}/>
    {sideFaces(true)}
    <polyline points={points(top)} fill="none"/>
    {edges.filter(edge => edge.visible).map(edge => <path key={edge.index} d={line([bottom[edge.index], bottom[edge.index + 1]])} fill="none"/>)}
    <polygon points={points([[u - 46, v + 70, mouthTop], [u + 46, v + 70, mouthTop], [u + 46, v + 70, mouthTop - 18], [u - 46, v + 70, mouthTop - 18]])} fill={colors.body}/>
    <polygon points={points([[u - 39, v + 70.3, mouthTop - 3], [u + 39, v + 70.3, mouthTop - 3], [u + 39, v + 70.3, mouthTop - 15], [u - 39, v + 70.3, mouthTop - 15]])} fill={colors.dark}/>
  </g>
}

const furnaceCenters = [
  { number: 2, u: -110, v: 0 },
  { number: 1, u: 110, v: 0 },
]

const annotations = {
  'furnace-1': { anchor: [134, 28, 76], label: [810, 420] },
  'furnace-2': { anchor: [-86, 28, 76], label: [130, 330] },
  'extraction-1': { anchor: [135, 20, hoodTop(25, 20)], label: [760, 70] },
  'extraction-2': { anchor: [-85, 20, hoodTop(25, 20)], label: [180, 70] },
  'lift-1': { anchor: [176, -22, 90], label: [760, 620] },
  'lift-2': { anchor: [-44, -22, 90], label: [210, 560] },
}

const componentFor = (components, code) => components.find(component => (component.code ?? component.id) === code)
const nameFor = (components, code) => fusionComponents.find(component => component.code === code)?.name ?? componentFor(components, code)?.name ?? code

export function FusionAssembly({ components = [], selectedCode = null, onSelect, disabled = false, detailId = 'fusion-component-detail' } = {}) {
  const interactive = code => {
    if (typeof onSelect !== 'function') return {}
    return {
      role: 'button',
      tabIndex: disabled ? -1 : 0,
      'aria-label': nameFor(components, code),
      'aria-pressed': selectedCode === code,
      'aria-controls': detailId,
      'aria-disabled': disabled || undefined,
      className: `cv-part fusion-part${selectedCode === code ? ' selected' : ''}`,
      onClick: () => { if (!disabled) onSelect(code) },
      onKeyDown: event => {
        if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onSelect(code)
        }
      },
    }
  }
  return <g className="conveyor-sketch fusion-sketch" stroke={colors.outline} strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round">
    {furnaceCenters.map(furnace => <g key={furnace.number}>
      <Prism u={furnace.u - 81} v={furnace.v - 54} z={8} length={162} width={126} height={9} fill={colors.side}/>
      {/* The far cylinder is painted first, so the vessel occludes it correctly. */}
      <TiltCylinders {...furnace} sides={[-1]} interactive={interactive(`lift-${furnace.number}`)}/>
      <Furnace {...furnace} interactive={interactive(`furnace-${furnace.number}`)}/>
      <TiltCylinders {...furnace} sides={[1]} interactive={interactive(`lift-${furnace.number}`)}/>
      <ExtractionHood {...furnace} interactive={interactive(`extraction-${furnace.number}`)}/>
    </g>)}
  </g>
}

export default function FusionSketch({ components = [], selectedCode = null, onSelect, disabled = false, detailId = 'fusion-component-detail' }) {
  return <svg viewBox="0 0 940 680" role="group" aria-label="Vue isométrique des fours de fusion alignés, four 1 à droite et four 2 à gauche, avec leurs couvercles d’aspiration et vérins de basculement">
    <FusionAssembly components={components} selectedCode={selectedCode} onSelect={onSelect} disabled={disabled} detailId={detailId}/>
    {fusionComponents.filter(component => annotations[component.code]).map((component, index) => <EquipmentCallout
      key={component.code}
      number={index + 1}
      name={nameFor(components, component.code)}
      position={project(...annotations[component.code].anchor)}
      label={annotations[component.code].label}
      life={componentFor(components, component.code)?.life ?? null}
      selected={selectedCode === component.code}
      onSelect={() => onSelect?.(component.code)}
      controls={detailId}
      disabled={disabled}
    />)}
  </svg>
}
