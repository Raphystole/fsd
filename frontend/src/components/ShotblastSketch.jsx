const colors = {
  line: '#59675a',
  green: '#748673',
  greenSide: '#5e705f',
  greenTop: '#9aa998',
  roofSlope: '#879985',
  frame: '#879688',
  steel: '#b5bdb2',
  dark: '#3d4840',
  rubber: '#2f3532',
  mesh: '#b1b7ab',
  meshPin: '#738075',
  turbine: '#69746d',
  turbineSide: '#505b55',
  yellow: '#c0a46a',
  yellowSide: '#9d824d',
}

const scale = Math.sqrt(3) / 2
const project = ([x, y, z]) => `${((x - y) * scale).toFixed(2)},${((x + y) / 2 - z).toFixed(2)}`
const points = vertices => vertices.map(project).join(' ')

const roofHeight = 181
const roofEaveHeight = 168
const casingBack = 3
const casingFront = 111
const roofBack = 23
const roofFront = 91
const casingLength = 322
const casingBase = 95
const beltHeight = 116
const portal = { back: 16, front: 103, top: 153 }
const distributor = { x: 124, y: roofBack, z: roofHeight, length: 82, depth: 90 - roofBack, height: 303 - roofHeight }
const distributorRight = distributor.x + distributor.length
const distributorFront = distributor.y + distributor.depth
const turbines = [
  { x: 306, rear: true, supply: [[distributorRight, 28, 225], [238, 20, 220], [270, 3, 214]] },
  { x: 43, supply: [[132, distributorFront, 225], [102, 94, 221], [72, 105, 212]] },
  { x: 267, supply: [[distributorRight, 72, 225], [219, 88, 221], [236, 105, 212]] },
]
const doorTop = 145
const accessDoors = [
  { x: 16, bottom: 105, length: 34 },
  { x: 73, bottom: 105, length: 34 },
  { x: 128, bottom: 67, length: 60 },
  { x: 215, bottom: 105, length: 34 },
  { x: 272, bottom: 105, length: 34 },
]

function Block({ x, y, z, length, depth, height, front = colors.green, side = colors.greenSide, top = colors.greenTop, transform = point => point }) {
  const end = x + length
  const near = y + depth
  const upper = z + height
  const facePoints = vertices => points(vertices.map(transform))
  return <g>
    <polygon points={facePoints([[end, y, z], [end, near, z], [end, near, upper], [end, y, upper]])} fill={side}/>
    <polygon points={facePoints([[x, near, z], [end, near, z], [end, near, upper], [x, near, upper]])} fill={front}/>
    <polygon points={facePoints([[x, y, upper], [x, near, upper], [end, near, upper], [end, y, upper]])} fill={top}/>
  </g>
}

function Leg({ x, y, height }) {
  return <g>
    <Block x={x - 4} y={y - 3} z={0} length={19} depth={17} height={3} front={colors.frame}/>
    <Block x={x} y={y} z={3} length={11} depth={11} height={height - 3} front={colors.frame}/>
  </g>
}

