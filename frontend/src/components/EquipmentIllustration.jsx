import { FusionAssembly } from './FusionSketch'
import ConveyorSketch from './ConveyorSketch'
import Sk60Sketch from './Sk60Sketch'
import ShotblastSketch from './ShotblastSketch'
import BmdAspirationSketch from './BmdAspirationSketch'

const palette = {
  line: '#727d75',
  light: '#eef0ea',
  body: '#d8ded7',
  side: '#b7c2b8',
  sage: '#93a698',
  dark: '#343d38',
  darkSide: '#505c53',
  glass: '#cfdfd8',
  warm: '#ac8053',
}

const names = {
  fusion: 'Deux fours de fusion, leurs châssis et aspirations, un VIP et un transformateur 20 kV',
  disa: 'Ligne de moulage DISA',
  knockout: 'Décocheuse avec grille',
  sk60: 'SK60 Savelli, cuve, cheminée, arrivée de sable à droite et entraînements',
  holding: 'Four de maintien',
  mixer: 'Mélangeur à cuve circulaire',
  conveyor: 'Convoyeur à bande',
}

function Box({ x, y, width, height, depth = 18, fill = palette.body, top = palette.light, side = palette.side }) {
  const dy = depth * .55
  return <g>
    <polygon points={`${x},${y} ${x + depth},${y - dy} ${x + width + depth},${y - dy} ${x + width},${y}`} fill={top}/>
    <polygon points={`${x + width},${y} ${x + width + depth},${y - dy} ${x + width + depth},${y + height - dy} ${x + width},${y + height}`} fill={side}/>
    <rect x={x} y={y} width={width} height={height} fill={fill}/>
  </g>
}

function FurnaceBody({ cx, cy = 156, radius = 65, height = 81 }) {
  const ry = radius * .35
  return <g>
    <path d={`M${cx - radius + 9} ${cy + height - 3}v15h15v-10 M${cx + radius - 24} ${cy + height + 2}v10h15v-15`} fill={palette.darkSide}/>
    <path d={`M${cx - radius} ${cy}v${height}a${radius} ${ry} 0 0 0 ${radius * 2} 0v-${height}Z`} fill={palette.body}/>
    <path d={`M${cx + radius * .62} ${cy + ry * .78}v${height}a${radius} ${ry} 0 0 0 ${radius * .38} ${-ry * .78}v-${height}Z`} fill={palette.side} stroke="none"/>
    <path d={`M${cx - radius} ${cy + height * .57}a${radius} ${ry} 0 0 0 ${radius * 2} 0`} fill="none"/>
    <ellipse cx={cx} cy={cy} rx={radius} ry={ry} fill={palette.light}/>
    <ellipse cx={cx} cy={cy} rx={radius - 12} ry={ry - 7} fill={palette.dark}/>
    <path d={`M${cx - radius + 17} ${cy + 5}a${radius - 17} ${ry - 10} 0 0 0 ${2 * (radius - 17)} 0`} fill="none" stroke={palette.warm} strokeWidth="3"/>
    <path d={`M${cx - radius - 5} ${cy + 27}h10v28h-10Z M${cx + radius - 5} ${cy + 27}h10v28h-10Z`} fill={palette.sage}/>
    <circle cx={cx - radius + 22} cy={cy + height * .7} r="2" fill={palette.line} stroke="none"/>
    <circle cx={cx + radius - 22} cy={cy + height * .7} r="2" fill={palette.line} stroke="none"/>
  </g>
}

