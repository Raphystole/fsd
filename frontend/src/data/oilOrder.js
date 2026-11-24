export function moveOil(ids, oilId, position) {
  const from = ids.indexOf(oilId)
  const to = Math.max(0, Math.min(ids.length - 1, position))
  if (from < 0 || from === to) return ids
  const next = ids.filter(id => id !== oilId)
  next.splice(to, 0, oilId)
  return next
}

export function oilPositions(ids, widths, gap, start = 0) {
  const positions = new Map()
  let left = start
  for (const id of ids) {
    positions.set(id, left)
    left += widths.get(id) + gap
  }
  return positions
}

export function mergeVisibleOilOrder(oils, visibleIds, nextIds) {
  const expected = new Set(visibleIds)
  const byId = new Map(oils.map(oil => [oil.id, oil]))
  if (expected.size !== visibleIds.length || nextIds.length !== visibleIds.length
    || new Set(nextIds).size !== expected.size || nextIds.some(id => !expected.has(id))
    || visibleIds.some(id => !byId.has(id))) return null
  let position = 0
  return oils.map(oil => expected.has(oil.id) ? byId.get(nextIds[position++]) : oil)
}
