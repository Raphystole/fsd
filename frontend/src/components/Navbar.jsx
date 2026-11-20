import { useState } from 'react'
import {
  CalendarDays,
  CircleHelp,
  Factory,
  LayoutDashboard,
  Lock,
  LogOut,
  Package,
  Settings,
  Users,
  Wrench,
  X,
} from 'lucide-react'
import '../App.css'
import { canOpenPage } from '../auth/permissions'

const navItems = [
  { id: 'dashboard', label: 'Vue d’ensemble', icon: LayoutDashboard },
  { id: 'planning', label: 'Planning équipes', icon: CalendarDays },
  { id: 'equipment', label: 'Équipements', icon: Factory },
  { id: 'stocks', label: 'Stocks', icon: Package },
  { id: 'workorders', label: 'Interventions', icon: Wrench, soon: true },
]

function Logo() {
  return (
    <div className="brand" aria-label="Atelier">
      <img src="/FSD-logo.png" className="brand-logo" alt=""/>
      <span className="brand-name">FSD</span>
    </div>
  )
}

function Navbar({ active, onNavigate, open, onClose, user, onLogout }) {
  const [loggingOut, setLoggingOut] = useState(false)
  const [error, setError] = useState('')
  async function signOut() {
    if (loggingOut) return
    setLoggingOut(true); setError('')
    try { await onLogout() }
    catch (err) { setError(err.message) }
    finally { setLoggingOut(false) }
  }
  return (
    <aside className={`sidebar ${open ? 'is-open' : ''}`}>
      <div className="sidebar-top">
        <Logo />
        <button className="icon-button close-nav" onClick={onClose} aria-label="Fermer le menu"><X size={20} /></button>
      </div>
      <nav className="primary-nav" aria-label="Navigation principale">
        <p className="nav-label">ESPACE DE TRAVAIL</p>
        {navItems.map(({ id, label, icon: Icon, soon }) => {
          const allowed = canOpenPage(user, id)
          return (
          <button
            key={id}
            className={`nav-item ${active === id ? 'active' : ''}`}
            onClick={() => allowed && !soon && onNavigate(id)}
            disabled={!allowed || !!soon}
            aria-disabled={!allowed || !!soon}
            title={!allowed ? 'Vous n’avez pas accès à cette rubrique.' : soon ? 'Fonctionnalité à venir' : undefined}
          >
            <Icon size={18} strokeWidth={1.8} />
            <span>{label}</span>
            {!allowed ? <Lock className="nav-lock" size={13} aria-label="Accès non autorisé"/> : soon && <span className="soon">BIENTÔT</span>}
          </button>
        )})}
      </nav>
      <div className="sidebar-bottom">
        <button className={`nav-item ${active === 'users' ? 'active' : ''}`} disabled={!user.is_admin} aria-disabled={!user.is_admin} onClick={() => user.is_admin && onNavigate('users')} title={!user.is_admin ? 'Réservé aux administrateurs' : undefined}><Users size={18}/><span>Utilisateurs</span>{!user.is_admin && <Lock className="nav-lock" size={13}/>}</button>
        <button className="nav-item" disabled aria-disabled="true" title="Fonctionnalité à venir"><Settings size={18} /><span>Paramètres</span></button>
        <button className="nav-item" disabled aria-disabled="true" title="Fonctionnalité à venir"><CircleHelp size={18} /><span>Centre d’aide</span></button>
        <div className="user-card">
          <button type="button" className="user-profile" onClick={() => onNavigate('account')} title="Mon compte"><div className="avatar">{user.initials || user.display_name.slice(0, 2).toLocaleUpperCase('fr')}</div><div><strong>{user.display_name}</strong><span>{user.role}</span></div></button>
          <button type="button" className="user-logout" disabled={loggingOut} onClick={signOut} aria-label="Se déconnecter" title="Se déconnecter"><LogOut size={17}/></button>
        </div>
        {error && <p className="user-logout-error" role="alert">{error}</p>}
      </div>
    </aside>
  )
}

export default Navbar
