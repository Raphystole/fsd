import { apiError, apiFetch } from '../auth/api'

export const partConditions = {
  neuf: 'Neuf',
  repare: 'Réparé',
  a_reparer: 'À réparer',
  occasion: 'D’occasion',
  autre: 'Autre état',
}

export const MAX_PART_QUANTITY = 2_147_483_647
export const stockPartsPath = '/api/stocks/spare-parts'

export const partLabel = part => part.reference ? `${part.name} · ${part.reference}` : part.name

export async function sparePartsRequest(path, { method = 'GET', body, signal } = {}) {
  const response = await apiFetch(path, {
    method,
    signal,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new Error(await apiError(response, 'Impossible de charger ou d’enregistrer les pièces.'))
  if (response.status === 204) return null
  return response.json()
}
