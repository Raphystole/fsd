import { useId } from 'react'

export default function OilVessel({ quantity, capacity, minimum, name = '' }) {
  const clip = useId()
  const size = Number(capacity)
  const fillPercent = Math.max(0, Math.min(100, Number(quantity) / size * 100))
  const ratio = fillPercent / 100
  const type = size <= 100 ? 'small' : size <= 200 ? 'medium' : 'square'
  const dimensions = {
    small: { width: 64, height: 108 },
    medium: { width: 80, height: 135 },
    square: { width: 140, height: 140 },
  }[type]
  const { width, height } = dimensions
  const scale = 0.9
  const marginX = 6
  const topPadding = type === 'square' ? 15 : 6
  const bottomPadding = 6
  const x = marginX
  const top = topPadding
  const bottom = top + height
  const viewWidth = width + marginX * 2
  const viewHeight = top + height + bottomPadding
  const level = bottom - height * ratio
  const labelWidth = 54
  const labelHeight = 26
  const labelX = x + (width - labelWidth) / 2
  const labelY = top + (height - labelHeight) / 2
  const alert = Number(quantity) < Number(minimum)
  const color = alert ? '#d87555' : '#d9a745'
  const cylinderShape = `M${x + 9} ${top}H${x + width - 9}Q${x + width} ${top} ${x + width} ${top + 9}V${bottom - 9}Q${x + width} ${bottom} ${x + width - 9} ${bottom}H${x + 9}Q${x} ${bottom} ${x} ${bottom - 9}V${top + 9}Q${x} ${top} ${x + 9} ${top}Z`
  const shape = type === 'square' ? `M${x} ${top}H${x + width}V${bottom}H${x}Z` : cylinderShape
  const fillLabel = `${name}, ${Number(quantity).toLocaleString('fr-FR')} litres sur ${capacity} litres, ${Math.round(ratio * 100)} % rempli`

  return <svg className="oil-vessel" viewBox={`0 0 ${viewWidth} ${viewHeight}`} style={{ width: viewWidth * scale, height: viewHeight * scale }} role="img" aria-label={fillLabel}>
    <defs><clipPath id={clip}><path d={shape}/></clipPath></defs>
    {type === 'square' && <rect x={x + (width - 24) / 2} y={top - 9} width="24" height="9" rx="2" fill="#626c66"/>}
    <path d={shape} fill="#e7ebe3"/>
    <g clipPath={`url(#${clip})`}>
      <rect x={x} y={level} width={width} height={bottom - level} fill={color}/>
      {type === 'square' && <g fill="none" stroke="#88938b" strokeWidth="3">
        {[.25, .5, .75].map(tick => <path key={`v-${tick}`} d={`M${x + width * tick} ${top}V${bottom}`}/>)}
        {[.25, .5, .75].map(tick => <path key={`h-${tick}`} d={`M${x} ${top + height * tick}H${x + width}`}/>)}
      </g>}
    </g>
    <path d={shape} fill="none" stroke="#5d6961" strokeWidth="2"/>
    {type !== 'square' && <g fill="none" stroke="#6f7a72" strokeWidth="4">
      {[.3, .7].map(tick => <path key={tick} d={`M${x} ${top + height * tick}H${x + width}`}/>)}
    </g>}
    {name && <g>
      <rect x={labelX} y={labelY} width={labelWidth} height={labelHeight} rx="3" fill="#fafbf4" stroke="#8c978a"/>
      <foreignObject x={labelX + 2} y={labelY + 2} width={labelWidth - 4} height={labelHeight - 4}><div xmlns="http://www.w3.org/1999/xhtml" className="oil-vessel-name" title={name}>{name}</div></foreignObject>
    </g>}
  </svg>
}
