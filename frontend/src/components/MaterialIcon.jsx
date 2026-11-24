import { materialShape } from '../data/materialShapes'

const labels = {
  plate: 'Tôle ou plat', h: 'Fer H', u: 'Fer U', i: 'Profilé I / IPN', l: 'Cornière L',
  t: 'Profilé T', square: 'Carré plein', round: 'Rond plein', 'square-tube': 'Tube carré',
  'rectangle-tube': 'Tube rectangulaire', 'round-tube': 'Tube rond', profile: 'Profilé', other: 'Autre matière',
}

export default function MaterialIcon({ item }) {
  const shape = materialShape(item)
  return <svg className="raw-material-icon" viewBox="0 0 32 32" role="img" aria-label={labels[shape]}>
    <title>{labels[shape]}</title>
    <g fill="#dbe0d9" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      {shape === 'plate' && <rect x="3" y="10" width="26" height="12" rx="1"/>}
      {shape === 'h' && <path d="M4 4H10V13H22V4H28V28H22V19H10V28H4Z"/>}
      {shape === 'u' && <path d="M4 4H10V22H22V4H28V28H4Z"/>}
      {shape === 'i' && <path d="M4 4H28V10H19V22H28V28H4V22H13V10H4Z"/>}
      {shape === 'l' && <path d="M5 4H11V23H28V29H5Z"/>}
      {shape === 't' && <path d="M4 4H28V10H19V28H13V10H4Z"/>}
      {shape === 'square' && <rect x="5" y="5" width="22" height="22" rx="1"/>}
      {shape === 'round' && <circle cx="16" cy="16" r="12"/>}
      {shape === 'square-tube' && <path fillRule="evenodd" d="M4 4H28V28H4ZM9 9V23H23V9Z"/>}
      {shape === 'rectangle-tube' && <path fillRule="evenodd" d="M2 7H30V25H2ZM7 12V20H25V12Z"/>}
      {shape === 'round-tube' && <path fillRule="evenodd" d="M29 16A13 13 0 1 1 3 16A13 13 0 1 1 29 16ZM24 16A8 8 0 1 0 8 16A8 8 0 1 0 24 16Z"/>}
      {shape === 'profile' && <path d="M5 5H27V11H11V21H27V27H5Z"/>}
      {shape === 'other' && <><path d="M16 3L29 10V23L16 30L3 23V10Z"/><path d="M3 10L16 17L29 10M16 17V30" fill="none"/></>}
    </g>
  </svg>
}