function MeshBelt({ extension = false }) {
  const leftEnd = -112
  const rightEnd = 486
  const start = extension ? casingLength : leftEnd
  const end = extension ? rightEnd : casingLength
  const farEdge = 24
  const nearEdge = 93
  const drumRadius = 10
  const drumHeight = beltHeight - drumRadius
  const bottom = drumHeight - drumRadius
  const topEdge = (x, y) => [x, y, beltHeight]
  const legX = extension ? end - 10 : start + 14
  const onDrum = (x, y, direction, angle) => [
    x + direction * drumRadius * Math.sin(angle), y, drumHeight + drumRadius * Math.cos(angle),
  ]
  const wrap = (x, y, direction, sweep) => Array.from({ length: 13 }, (_, index) => onDrum(x, y, direction, sweep * index / 12))
  const visibleSurface = y => [
    ...(extension ? [topEdge(start, y)] : wrap(start, y, -1, Math.PI / 4).reverse()),
    ...(extension ? wrap(end, y, 1, 3 * Math.PI / 4) : [topEdge(end, y)]),
  ]
  const side = extension ? [topEdge(start, nearEdge), ...wrap(end, nearEdge, 1, Math.PI), [start, nearEdge, bottom]] : [
    topEdge(end, nearEdge), [end, nearEdge, bottom], ...wrap(start, nearEdge, -1, Math.PI).reverse(),
  ]
  const onMesh = (x, y) => {
    if (x < leftEnd) return onDrum(leftEnd, y, -1, (leftEnd - x) / drumRadius)
    if (x > rightEnd) return onDrum(rightEnd, y, 1, (x - rightEnd) / drumRadius)
    return topEdge(x, y)
  }
  const meshStart = extension ? start : start - drumRadius * Math.PI / 4
  const meshEnd = extension ? end + drumRadius * 3 * Math.PI / 4 : end
  const wirePitch = 6
  const firstWire = Math.ceil((meshStart + 2 - leftEnd) / wirePitch)
  const lastWire = Math.floor((meshEnd - 2 - leftEnd) / wirePitch)
  const wires = Array.from({ length: lastWire - firstWire + 1 }, (_, index) => firstWire + index)
  const stitchPitch = 7
  const stitches = Array.from({ length: Math.ceil((nearEdge - farEdge) / stitchPitch) }, (_, index) => farEdge + index * stitchPitch)
  const chainPitch = 10
  const chainStart = leftEnd + Math.ceil((start + 5 - leftEnd) / chainPitch) * chainPitch
  const links = Array.from({ length: Math.floor((end - 5 - chainStart) / chainPitch) + 1 }, (_, index) => chainStart + index * chainPitch)
  return <g>
    <Leg x={legX} y={farEdge - 4} height={bottom}/>
    <Leg x={legX} y={nearEdge - 4} height={bottom}/>
    <Block x={start} y={farEdge - 4} z={bottom - 1} length={end - start} depth={4} height={6} front={colors.frame}/>
    <polygon points={points(side)} fill={colors.dark}/>
    <polygon points={points([...visibleSurface(farEdge), ...visibleSurface(nearEdge).reverse()])} fill={colors.dark}/>
    <g fill="none">
      {wires.map(index => {
        const x = leftEnd + index * wirePitch
        const lean = index % 2 === 0 ? 1 : -1
        const spiral = stitches.flatMap(y => [
          onMesh(x - 1.8 * lean, y),
          onMesh(x + 1.8 * lean, y + 2.3),
          onMesh(x + 1.8 * lean, y + 4.7),
        ])
        return <g key={index}>
          <polyline points={points([onMesh(x, farEdge), onMesh(x, nearEdge)])} stroke={colors.meshPin} strokeWidth=".55"/>
          <polyline points={points([...spiral, onMesh(x - 1.8 * lean, nearEdge)])} stroke={colors.mesh} strokeWidth=".95"/>
        </g>
      })}
      {links.map(x => (
        <g key={x}>
          <polyline points={points([[x - 3, nearEdge, beltHeight - 5], [x + 3, nearEdge, beltHeight - 5]])}
            stroke={colors.meshPin} strokeWidth="4"/>
          <polyline points={points([[x - .5, nearEdge, beltHeight - 5], [x + .5, nearEdge, beltHeight - 5]])}
            stroke={colors.mesh} strokeWidth="1.5"/>
        </g>
      ))}
    </g>
    <Block x={start} y={nearEdge} z={bottom - 1} length={end - start} depth={5} height={6} front={colors.frame}/>
  </g>
}

function Cabinet() {
  const sillFront = 119
  const endHeight = casingBase
  const bottomProfile = [[0, endHeight], [26, endHeight], [114, 59], [208, 59], [296, endHeight], [casingLength, endHeight]]
  const profile = (y, drop = 0) => bottomProfile.map(([x, z]) => [x, y, z - drop])
  const atRoof = (y, z) => [[0, y, z], [casingLength, y, z]]
  const backEave = atRoof(casingBack, roofEaveHeight)
  const frontEave = atRoof(casingFront, roofEaveHeight)
  const flatBack = atRoof(roofBack, roofHeight)
  const flatFront = atRoof(roofFront, roofHeight)
  return <g>
    <polygon points={points([
      [casingLength, casingBack, endHeight], [casingLength, portal.back, endHeight],
      [casingLength, portal.back, portal.top], [casingLength, portal.front, portal.top],
      [casingLength, portal.front, endHeight], [casingLength, casingFront, endHeight],
      frontEave[1], flatFront[1], flatBack[1], backEave[1],
    ])} fill={colors.greenSide}/>
    <polygon points={points([...profile(casingFront), ...frontEave.toReversed()])} fill={colors.green}/>
    <polygon points={points([...backEave, ...flatBack.toReversed()])} fill={colors.frame}/>
    <polygon points={points([...flatBack, ...flatFront.toReversed()])} fill={colors.greenTop}/>
    <polygon points={points([...flatFront, ...frontEave.toReversed()])} fill={colors.roofSlope}/>
    <polygon points={points([
      [casingLength, casingBack, endHeight - 8], [casingLength, sillFront, endHeight - 8],
      [casingLength, sillFront, endHeight], [casingLength, casingBack, endHeight],
    ])} fill={colors.yellowSide}/>
    <polygon points={points([...profile(casingFront), ...profile(sillFront).reverse()])} fill={colors.yellow}/>
    <polygon points={points([...profile(sillFront), ...profile(sillFront, 8).reverse()])} fill={colors.yellowSide}/>
  </g>
}

