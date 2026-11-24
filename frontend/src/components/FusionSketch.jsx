import { useState } from 'react'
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
  hoodLining: '#a86855',
  cabinetDoor: '#d3dfe0',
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
const hoodAngle = 12 * Math.PI / 180
const hoodPivot = { depth: -46, height: 215 }
const hoodPoint = (u, v, across, depth, height) => {
  const y = depth - hoodPivot.depth
  const z = height - hoodPivot.height
  return [u + across, v + hoodPivot.depth + y * Math.cos(hoodAngle) - z * Math.sin(hoodAngle),
    hoodPivot.height + y * Math.sin(hoodAngle) + z * Math.cos(hoodAngle)]
}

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

function FurnaceFrame({ u, v, section, interactive }) {
  if (section === 'base') return <g {...interactive}>
    <Prism u={u - 81} v={v - 54} z={8} length={162} width={126} height={9} fill={colors.side}/>
  </g>
  const far = section === 'far'
  return <g {...interactive}>
    <SidePlate u={u + (far ? -61 : 61)} v={v}/>
    <Prism u={u + (far ? -69 : 54)} v={v + 23} z={17} length={15} width={26} height={pivotHeight - 18} fill={colors.side}/>
    <AxialCylinder start={[u + (far ? -71 : 54), v + 35, pivotHeight]} end={[u + (far ? -54 : 71), v + 35, pivotHeight]} radius={10} fill={colors.sage} cap={colors.side}/>
  </g>
}

function Furnace({ u, v, interactive }) {
  return <g {...interactive}>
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
  // A shallow rounded lid with a flattened, open front, rather than a tall hood.
  const rear = circle(0, 0, 0, 61, Math.PI * .75, Math.PI * 2.25, 48)
    .map(([across, depth]) => [across, depth])
  const outline = [[-40, 59], ...rear, [40, 59]]
  const place = (across, depth, height) => hoodPoint(u, v, across, depth, height)
  const top = outline.map(([across, depth]) => place(across, depth, 157))
  const bottom = outline.map(([across, depth]) => place(across, depth, 140))
  const edges = top.slice(0, -1).map((point, index) => ({
    index,
    vertices: [point, top[index + 1], bottom[index + 1], bottom[index]],
    visible: outline[index + 1][1] - outline[index][1] - (outline[index + 1][0] - outline[index][0]) * (Math.cos(hoodAngle) + Math.sin(hoodAngle)) > 0,
  }))
  const sideFaces = visible => {
    const bands = []
    let band = []
    for (const edge of edges) {
      if (edge.visible === visible) band.push(edge.index)
      else if (band.length) { bands.push(band); band = [] }
    }
    if (band.length) bands.push(band)
    return bands.map(indices => {
      const vertices = [...indices, indices.at(-1) + 1]
      return <polygon key={indices[0]} points={points([...vertices.map(index => top[index]), ...vertices.toReversed().map(index => bottom[index])])} fill={visible ? colors.side : colors.body} stroke="none"/>
    })
  }
  return <g {...interactive}>
    {sideFaces(false)}
    <polygon points={points(top)} fill={colors.top}/>
    {sideFaces(true)}
    <polygon points={points(top)} fill="none"/>
    {edges.filter(edge => edge.visible).map(edge => <path key={edge.index} d={line([bottom[edge.index], bottom[edge.index + 1]])} fill="none"/>)}
    {/* Rectangular front opening, a little refractory lining, and a thin metal lip. */}
    <polygon points={points([place(-40, 59, 157), place(40, 59, 157), place(40, 59, 140), place(-40, 59, 140)])} fill={colors.body}/>
    <polygon points={points([place(-34, 59.3, 154), place(34, 59.3, 154), place(34, 59.3, 143), place(-34, 59.3, 143)])} fill={colors.dark}/>
    <polygon points={points([place(-30, 59.5, 153), place(30, 59.5, 153), place(25, 59.5, 145), place(-25, 59.5, 145)])} fill={colors.hoodLining} stroke="none"/>
    <path d={line([place(-40, 59.7, 140), place(40, 59.7, 140)])} fill="none"/>
    <polygon points={points(circle(17, 10, 158, 7).map(vertex => place(...vertex)))} fill={colors.body}/>
    {[-1, 1].map(side => <polygon key={side} points={points(circle(side * 45, 8, 158, 1.8).map(vertex => place(...vertex)))} fill={colors.outline} stroke="none"/>)}
  </g>
}

