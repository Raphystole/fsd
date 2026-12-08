import EquipmentCallouts from './EquipmentCallout'
import { sk60Components } from '../data/equipmentCatalog'

const colors = {
  outline: '#727d75',
  light: '#f2f1e8',
  body: '#e2e2d7',
  side: '#c2c8bc',
  steel: '#a9b6ad',
  dark: '#53645f',
  motor: '#537b8e',
  motorSide: '#3c5c70',
  motorTop: '#7596a4',
  pipe: '#669579',
  yellow: '#dfad39',
  yellowSide: '#b98122',
  yellowTop: '#f0c755',
}

const quarter = Math.PI / 4
const radius = 87
const halfLength = 69
const rotorOffset = 65
const rotorDepth = 3
const motorDepth = 59
const motorHeight = 30
const reducerFaceDepth = 68
const frontStart = -quarter
const frontEnd = 3 * quarter
const projectionScale = Math.sqrt(3) / 2

function project([x, y, z]) {
  const sx = 335 + (x - y) * projectionScale
  const sy = 360 + (x + y) / 2 - z
  return [Number(sx.toFixed(2)), Number(sy.toFixed(2))]
}

const points = vertices => vertices.map(vertex => project(vertex).join(',')).join(' ')

function arc(center, r, from, to, steps) {
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = from + (to - from) * index / steps
    return [center[0] + r * Math.cos(angle), center[1] + r * Math.sin(angle), center[2]]
  })
}

function chamberEdge(z, r, half) {
  const left = [-halfLength, 0, z]
  const right = [halfLength, 0, z]
  if (half === 'front') {
    return [
      ...arc(right, r, frontStart, Math.PI / 2, 24),
      ...arc(left, r, Math.PI / 2, frontEnd, 12),
    ]
  }
  return [
    ...arc(left, r, frontEnd, 3 * Math.PI / 2, 24),
    ...arc(right, r, -Math.PI / 2, frontStart, 12),
  ]
}

function chamberRing(z, r) {
  return [...chamberEdge(z, r, 'front'), ...chamberEdge(z, r, 'rear')]
}

const rearRoof = chamberEdge(229, radius, 'rear')
const roofCut = [rearRoof[0], rearRoof.at(-1)]

function ChamberWall({ bottom, top, r = radius, half = 'front', fill = colors.body }) {
  return <polygon points={points([
    ...chamberEdge(top, r, half), ...chamberEdge(bottom, r, half).reverse(),
  ])} fill={fill} />
}

function Box({ x, y, z, length, depth, height, face = colors.body, side = colors.side, top = colors.light }) {
  const right = x + length
  const front = y + depth
  const upper = z + height
  return <g>
    <polygon points={points([[x, front, z], [right, front, z], [right, front, upper], [x, front, upper]])} fill={face} />
    <polygon points={points([[right, y, z], [right, front, z], [right, front, upper], [right, y, upper]])} fill={side} />
    <polygon points={points([[x, y, upper], [right, y, upper], [right, front, upper], [x, front, upper]])} fill={top} />
  </g>
}

function Column({ x, y, z, height, r, fill = colors.body, cap = colors.light }) {
  const top = [x, y, z + height]
  const bottom = [x, y, z]
  return <g>
    <polygon points={points([...arc(top, r, frontStart, frontEnd, 32), ...arc(bottom, r, frontStart, frontEnd, 32).reverse()])} fill={fill} />
    <polygon points={points(arc(top, r, 0, 2 * Math.PI, 48))} fill={cap} />
  </g>
}

function Foot({ x, y }) {
  return <g>
    <Box x={x - 7} y={y - 6} z={0} length={36} depth={33} height={4} />
    <Box x={x} y={y} z={4} length={22} depth={20} height={72} />
  </g>
}

function Motor() {
  // The common shaft runs along x between the two reducers.
  const onRing = (x, r, angle) => [x, motorDepth + r * Math.cos(angle), motorHeight + r * Math.sin(angle)]
  const ring = (x, r, from, to) => Array.from({ length: 25 }, (_, i) => (
    onRing(x, r, from + (to - from) * i / 24)
  ))
  const cylinder = (start, end, r, fill, cap) => <g>
    <polygon points={points([
      ...ring(start, r, frontStart, frontEnd), ...ring(end, r, frontStart, frontEnd).reverse(),
    ])} fill={fill} />
    <polygon points={points(ring(end, r, 0, 2 * Math.PI))} fill={cap} />
  </g>
  return <g>
    {cylinder(-43, 43, 7, colors.dark, colors.steel)}
    {cylinder(-35, -27, 17, colors.steel, colors.side)}
    {cylinder(-27, 27, 15, colors.steel, colors.side)}
    {[-.5, -.15, .2, .55, .9, 1.25].map(angle => (
      <polyline key={angle} points={points([onRing(-27, 15, angle), onRing(27, 15, angle)])} fill="none" />
    ))}
    {cylinder(27, 35, 17, colors.steel, colors.side)}
    {cylinder(35, 43, 7, colors.dark, colors.steel)}
  </g>
}

