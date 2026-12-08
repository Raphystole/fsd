import { Link, useLocation, useMatches } from 'react-router'

export default function RouteBreadcrumb({ labels = {}, className = 'eyebrow' }) {
  const { search } = useLocation()
  const crumbs = useMatches().flatMap(({ id, pathname, params, handle }) => {
    const label = handle?.label ?? labels[handle?.labelParam] ?? params[handle?.labelParam]
    return label ? [{ id, pathname, label }] : []
  })

  return <nav className={`${className} route-breadcrumb`} aria-label="Fil d’Ariane">
    {crumbs.map(({ id, pathname, label }, index) => {
      const current = index === crumbs.length - 1
      return <span key={id}>
        {index > 0 && <span className="route-breadcrumb-separator" aria-hidden="true">/</span>}
        {current ? <span aria-current="page">{label}</span> : <Link to={{ pathname, search }}>{label}</Link>}
      </span>
    })}
  </nav>
}