function FaceText({ u, v, z, children, size = 7, fill = colors.darkSide }) {
  const [x, y] = project(u, v, z)
  return <text transform={`matrix(${Math.sqrt(3) / 2} .5 0 1 ${x} ${y})`} fontFamily="Inter, Arial, sans-serif" fontSize={size} fill={fill} stroke="none">{children}</text>
}

function VipCabinet({ interactive }) {
  const front = -53.7
  const panel = (left, bottom, width, height) => points([[left, front, bottom], [left + width, front, bottom], [left + width, front, bottom + height], [left, front, bottom + height]])
  const frontCircle = (u, z, radius) => points(Array.from({ length: 25 }, (_, index) => {
    const angle = index * Math.PI / 12
    return [u + radius * Math.cos(angle), front + .2, z + radius * Math.sin(angle)]
  }))
  return <g {...interactive}>
    <Prism u={270} v={-115} z={8} length={155} width={66} height={12} fill={colors.darkSide} top={colors.side}/>
    <Prism u={276} v={-110} z={20} length={143} width={56} height={169}/>
    {/* Three cabinet doors and a restrained control panel, without internal wiring. */}
    <polygon points={panel(281, 92, 45, 89)} fill={colors.cabinetDoor}/>
    <polygon points={panel(331, 30, 48, 151)} fill={colors.cabinetDoor}/>
    <polygon points={panel(384, 30, 30, 151)} fill={colors.cabinetDoor}/>
    <polygon points={panel(337, 123, 35, 35)} fill={colors.top}/>
    <polygon points={panel(343, 136, 23, 14)} fill={colors.darkSide}/>
    <path d={line([[346, front + .2, 141], [352, front + .2, 141], [352, front + .2, 145], [361, front + .2, 145]])} stroke={colors.cabinetDoor} fill="none" strokeWidth=".8"/>
    {[342, 352, 363].map(u => <polygon key={u} points={frontCircle(u, 128, 1.6)} fill={colors.sage}/>)}
    <polygon points={frontCircle(341, 111, 2.4)} fill={colors.hoodLining}/>
    <polygon points={frontCircle(363, 111, 2.2)} fill={colors.darkSide}/>
    {[320, 373, 408].map(u => <path key={u} d={line([[u, front + .4, 91], [u, front + .4, 80]])} strokeWidth="2"/>)}
    {[289, 301, 313].map(u => <polygon key={u} points={panel(u, 37, 7, 32)} fill={colors.side}/>)}
    {[150, 156, 162].map(z => <path key={z} d={line([[419.3, -101, z], [419.3, -64, z]])} fill="none"/>)}
    <FaceText u={285} v={front + .5} z={164} size={4.3}>INDUCTOTHERM</FaceText>
    <FaceText u={291} v={front + .5} z={147} size={12}>VIP</FaceText>
  </g>
}

function PowerTransformer({ interactive }) {
  return <g {...interactive}>
    <Prism u={493} v={-112} z={8} length={106} width={79} height={10} fill={colors.darkSide} top={colors.side}/>
    <Prism u={500} v={-105} z={24} length={92} width={65} height={93}/>
    <Prism u={497} v={-108} z={117} length={98} width={71} height={7}/>
    {Array.from({ length: 7 }, (_, index) => <Prism key={index} u={508 + index * 12} v={-39} z={35} length={4} width={8} height={58} fill={colors.side} top={colors.body} side={colors.sage}/>)}
    {[512, 546, 580].map(u => <g key={u}>
      <AxialCylinder start={[u, -78, 124]} end={[u, -78, 153]} radius={3} fill={colors.refractory} cap={colors.top} dark={colors.side}/>
      {[130, 138, 146].map(z => <polygon key={z} points={points(circle(u, -78, z, 5.6))} fill={colors.top}/>)}
      <AxialCylinder start={[u, -78, 153]} end={[u, -78, 160]} radius={2} fill={colors.darkSide} cap={colors.darkSide}/>
    </g>)}
    <polygon points={points([[530, -39.5, 97], [564, -39.5, 97], [564, -39.5, 111], [530, -39.5, 111]])} fill={colors.top}/>
    <FaceText u={533} v={-39.2} z={101} size={7}>20 kV</FaceText>
  </g>
}