function Reducer({ x }) {
  return <g>
    <Box x={x - 27} y={rotorDepth - 17} z={13} length={54} depth={84} height={4} face={colors.steel} />
    <Box x={x - 24} y={rotorDepth - 14} z={17} length={48} depth={79} height={31}
      face={colors.motor} side={colors.motorSide} top={colors.motorTop} />
    <Column x={x} y={rotorDepth} z={48} height={27} r={13} fill={colors.dark} />
    <Box x={x - 15} y={reducerFaceDepth} z={20} length={30} depth={4} height={20}
      face={colors.motor} side={colors.motorSide} top={colors.motorTop} />
  </g>
}

function Extraction() {
  const base = [[-57, -56, 229], [58, -56, 229], [58, 27, 229], [-57, 27, 229]]
  const top = [[-28, -40, 278], [28, -40, 278], [28, 15, 278], [-28, 15, 278]]
  return <g>
    <polygon points={points([base[3], base[2], top[2], top[3]])} fill={colors.body} />
    <polygon points={points([base[1], base[2], top[2], top[1]])} fill={colors.side} />
    <polygon points={points(top)} fill={colors.light} />
    <Column x={0} y={-11} z={278} height={63} r={23} />
    <Column x={0} y={-11} z={339} height={5} r={25} cap={colors.steel} />
  </g>
}

function Hatch({ x, z, length, height }) {
  const y = radius + 2
  const handleX = x + length - 8
  return <g>
    <Box x={x} y={y - 3} z={z} length={length} depth={6} height={height} face={colors.light} />
    {[.2, .8].map(offset => <Box key={offset} x={x - 3} y={y + 3} z={z + height * offset}
      length={6} depth={3} height={5} face={colors.steel} />)}
    <polyline points={points([[handleX, y + 3, z + height / 2 - 4], [handleX, y + 3, z + height / 2 + 4]])}
      fill="none" stroke={colors.dark} strokeWidth="2.5" />
  </g>
}

function SandInlet() {
  const lipHeight = 232
  const lipX = 205
  const backAngle = -.62
  const frontAngle = .33
  // The inner edge follows the curve of the carter at roof height.
  const rim = arc([halfLength, 0, lipHeight], radius, backAngle, frontAngle, 12)
  const backLip = [lipX, rim[0][1], lipHeight]
  const frontLip = [lipX, rim.at(-1)[1], lipHeight]
  const rearOutlet = [155, -35, 134]
  const frontOutlet = [155, 16, 134]
  const wallOutlet = [halfLength + Math.sqrt(radius ** 2 - frontOutlet[1] ** 2) - 1, frontOutlet[1], frontOutlet[2]]
  const innerRim = arc([halfLength, 0, lipHeight], radius + 4, backAngle + .065, frontAngle - .065, 12)
  const innerBackLip = [lipX - 4, innerRim[0][1], lipHeight]
  const innerFrontLip = [lipX - 4, innerRim.at(-1)[1], lipHeight]
  return <g>
    <polygon points={points([rim.at(-1), frontLip, frontOutlet, wallOutlet])} fill={colors.body} />
    <polygon points={points([backLip, frontLip, frontOutlet, rearOutlet])} fill={colors.side} />
    <polygon points={points([...rim, frontLip, backLip])} fill={colors.light} />
    <polygon points={points([...innerRim, innerFrontLip, innerBackLip])} fill={colors.dark} />
    <polygon points={points([...innerRim.slice(0, 4), [187, innerRim[3][1], lipHeight], innerBackLip])}
      fill={colors.steel} stroke="none" />
  </g>
}

function Pipework() {
  return <g stroke={colors.pipe} strokeWidth="3" fill="none">
    {[0, 7, 14].map(offset => <polyline key={offset} points={points([
      [56 + offset, 87, 126], [56 + offset, 90, 87], [75 + offset, 86, 87],
      [75 + offset, 86, 66], [86 + offset, 84, 57],
    ])} />)}
  </g>
}

function Enclosure() {
  return <g>
    <ChamberWall bottom={72} top={123} r={90} />
    <ChamberWall bottom={123} top={229} />
    <polygon points={points([
      ...arc([halfLength, 0, 229], radius, frontStart, Math.PI / 2, 24),
      ...arc([halfLength, 0, 123], radius, frontStart, Math.PI / 2, 24).reverse(),
    ])} fill={colors.side} />
    <polygon points={points(chamberRing(229, radius))} fill={colors.light} />
    <polyline points={points(chamberEdge(79, 90, 'front'))} fill="none" />
    {[-60, 5, 63].map(x => <polyline key={x} points={points([[x, 87, 124], [x, 87, 229]])}
      fill="none" stroke={colors.steel} />)}
    <Hatch x={-28} z={143} length={64} height={62} />
    <Hatch x={-62} z={88} length={48} height={25} />
    <Hatch x={-4} z={88} length={48} height={25} />
    <Pipework />
  </g>
}