function Disa() {
  return <g>
    <Box x={58} y={87} width={132} height={148} depth={27}/>
    <rect x="72" y="108" width="103" height="91" fill={palette.dark}/>
    <rect x="79" y="120" width="89" height="24" fill={palette.side}/>
    <rect x="83" y="163" width="81" height="25" fill={palette.sage}/>
    <path d="M89 108v12 M156 108v12" strokeWidth="5"/>
    <rect x="73" y="211" width="29" height="13" fill={palette.glass}/>
    <circle cx="170" cy="218" r="3" fill={palette.sage}/>
    <Box x={204} y={179} width={205} height={33} depth={26}/>
    {[220, 257, 294, 331, 368].map(x => <Box key={x} x={x} y={151} width={30} height={28} depth={21} fill={palette.side}/>)}
    <path d="M215 213v29h10v-29 M388 213v29h10v-29" fill={palette.side}/>
    <path d="M58 235h132 M77 75h95" fill="none" strokeWidth="3"/>
  </g>
}

function Knockout() {
  return <g>
    <path d="M105 216v28h17v-28 M340 216v28h17v-28" fill={palette.side}/>
    <Box x={87} y={136} width={285} height={78} depth={30}/>
    <polygon points="94,137 120,122 393,122 366,137" fill={palette.dark}/>
    {Array.from({ length: 19 }, (_, i) => {
      const x = 103 + i * 14
      return <path key={i} d={`M${x} 137l26-15`} stroke={palette.side}/>
    })}
    <path d="M111 130h269 M97 150h263 M108 165h243" fill="none"/>
    <path d="M118 184h32l9 17h140l9-17h32" fill={palette.sage}/>
    <Box x={59} y={166} width={28} height={38} depth={13} fill={palette.darkSide}/>
    <circle cx="71" cy="185" r="8" fill={palette.side}/>
  </g>
}

function GenericMachine() {
  return <g>
    <Box x={114} y={106} width={219} height={116} depth={30}/>
    <Box x={136} y={85} width={144} height={21} depth={23}/>
    <rect x="134" y="125" width="139" height="77" fill={palette.darkSide}/>
    <rect x="143" y="134" width="121" height="59" fill={palette.side}/>
    <path d="M202 134v59" fill="none"/>
    <rect x="288" y="125" width="31" height="26" fill={palette.glass}/>
    <path d="M290 165h27 M290 173h27 M290 181h27" fill="none"/>
    <circle cx="296" cy="198" r="3" fill={palette.sage}/>
    <circle cx="310" cy="198" r="3" fill={palette.warm}/>
    <path d="M130 222v19h21v-19 M295 222v19h21v-19" fill={palette.side}/>
  </g>
}

function Holding() {
  return <g>
    <FurnaceBody cx={233} cy={144} radius={89} height={83}/>
    <path d="M144 142a89 31 0 0 1 178 0l-18 5a71 22 0 0 0-142 0Z" fill={palette.side}/>
    <path d="M298 141l24-5 18 10-23 7" fill={palette.light}/>
    <Box x={98} y={171} width={28} height={39} depth={10}/>
    <rect x="103" y="178" width="18" height="12" fill={palette.glass}/>
    <circle cx="112" cy="200" r="3" fill={palette.sage}/>
    <path d="M126 191h11" fill="none" strokeWidth="3"/>
  </g>
}

function Mixer() {
  return <g>
    <path d="M138 210v35h17v-30 M319 210v35h17v-35" fill={palette.side}/>
    <path d="M125 166v42a112 35 0 0 0 224 0v-42Z" fill={palette.body}/>
    <ellipse cx="237" cy="166" rx="112" ry="35" fill={palette.light}/>
    <ellipse cx="237" cy="166" rx="95" ry="25" fill={palette.darkSide}/>
    <path d="M237 93v82 M184 165l104 9 M212 185l48-37" fill="none" stroke={palette.side} strokeWidth="7"/>
    <path d="M157 159V87h160v72" fill="none" stroke={palette.sage} strokeWidth="13"/>
    <Box x={211} y={61} width={49} height={32} depth={13} fill={palette.darkSide}/>
    <path d="M220 68h30 M220 75h30 M220 82h30" fill="none" stroke={palette.side}/>
    <path d="M125 208a112 35 0 0 0 224 0" fill="none"/>
  </g>
}

