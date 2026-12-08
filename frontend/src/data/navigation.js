import { useMatches } from 'react-router'

export const pagePaths = {
  dashboard: '/',
  planning: '/planning',
  equipment: '/equipements',
  stocks: '/stocks',
  workorders: '/interventions',
  users: '/administration/utilisateurs',
  account: '/mon-compte',
}

export const stockSections = {
  maintenance: { slug: 'magasin-maintenance', label: 'Magasin maintenance' },
  kardex: { slug: 'kardex', label: 'KARDEX' },
  lubricants: { slug: 'huiles-graisses', label: 'Huiles & Graisses' },
  outdoor: { slug: 'matieres-premieres', label: 'Matières premières' },
}

export function pagePath(page, ...segments) {
  return [pagePaths[page], ...segments.filter(segment => segment != null).map(encodeURIComponent)].join('/')
}

export function equipmentPath(code, componentCode) {
  return componentCode ? pagePath('equipment', code, 'composants', componentCode) : pagePath('equipment', code)
}

export function stockPath(area, itemId) {
  return pagePath('stocks', stockSections[area]?.slug, itemId)
}

export function workOrderPath(id) {
  return pagePath('workorders', id == null ? null : `OT-${String(id).padStart(6, '0')}`)
}

export function useRouteParams() {
  return useMatches().at(-1).params
}