function Rotor({ x, angle }) {
  const y = rotorDepth
  const armPoint = (theta, r, z, width = 0) => [
    x + Math.cos(theta) * r - Math.sin(theta) * width,
    y + Math.sin(theta) * r + Math.cos(theta) * width,
    z,
  ]
  const arms = [angle, angle + 2 * Math.PI / 3, angle + 4 * Math.PI / 3]
    .sort((a, b) => Math.cos(a) + Math.sin(a) - Math.cos(b) - Math.sin(b))
  return <g>
    <Column x={x} y={y} z={75} height={5} r={25} cap={colors.yellow} fill={colors.yellowSide} />
    <Column x={x} y={y} z={80} height={40} r={12} fill={colors.yellowSide} cap={colors.yellow} />
    {arms.map(theta => (
      <g key={theta}>
        <polygon points={points([armPoint(theta, 16, 113, 4), armPoint(theta, 55, 113, 4),
          armPoint(theta, 55, 113, -4), armPoint(theta, 16, 113, -4)])} fill={colors.yellowTop} />
        <polygon points={points([armPoint(theta, 46, 113, 4), armPoint(theta, 56, 113, 4),
          armPoint(theta, 54, 80, 4), armPoint(theta, 45, 80, 4)])} fill={colors.yellowSide} />
        <polygon points={points([armPoint(theta, 44, 79, 9), armPoint(theta, 57, 79, 9),
          armPoint(theta, 59, 79, -7), armPoint(theta, 46, 79, -7)])} fill={colors.yellowTop} />
      </g>
    ))}
    <Column x={x} y={y} z={111} height={15} r={23} fill={colors.yellow} cap={colors.yellowTop} />
    <polygon points={points([[x, y, 154], ...arc([x, y, 126], 23, frontStart, frontEnd, 32)])} fill={colors.yellowTop} />
    <polygon points={points([[x, y, 154], ...arc([x, y, 126], 23, frontStart, 0, 8)])} fill={colors.yellow} stroke="none" />
  </g>
}

function Cutaway() {
  const belowRoof = ([x, y, z]) => [x, y, z - 4]
  return <g>
    <polygon points={points(chamberRing(75, radius))} fill={colors.light} />
    <ChamberWall bottom={72} top={123} r={90} half="rear" />
    <ChamberWall bottom={123} top={229} half="rear" fill={colors.side} />
    <Rotor x={-rotorOffset} angle={.34} />
    <Rotor x={rotorOffset} angle={.85} />
    <ChamberWall bottom={72} top={87} r={90} />
    <polygon points={points([
      ...chamberEdge(87, 90, 'front'), ...chamberEdge(87, 84, 'front').reverse(),
    ])} fill={colors.light} />
    <polygon points={points([...roofCut, ...roofCut.map(belowRoof).reverse()])} fill={colors.steel} />
    <polygon points={points(rearRoof)} fill={colors.light} />
  </g>
}

const callouts = {
  'tourbillon-1': { anchor: [-rotorOffset, rotorDepth, 138], label: [55, 155], interiorOnly: true },
  'tourbillon-2': { anchor: [rotorOffset, rotorDepth, 138], label: [650, 228], interiorOnly: true },
  'reducteur-1': { anchor: [-rotorOffset, reducerFaceDepth + 4, 30], label: [55, 270] },
  'reducteur-2': { anchor: [rotorOffset, reducerFaceDepth + 4, 30], label: [570, 395] },
  moteur: { anchor: [0, motorDepth + 15, motorHeight], label: [143, 438] },
}

export default function Sk60Sketch({ interior = false, onSelect, components = [], selectedCode, detailId, disabled = false, ...props }) {
  const showCallouts = typeof onSelect === 'function'
  return <svg viewBox={showCallouts ? '-65 -24 835 502' : '135 -30 470 500'} role={showCallouts ? 'group' : 'img'}
    aria-label={interior ? 'SK60 en coupe' : 'SK60 en vue extérieure'} {...props}>
    <g stroke={colors.outline} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
      <Foot x={-119} y={-48} />
      <Foot x={99} y={-49} />
      <Foot x={-115} y={59} />
      <Reducer x={-rotorOffset} />
      <Motor />
      <Reducer x={rotorOffset} />
      <Foot x={103} y={57} />
      {interior ? <Cutaway /> : <Enclosure />}
      <Extraction />
      {!interior && <SandInlet />}
    </g>
    {showCallouts && <EquipmentCallouts controls={detailId} disabled={disabled} onSelect={onSelect} items={sk60Components.flatMap(({ code, name }, index) => {
      const { anchor, label, interiorOnly } = callouts[code]
      if (interiorOnly && !interior) return []
      return [{ code, number: index + 1, name, position: project(anchor), label,
        life: components.find(component => component.code === code)?.life, selected: selectedCode === code }]
    })}/>}
  </svg>
}