function RubberCurtain() {
  const slatWidth = (portal.front - portal.back) / 9
  const x = casingLength + 1
  return <g>
    {Array.from({ length: 9 }, (_, index) => {
      const y = portal.back + index * slatWidth
      const bottom = beltHeight + 4 + (index % 3)
      return <polygon key={index} points={points([
        [x, y, portal.top], [x, y + slatWidth, portal.top],
        [x, y + slatWidth - 1, bottom], [x, y + 1, bottom],
      ])} fill={colors.rubber} strokeWidth=".85"/>
    })}
    <polyline points={points([[x, portal.back, portal.top], [x, portal.front, portal.top]])} strokeWidth="3"/>
  </g>
}

function turbinePlacement(x, rear) {
  const bevelStart = rear ? casingBack : roofFront
  const bevelEnd = rear ? roofBack : casingFront
  const y = (bevelStart + bevelEnd) / 2
  const z = (roofHeight + roofEaveHeight) / 2
  const tilt = Math.atan2(rear ? roofEaveHeight - roofHeight : roofHeight - roofEaveHeight, bevelEnd - bevelStart)
  const cosTilt = Math.cos(tilt)
  const sinTilt = Math.sin(tilt)
  const size = .83
  const transform = ([length, depth, height]) => [
    x + size * length,
    y + size * (depth * cosTilt + height * sinTilt),
    z + size * (height * cosTilt - depth * sinTilt),
  ]
  return { tilt, transform }
}

function Turbine({ x, rear = false }) {
  const { tilt, transform } = turbinePlacement(x, rear)
  const onFace = (offset, height, depth = 0) => transform([-height * .23 - depth, -offset, height])
  const front = [onFace(-22, 5), onFace(22, 5), onFace(18, 34), onFace(-18, 34)]
  const side = [front[0], onFace(-22, 5, 22), onFace(-18, 34, 22), front[3]]
  const ring = (radius, depth = 0) => Array.from({ length: 32 }, (_, index) => {
    const angle = Math.PI * index / 16
    return onFace(radius * Math.cos(angle), 20 + radius * Math.sin(angle), depth)
  })
  const motorRing = (depth, from, to) => Array.from({ length: 17 }, (_, index) => {
    const angle = from + (to - from) * index / 16
    return transform([-depth, 13 * Math.cos(angle), 19 + 13 * Math.sin(angle)])
  })
  const motorArc = depth => motorRing(depth, tilt - Math.PI / 4, tilt + 3 * Math.PI / 4)
  return <g>
    <Block x={-28} y={-13} z={0} length={31} depth={26} height={5} transform={transform}
      front={colors.turbineSide} side={colors.dark} top={colors.turbine}/>
    <polygon points={points([...motorArc(52), ...motorArc(23).reverse()])} fill={colors.dark}/>
    <polygon points={points(motorRing(23, 0, 2 * Math.PI))} fill={colors.turbineSide}/>
    {[31, 38, 45].map(depth => <polyline key={depth} points={points(motorArc(depth))} fill="none" stroke={colors.frame}/>)}
    <polygon points={points(side)} fill={colors.turbineSide}/>
    <polygon points={points(front)} fill={colors.turbine}/>
    <polygon points={points(ring(12.5, -1))} fill={colors.steel}/>
    <polygon points={points(ring(9, -1.5))} fill={colors.dark}/>
    <polygon points={points(ring(3.3, -2))} fill={colors.frame}/>
    <Block x={-33} y={-21} z={34} length={27} depth={42} height={3} transform={transform}
      front={colors.turbineSide} top={colors.frame}/>
  </g>
}

