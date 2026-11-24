export function materialShape(item) {
  if (item.category === 'toles') return 'plate'
  const text = [item.name, item.reference, item.specification].filter(Boolean).join(' ')
    .normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().replace(/[Ø⌀]/g, ' DIAMETRE ')
  const tube = /\b(?:TUBES?|SHS|RHS|CHS)\b/.test(text)
  if (/\b(?:CARRE(?:E)?S?|SHS)\b/.test(text)) return tube ? 'square-tube' : 'square'
  if (/\b(?:RECTANGULAIRES?|RECTANGLES?|RHS)\b/.test(text)) return tube ? 'rectangle-tube' : 'plate'
  if (/\b(?:ROND(?:E)?S?|CIRCULAIRES?|DIAMETRE|CHS)\b/.test(text)) return tube ? 'round-tube' : 'round'
  if (/\b(?:HEA|HEB|HEM|H)(?=\s*\d|\b)/.test(text)) return 'h'
  if (/\b(?:UPN|UPE|UAP|U)(?=\s*\d|\b)/.test(text)) return 'u'
  if (/\b(?:IPN|IPE|IPER|IPB|I)(?=\s*\d|\b)/.test(text)) return 'i'
  if (/\bCORNIERES?\b|\bL(?=\s*\d|\b)/.test(text)) return 'l'
  if (/\bT(?=\s*\d|\b)/.test(text)) return 't'
  if (/\b(?:PLATS?|MEPLATS?)\b/.test(text)) return 'plate'
  if (tube) {
    const dimensions = text.match(/\b(\d+(?:[.,]\d+)?)\s*[X×]\s*(\d+(?:[.,]\d+)?)/)
    if (dimensions) return Number(dimensions[1].replace(',', '.')) === Number(dimensions[2].replace(',', '.')) ? 'square-tube' : 'rectangle-tube'
    return 'round-tube'
  }
  return item.category === 'profils' ? 'profile' : 'other'
}
