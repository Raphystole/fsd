import { apiFetch } from '../auth/api'

export const equipmentKinds = [
  { value: 'disa', label: 'Moulage DISA' },
  { value: 'knockout', label: 'Décocheuse' },
  { value: 'shotblast', label: 'Grenailleuse' },
  { value: 'sk60', label: 'SK60' },
  { value: 'aspiration-bmd', label: 'Aspiration / dépoussiérage' },
  { value: 'fusion', label: 'Fours de fusion' },
  { value: 'holding', label: 'Four de maintien' },
  { value: 'mixer', label: 'Malaxeur' },
  { value: 'conveyor', label: 'Tapis / convoyeur' },
  { value: 'other', label: 'Autre équipement' },
]

export const initialCatalog = [
  { code: 'DISA', name: 'DISA', kind: 'disa', zone: 'Moulage', plan_x: 34, plan_y: 16 },
  { code: 'KUTTNER', name: 'Décocheuse (Kuttner)', kind: 'knockout', zone: 'Décochage', plan_x: 34, plan_y: 66 },
  { code: 'GRENAILLEUSE', name: 'Grenailleuse', kind: 'shotblast', zone: 'Grenaillage', plan_x: 22, plan_y: 81 },
  { code: 'SK60', name: 'SK60', kind: 'sk60', zone: 'Sablerie', plan_x: 57, plan_y: 48 },
  { code: 'ASPIRATION-BMD', name: 'Aspiration BMD', kind: 'aspiration-bmd', zone: '', plan_x: null, plan_y: null },
  { code: 'FUSION', name: 'Fours de fusion', kind: 'fusion', zone: 'Fusion', plan_x: 55, plan_y: 15 },
  { code: 'MAINTIEN', name: 'Four de maintien', kind: 'holding', zone: 'Fusion / maintien', plan_x: 49, plan_y: 29 },
  { code: 'MALAXEUR', name: 'Malaxeur', kind: 'mixer', zone: 'Sablerie', plan_x: 43, plan_y: 50 },
  { code: '1SB105', name: 'Tapis 1SB105', kind: 'conveyor', zone: 'Sablerie / convoyage', plan_x: 32, plan_y: 40 },
]

export const fusionComponents = [
  { code: 'furnace-1', name: 'Bobine Four 1' },
  { code: 'furnace-2', name: 'Bobine Four 2' },
  { code: 'extraction-1', name: 'Couvercle Four 1' },
  { code: 'extraction-2', name: 'Couvercle Four 2' },
  { code: 'lift-1', name: 'Vérins de levage Four 1' },
  { code: 'lift-2', name: 'Vérins de levage Four 2' },
  { code: 'frame-1', name: 'Châssis Four 1' },
  { code: 'frame-2', name: 'Châssis Four 2' },
  { code: 'vip', name: 'VIP' },
  { code: 'transformer-20kv', name: 'Transformateur 20 kV' },
]

export const sk60Components = [
  { code: 'tourbillon-1', name: 'Tourbillon 1' },
  { code: 'tourbillon-2', name: 'Tourbillon 2' },
  { code: 'reducteur-1', name: 'Réducteur 1' },
  { code: 'reducteur-2', name: 'Réducteur 2' },
  { code: 'moteur', name: 'Moteur' },
]

export const bmdAspirationComponents = [
  { code: 'aspiration', name: 'Filtres' },
  { code: 'bonbonne', name: 'Bonbonne' },
  { code: 'turbine', name: 'Turbine' },
]

export function equipmentCondition(life) {
  if (life === null || life === undefined) return { label: 'À renseigner', color: '#6f716f' }
  return Number(life) <= 30 ? { label: 'À traiter', color: '#c44638' } : Number(life) <= 60 ? { label: 'À surveiller', color: '#ab6b0a' } : { label: 'Bon état', color: '#208062' }
}

export function kindLabel(kind) {
  return equipmentKinds.find(item => item.value === kind)?.label ?? 'Autre équipement'
}

export function equipmentDescription(equipment) {
  if (equipment.kind === 'fusion') return 'Deux fours à induction, leurs châssis et aspirations, avec un VIP et un transformateur 20 kV.'
  if (equipment.code === '1SB105') return 'Bande, tambours, rouleaux et motoréducteur.'
  return equipment.zone || kindLabel(equipment.kind)
}

export function withConveyor(items) {
  return items.some(item => item.code === '1SB105') ? items : [...items, { ...initialCatalog.at(-1), components: [], pending: true }]
}

export async function catalogApi(path = '', method = 'GET', body) {
  const response = await apiFetch('/api/equipments' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result === null) {
    throw new Error(typeof result?.detail === 'string' ? result.detail : 'Le service des équipements est indisponible.')
  }
  return result
}