function BucketElevator() {
  const trunkX = 137
  const trunkY = 136
  const trunkWidth = 31
  const trunkDepth = 35
  const trunkLevels = [45, 112, 184, 256, 328]
  const headFront = 178
  const cap = y => [[130, y, 357], [139, y, 371], [168, y, 371], [176, y, 357]]
  const frontCap = cap(headFront)
  const backCap = cap(126)
  return <g>
    <Block x={129} y={129} z={0} length={48} depth={50} height={5} front={colors.frame}/>
    <Block x={131} y={131} z={5} length={44} depth={46} height={40} front={colors.frame}/>
    {trunkLevels.slice(0, -1).map((z, index) => <g key={z}>
      {index > 0 && <Block x={trunkX - 1} y={trunkY - 1} z={z - 3}
        length={trunkWidth + 2} depth={trunkDepth + 2} height={3} front={colors.steel}/>}
      <Block x={trunkX} y={trunkY} z={z} length={trunkWidth} depth={trunkDepth}
        height={trunkLevels[index + 1] - z} front={colors.frame}/>
    </g>)}
    <Block x={138} y={177} z={14} length={29} depth={2} height={17} front={colors.steel}/>
    <Block x={130} y={126} z={328} length={46} depth={headFront - 126} height={29} front={colors.frame}/>
    <polygon points={points([frontCap[3], backCap[3], backCap[2], frontCap[2]])} fill={colors.frame}/>
    <polygon points={points([frontCap[1], frontCap[2], backCap[2], backCap[1]])} fill={colors.greenTop}/>
    <polygon points={points(frontCap)} fill={colors.frame}/>
    <Block x={176} y={141} z={334} length={15} depth={19} height={16} front={colors.greenSide} top={colors.frame}/>
  </g>
}

function ElevatorIntake() {
  const hopper = [[172, 109, 62], [195, 109, 62]]
  const boot = [[151, 133, 27], [173, 133, 27]]
  const underside = ([x, y, z]) => [x, y, z - 13]
  return <g>
    <polygon points={points([hopper[1], boot[1], underside(boot[1]), underside(hopper[1])])} fill={colors.turbineSide}/>
    <polygon points={points([...hopper, ...boot.toReversed()])} fill={colors.steel}/>
  </g>
}

function ShotDistribution() {
  const inlet = distributorFront - 1
  return <g>
    <Block {...distributor}/>
    {turbines.map(({ x, rear, supply }) => {
      const { transform } = turbinePlacement(x, rear)
      const pipe = points([...supply, transform([-11, -7, 37])])
      return <g key={x} fill="none">
        <polyline points={pipe} stroke={colors.turbineSide} strokeWidth="9"/>
        <polyline points={pipe} stroke={colors.steel} strokeWidth="6"/>
      </g>
    })}
    <polygon points={points([[146, 128, 344], [166, 128, 344], [166, inlet, 286], [146, inlet, 286]])} fill={colors.steel}/>
    <polygon points={points([[166, 128, 344], [166, inlet, 286], [166, inlet, 273], [166, 128, 331]])} fill={colors.greenSide}/>
  </g>
}

export default function ShotblastSketch(props) {
  return <svg viewBox="-202 -253 630 565" role="img" aria-label="Grenailleuse Cogéim avec tapis à maille, trois turbines supérieures et élévateur à godets" {...props}>
    <g stroke={colors.line} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
      <Leg x={6} y={5} height={87}/>
      <Leg x={301} y={5} height={87}/>
      <Block x={-72} y={-43} z={4} length={51} depth={30} height={67} front={colors.frame} top={colors.steel}/>
      <Block x={-64} y={-13} z={39} length={32} depth={2} height={23} front={colors.steel}/>
      <polygon points={points([[46, 36, 95], [273, 36, 95], [245, 67, 54], [72, 67, 54]])} fill={colors.greenSide}/>
      <polygon points={points([
        [casingLength - 2, portal.back, casingBase], [casingLength - 2, portal.front, casingBase],
        [casingLength - 2, portal.front, portal.top], [casingLength - 2, portal.back, portal.top],
      ])} fill={colors.dark}/>
      <MeshBelt/>
      <ElevatorIntake/>
      {[0, 153, 309].map(x => <Leg key={x} x={x} y={106} height={87}/>)}
      <Cabinet/>
      <MeshBelt extension/>
      <RubberCurtain/>
      {accessDoors.map(({ x, bottom, length }) => {
        const handleX = x + length - 7
        const handleZ = (bottom + doorTop) / 2
        return <g key={x}>
          <Block x={x} y={casingFront} z={bottom} length={length} depth={3} height={doorTop - bottom}
            front={colors.yellow} top={colors.yellow} side={colors.yellowSide}/>
          <polyline points={points([[handleX, casingFront + 4, handleZ - 4], [handleX, casingFront + 4, handleZ + 4]])}
            stroke={colors.yellowSide} strokeWidth="3"/>
        </g>
      })}
      {[[60, 87], [118, 63], [196, 63], [260, 87]].map(([x, z]) => (
        <Block key={x} x={x} y={casingFront} z={z} length={4} depth={4} height={147 - z} front={colors.greenSide}/>
      ))}
      {turbines.map(({ x, rear }) => <Turbine key={x} x={x} rear={rear}/>)}
      <ShotDistribution/>
      <BucketElevator/>
    </g>
  </svg>
}
