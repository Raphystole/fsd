import EquipmentCallouts from './EquipmentCallout'
import { bmdAspirationComponents } from '../data/equipmentCatalog'

const colors = {
  outline: '#727d75',
  light: '#eef0e9',
  body: '#d9ded6',
  side: '#aeb8af',
  steel: '#939f97',
  dark: '#4d5d55',
  duct: '#c4cdc5',
  fan: '#668994',
  fanSide: '#486a76',
  railing: '#b59a59',
}

const projectionScale = Math.sqrt(3) / 2
const axisIndex = { x: 0, y: 1, z: 2 }
const crossSectionAxes = { x: [1, 2], y: [0, 2], z: [0, 1] }
const chimney = { x: -217, y: 12, radius: 16 }
const turbineInlet = { x: -134, y: 44, z: 41, radius: 14 }
const suctionOutlet = { x: -123, halfWidth: 13 }
const manifold = { y: 75, z: 281, radius: 7 }

function project([x, y, z]) {
  return [440 + (x - y) * projectionScale, 365 + (x + y) / 2 - z].map(value => Number(value.toFixed(2)))
}

const points = vertices => vertices.map(vertex => project(vertex).join(',')).join(' ')

function rectangle(x, y, z, width, depth) {
  return [[x, y, z], [x + width, y, z], [x + width, y + depth, z], [x, y + depth, z]]
}

function Shell({ lower, upper, face = colors.body, side = colors.side, top }) {
  return <g>
    <polygon points={points([lower[3], lower[2], upper[2], upper[3]])} fill={face}/>
    <polygon points={points([lower[1], lower[2], upper[2], upper[1]])} fill={side}/>
    {top && <polygon points={points(upper)} fill={top}/>}
  </g>
}

function Box({ x, y, z, width, depth, height, face, side, top = colors.light }) {
  return <Shell lower={rectangle(x, y, z, width, depth)} upper={rectangle(x, y, z + height, width, depth)}
    face={face} side={side} top={top}/>
}

function ring(origin, axis, distance, radius, from = 0, to = Math.PI * 2) {
  return Array.from({ length: 33 }, (_, index) => {
    const angle = from + (to - from) * index / 32
    const point = [...origin]
    const [u, v] = crossSectionAxes[axis]
    point[axisIndex[axis]] += distance
    point[u] += radius * Math.cos(angle)
    point[v] += radius * Math.sin(angle)
    return point
  })
}

function Cylinder({ origin, axis, length, radius, fill = colors.duct, cap = colors.light }) {
  const visibleRing = distance => ring(origin, axis, distance, radius, -Math.PI / 4, 3 * Math.PI / 4)
  return <g>
    <polygon points={points([...visibleRing(0), ...visibleRing(length).reverse()])} fill={fill}/>
    <polygon points={points(ring(origin, axis, length, radius))} fill={cap}/>
  </g>
}

function Chimney() {
  const { x, y, radius } = chimney
  return <g>
    <Box x={x - 23} y={y - 23} z={0} width={46} depth={46} height={5} face={colors.steel}/>
    {[[5, 21], [25, 107], [111, 193], [197, 260]].map(([start, end]) => <g key={start}>
      <Cylinder origin={[x, y, start]} axis="z" length={end - start} radius={radius}/>
      <polyline points={points([[x - 3, y + 15, start + 2], [x - 3, y + 15, end - 2]])}
        fill="none" stroke={colors.light} strokeWidth="2.5"/>
      <Cylinder origin={[x, y, end]} axis="z" length={4} radius={18.5} fill={colors.steel} cap={colors.duct}/>
    </g>)}
    <Cylinder origin={[x, y, 264]} axis="z" length={5} radius={18.5} fill={colors.steel}/>
    <polygon points={points(ring([x, y, 269], 'z', 0, 14.5))} fill={colors.dark}/>
  </g>
}

function SuctionDuct() {
  const { x, halfWidth } = suctionOutlet
  const { y, z } = turbineInlet
  const back = y - halfWidth
  const front = y + halfWidth
  const outer = [[-43, 274], [-101, 274], [-114, 267], [-119, 256], [-119, 69],
    [-120, 60], [x, z + halfWidth]]
  const inner = [[x, z - halfWidth], [-113, 34], [-101, 47], [-93, 65],
    [-93, 242], [-88, 248], [-43, 248]]
  const profile = [...outer, ...inner]
  const atDepth = (section, y) => section.map(([x, z]) => [x, y, z])
  const visibleEdges = [
    { edge: outer.slice(0, 4), fill: colors.light },
    { edge: outer.slice(-3), fill: colors.light },
    { edge: inner, fill: colors.steel },
  ]
  return <g>
    {visibleEdges.map(({ edge, fill }) => <polygon key={edge[0].join(',')}
      points={points([...atDepth(edge, back), ...atDepth(edge, front).reverse()])} fill={fill}/>)}
    <polygon points={points(atDepth(profile, front))} fill={colors.duct}/>
  </g>
}