const furnaceCenters = [
  { number: 2, u: -110, v: 0 },
  { number: 1, u: 110, v: 0 },
]

const annotations = {
  'furnace-1': { anchor: [134, 28, 76], label: [760, 620] },
  'furnace-2': { anchor: [-86, 28, 76], label: [130, 330] },
  'extraction-1': { anchor: hoodPoint(110, 0, 25, 15, 157), label: [620, 70] },
  'extraction-2': { anchor: hoodPoint(-110, 0, 25, 15, 157), label: [180, 70] },
  'lift-1': { anchor: [176, -22, 90], label: [810, 200] },
  'lift-2': { anchor: [-44, -22, 90], label: [210, 560] },
  'frame-1': { anchor: [171, 35, 85], label: [570, 735] },
  'frame-2': { anchor: [-49, 35, 85], label: [130, 430] },
  vip: { anchor: [355, -53, 100], label: [1050, 280] },
  'transformer-20kv': { anchor: [546, -39, 78], label: [1100, 760] },
}

const componentFor = (components, code) => components.find(component => (component.code ?? component.id) === code)
const nameFor = (components, code) => fusionComponents.find(component => component.code === code)?.name ?? componentFor(components, code)?.name ?? code

export function FusionAssembly({ components = [], selectedCode = null, onSelect, disabled = false, detailId = 'fusion-component-detail' } = {}) {
  const [hoveredCode, setHoveredCode] = useState(null)
  const [focusedCode, setFocusedCode] = useState(null)
  const interactive = code => {
    if (typeof onSelect !== 'function') return {}
    return {
      role: 'button',
      tabIndex: disabled ? -1 : 0,
      'aria-label': nameFor(components, code),
      'aria-pressed': selectedCode === code,
      'aria-controls': detailId,
      'aria-disabled': disabled || undefined,
      className: `cv-part fusion-part${selectedCode === code ? ' selected' : ''}${!disabled && (hoveredCode === code || focusedCode === code) ? ' is-highlighted' : ''}`,
      onPointerEnter: () => { if (!disabled) setHoveredCode(code) },
      onPointerLeave: () => setHoveredCode(current => current === code ? null : current),
      onFocus: () => { if (!disabled) setFocusedCode(code) },
      onBlur: () => setFocusedCode(current => current === code ? null : current),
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
      <FurnaceFrame {...furnace} section="base" interactive={interactive(`frame-${furnace.number}`)}/>
      {/* The far cylinder is painted first, so the vessel occludes it correctly. */}
      <TiltCylinders {...furnace} sides={[-1]} interactive={interactive(`lift-${furnace.number}`)}/>
      <FurnaceFrame {...furnace} section="far" interactive={interactive(`frame-${furnace.number}`)}/>
      <Furnace {...furnace} interactive={interactive(`furnace-${furnace.number}`)}/>
      <FurnaceFrame {...furnace} section="near" interactive={interactive(`frame-${furnace.number}`)}/>
      <TiltCylinders {...furnace} sides={[1]} interactive={interactive(`lift-${furnace.number}`)}/>
      <ExtractionHood {...furnace} interactive={interactive(`extraction-${furnace.number}`)}/>
    </g>)}
    <VipCabinet interactive={interactive('vip')}/>
    <PowerTransformer interactive={interactive('transformer-20kv')}/>
  </g>
}

export default function FusionSketch({ components = [], selectedCode = null, onSelect, disabled = false, detailId = 'fusion-component-detail' }) {
  return <svg viewBox="0 0 1260 820" role="group" aria-label="Vue isométrique des fours de fusion, four 1 à droite et four 2 à gauche, avec leurs châssis, couvercles, vérins et, à droite, le VIP et le transformateur 20 kV">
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
