export const stockResources = ['stocks.maintenance', 'stocks.kardex', 'stocks.lubricants', 'stocks.outdoor']

export function hasPermission(user, resource, mode = 'read') {
  if (!user || !user.is_active || user.must_change_password) return false
  if (user.is_admin) return true
  const access = user.permissions?.[resource] || 'none'
  return mode === 'write' ? access === 'write' : access === 'read' || access === 'write'
}

export function canOpenPage(user, page) {
  if (!user || !user.is_active || user.must_change_password) return false
  if (page === 'account') return true
  if (page === 'users') return user.is_admin
  if (page === 'stocks') return stockResources.some(resource => hasPermission(user, resource))
  const resource = { dashboard: 'dashboard', planning: 'planning', equipment: 'equipment', workorders: 'interventions' }[page]
  return !!resource && hasPermission(user, resource)
}

export function firstAllowedPage(user) {
  return ['dashboard', 'planning', 'equipment', 'stocks', 'workorders'].find(page => canOpenPage(user, page)) || 'account'
}