function TurbineInletAdapter() {
  const { x, y, z, radius } = turbineInlet
  const { x: ductX, halfWidth } = suctionOutlet
  const frontBottom = [ductX, y + halfWidth, z - halfWidth]
  const frontTop = [ductX, y + halfWidth, z + halfWidth]
  const backTop = [ductX, y - halfWidth, z + halfWidth]
  const arc = (from, to) => ring([x, y, z], 'x', 0, radius, from, to)
  return <g>
    <polygon points={points([...arc(Math.PI / 4, 3 * Math.PI / 4), backTop, frontTop])} fill={colors.light}/>
    <polygon points={points([...arc(-Math.PI / 4, Math.PI / 4), frontTop, frontBottom])} fill={colors.duct}/>
  </g>
}

function DischargeDuct({ outlet }) {
  const [[x, y, z], , [right, front]] = outlet
  const width = right - x
  const depth = front - y
  const lower = rectangle(x, y, z + 20, width, depth)
  // The sloped duct meets the stack directly along its curved wall.
  const chimneySeam = (from, to) =>
    ring([chimney.x, chimney.y, 177], 'z', 0, chimney.radius, from, to)
      .map(([px, py, pz]) => [px, py, pz + (py - chimney.y) / 4])
  const seamCorner = Math.PI / 18
  const frontSeam = chimneySeam(seamCorner, 4 * Math.PI / 9)
  const sideSeam = chimneySeam(-Math.PI / 4, seamCorner)

  return <g>
    <Box x={x} y={y} z={z} width={width} depth={depth} height={6}
      face={colors.fan} side={colors.fanSide} top={colors.fan}/>
    <Box x={x + 1} y={y + 1} z={z + 6} width={width - 2} depth={depth - 2} height={14}
      face={colors.steel} side={colors.outline}/>
    {[z + 6, z + 18].map(flangeZ => (
      <Box key={flangeZ} x={x - 1} y={y - 1} z={flangeZ} width={width + 2} depth={depth + 2} height={2}
        face={colors.side} side={colors.steel} top={colors.duct}/>
    ))}
    <polygon points={points([lower[3], lower[2], ...frontSeam])} fill={colors.duct}/>
    <polygon points={points([lower[2], lower[1], ...sideSeam])} fill={colors.side}/>
  </g>
}

function Turbine() {
  const { y, z } = turbineInlet
  const casingArc = x => ring([x, y, z], 'x', 0, 31, 2.45, 7.12)
  const outlet = rectangle(-173, 21, 81, 34, 35)
  const outletTop = x => [[x, outlet[2][1], outlet[2][2]], [x, outlet[1][1], outlet[1][2]]]
  const far = -173
  const near = -139
  const arcAtFace = casingArc(near)
  const visibleWall = x => [...casingArc(x).slice(18), ...outletTop(x)]
  return <g>
    <Box x={-222} y={12} z={0} width={104} depth={68} height={5} face={colors.steel}/>
    <Box x={-206} y={27} z={5} width={24} depth={34} height={20} face={colors.fanSide}/>
    <Box x={far} y={26} z={5} width={near - far} depth={37} height={10} face={colors.fanSide}/>
    <Cylinder origin={[-214, y, z]} axis="x" length={28} radius={14} fill={colors.fanSide} cap={colors.fan}/>
    {[-210, -205, -200, -195, -190].map(x => <polyline key={x}
      points={points(ring([x, y, z], 'x', 0, 14, -Math.PI / 4, 3 * Math.PI / 4))} fill="none" stroke={colors.fan}/>)}
    <Cylinder origin={[-186, y, z]} axis="x" length={15} radius={9} fill={colors.steel}/>
    <polygon points={points([...visibleWall(far), ...visibleWall(near).reverse()])} fill={colors.fanSide}/>
    <polygon points={points([...arcAtFace, ...outletTop(near)])} fill={colors.fan}/>
    <DischargeDuct outlet={outlet}/>
    <Cylinder origin={[near, y, z]} axis="x" length={5} radius={19} fill={colors.dark} cap={colors.steel}/>
  </g>
}