export default function EquipmentIllustration({ kind, equipmentCode, detailed = false, ...props }) {
  if (kind === 'conveyor' || equipmentCode === '1SB105') return <ConveyorSketch showCallouts={false} role="img" aria-label={names.conveyor} {...props}/>
  if (kind === 'sk60') return <Sk60Sketch {...props}/>
  if (kind === 'shotblast') return <ShotblastSketch {...props}/>
  if (kind === 'aspiration-bmd') return <BmdAspirationSketch {...props}/>
  let drawing
  switch (kind) {
    case 'fusion': drawing = <FusionAssembly detailed={detailed}/>; break
    case 'disa': drawing = <Disa/>; break
    case 'knockout': drawing = <Knockout/>; break
    case 'holding': drawing = <Holding/>; break
    case 'mixer': drawing = <Mixer/>; break
    default: drawing = <GenericMachine/>
  }
  return <svg viewBox={kind === 'fusion' ? '230 160 920 590' : '0 0 480 300'} role="img" aria-label={names[kind] ?? names.sk60} {...props}>
    <g stroke={palette.line} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">{drawing}</g>
  </svg>
}

export function EquipmentPlanSymbol({ kind, ...props }) {
  let footprint
  switch (kind) {
    case 'fusion': footprint = <><circle cx="-23" cy="3" r="15"/><circle cx="23" cy="3" r="15"/><path d="M-37-21h28l-3 20h-22Z M9-21h28L34-1H12Z" fill={palette.darkSide}/></>; break
    case 'holding': footprint = <><circle r="22"/><circle r="15" fill={palette.darkSide}/><path d="M19-9l12 5v8l-12 5"/></>; break
    case 'mixer': footprint = <><circle r="22"/><path d="M-16 0h32 M0-16v32"/><circle r="4" fill={palette.darkSide}/></>; break
    case 'sk60': footprint = <>
      <path d="M-15-20h27a20 20 0 0 1 0 40h-27a20 20 0 0 1 0-40Z" />
      <path d="M29-7l15-5v24L29 7Z" fill={palette.side} />
      <rect x="-12" y="-13" width="25" height="20" fill={palette.side} />
      <circle cx="2" cy="-5" r="5" fill={palette.darkSide} />
    </>; break
    case 'conveyor': footprint = <><rect x="-37" y="-13" width="74" height="26" rx="4"/><path d="M-28-13v26 M28-13v26 M-18 0h36m-6-5 6 5-6 5" fill="none"/></>; break
    case 'aspiration-bmd': footprint = <>
      <path d="M-28-4v19H1" fill="none" strokeWidth="6"/>
      <rect x="0" y="-21" width="32" height="42" rx="2"/>
      <path d="M6-9h20M6 4h20" fill="none"/>
      <circle cx="-28" cy="-10" r="9" fill={palette.side}/>
      <circle cx="-16" cy="15" r="9" fill={palette.sage}/>
      <circle cx="-16" cy="15" r="3" fill={palette.darkSide}/>
    </>; break
    case 'disa': footprint = <><rect x="-36" y="-22" width="31" height="44"/><rect x="-5" y="-11" width="42" height="22"/><path d="M6-11v22 M17-11v22 M28-11v22"/></>; break
    case 'knockout': footprint = <><rect x="-34" y="-20" width="68" height="40"/>{[-24, -12, 0, 12, 24].map(x => <path key={x} d={`M${x}-16v32`}/>)}</>; break
    case 'shotblast': footprint = <><rect x="-28" y="-23" width="56" height="46"/><path d="M-19 23v-14h38v14 M-28-16h56" fill="none"/></>; break
    default: footprint = <><rect x="-32" y="-21" width="64" height="42"/><rect x="-22" y="-12" width="34" height="24" fill={palette.side}/><rect x="18" y="-12" width="7" height="10" fill={palette.glass}/></>
  }
  return <g fill={palette.body} stroke={palette.line} strokeWidth="1.2" strokeLinejoin="round" {...props}>{footprint}</g>
}