function Post({ x, y }) {
  return <g>
    <Box x={x - 5} y={y - 5} z={0} width={24} depth={24} height={4} face={colors.steel}/>
    <Box x={x} y={y} z={4} width={13} depth={13} height={303} face={colors.steel} side={colors.dark}/>
  </g>
}

function Hopper() {
  const wide = rectangle(-37, -49, 184, 176, 105)
  const outlet = rectangle(36, 1, 58, 30, 20)
  const [, topY, topZ] = wide[2]
  const [, outletY, outletZ] = outlet[2]
  const hatchPoint = (x, z) => {
    const heightRatio = (z - outletZ) / (topZ - outletZ)
    return [x, outletY + heightRatio * (topY - outletY) + 1, z]
  }
  return <g>
    <Shell upper={wide} lower={outlet}/>
    <polygon points={points([hatchPoint(31, 115), hatchPoint(70, 115), hatchPoint(70, 150), hatchPoint(31, 150)])} fill={colors.light}/>
    <polyline points={points([hatchPoint(33, 134), hatchPoint(42, 134), hatchPoint(42, 128)])} fill="none" stroke={colors.dark} strokeWidth="2.5"/>
  </g>
}

function Bonbonne() {
  const { y, z, radius } = manifold
  return <g>
    <Cylinder origin={[-24, y, z]} axis="x" length={148} radius={radius} fill={colors.steel}/>
    {[-10, 13, 36, 59, 82, 105].map(x => <g key={x}>
      <Cylinder origin={[x, y + 5, z]} axis="y" length={6} radius={3.6} fill={colors.dark} cap={colors.steel}/>
      <Cylinder origin={[x, y + 11, z]} axis="y" length={2} radius={4.5} fill={colors.steel} cap={colors.duct}/>
    </g>)}
  </g>
}

function Collector() {
  const railingCorners = [[-49, 57], [146, 57], [146, -50], [-49, -50]]
  const railingPosts = [...railingCorners, [16, 57], [81, 57], [146, 4], [16, -50], [81, -50], [-49, 4]]

  return <g>
    <Post x={-54} y={-64}/>
    <Post x={139} y={-64}/>
    <Hopper/>
    <Box x={-46} y={-56} z={184} width={194} depth={115} height={121}/>
    {[-33, 26, 85].map(x => <Box key={x} x={x} y={59} z={204} width={52} depth={3} height={67} face={colors.light}/>)}
    <Box x={-53} y={-63} z={301} width={207} depth={130} height={7} face={colors.steel}/>
    <Box x={-53} y={59} z={184} width={207} depth={10} height={9} face={colors.steel}/>
    <Box x={-53} y={59} z={166} width={207} depth={8} height={6} face={colors.steel}/>
    <Post x={-54} y={58}/>
    <Post x={139} y={58}/>
    <Bonbonne/>
    <g fill="none" stroke={colors.railing} strokeWidth="2.6">
      {[323, 341].map(z => <polygon key={z} points={points(railingCorners.map(([x, y]) => [x, y, z]))}/>)}
      {railingPosts.map(([x, y]) => (
        <polyline key={`${x},${y}`} points={points([[x, y, 308], [x, y, 341]])}/>
      ))}
    </g>
  </g>
}

const callouts = {
  aspiration: { position: project([71, 62, 233]), label: [699, 148] },
  bonbonne: { position: project([56, manifold.y + manifold.radius, manifold.z]), label: [685, 25] },
  turbine: { position: project([-150, 58, 34]), label: [101, 298] },
}

export default function BmdAspirationSketch({ onSelect, components = [], selectedCode, detailId, disabled = false, ...props }) {
  const showCallouts = typeof onSelect === 'function'
  return <svg viewBox={showCallouts ? '14 -44 789 543' : '172 -36 479 535'} role={showCallouts ? 'group' : 'img'}
    aria-label="Aspiration BMD en isométrie avec la conduite reliant le caisson à la turbine latérale" {...props}>
    <g stroke={colors.outline} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
      <Chimney/>
      <Turbine/>
      <TurbineInletAdapter/>
      <SuctionDuct/>
      <Collector/>
    </g>
    {showCallouts && <EquipmentCallouts controls={detailId} disabled={disabled} onSelect={onSelect}
      items={bmdAspirationComponents.filter(({ code }) => Object.hasOwn(callouts, code)).map(({ code, name }, index) => ({
        code, name, number: index + 1, ...callouts[code], life: components.find(component => component.code === code)?.life,
        selected: selectedCode === code,
      }))}/>}
  </svg>
}
