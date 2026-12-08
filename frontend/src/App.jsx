import { lazy, Suspense, useState } from 'react'
import { Link, Navigate, Outlet, createBrowserRouter, useNavigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import {
  ArrowUpRight,
  Clock3,
  Users,
} from 'lucide-react'
import './App.css'

import Navbar from "./components/Navbar"
import Header from "./components/Header"

import Login, { Account, PasswordChange } from './pages/Login'
import AuthProvider from './auth/AuthProvider'
import { useAuth } from './auth/AuthContext'
import { canOpenPage, firstAllowedPage } from './auth/permissions'
import { pagePath, pagePaths, stockSections } from './data/navigation'
import RouteBreadcrumb from './components/RouteBreadcrumb'

const Planning = lazy(() => import('./pages/Planning'))
const Equipments = lazy(() => import('./pages/Equipments'))
const Stocks = lazy(() => import('./pages/Stocks'))
const Interventions = lazy(() => import('./pages/Interventions'))
const UsersManagement = lazy(() => import('./pages/Users'))

const teams = [
  { id: 'a', name: 'Équipe A', lead: 'M. Laurent', people: 6, color: '#146ef5' },
  { id: 'b', name: 'Équipe B', lead: 'S. Costa', people: 5, color: '#ff5b2e' },
  { id: 'c', name: 'Équipe C', lead: 'N. Diallo', people: 6, color: '#8d5cf6' },
  { id: 'vsd', name: 'Équipe VSD', lead: 'A. Martin', people: 4, color: '#0a9f74' },
]

function MetricCard({ index, label, value, detail, accent }) {
  return (
    <article className="metric-card">
      <div className="metric-top"><span>{String(index).padStart(2, '0')}</span><span className={`metric-signal ${accent || ''}`} /></div>
      <div><strong>{value}</strong><p>{label}</p><small>{detail}</small></div>
    </article>
  )
}

function MainPage({ onNavigate, canNavigate }) {
  return (
    <div className="page dashboard-page">
      <section className="hero-grid">
        <RouteBreadcrumb/>
        <div className="hero-copy">
          <h1>La maintenance,<br />en mouvement<span className="blue-block">.</span></h1>
          <p>Une vue claire de vos équipes aujourd’hui — avant de piloter demain chaque intervention et chaque équipement.</p>
        </div>
        <div className="hero-side">
          <div className="shift-now">
            <div className="shift-label"><Clock3 size={18} /><span>POSTE EN COURS</span></div>
            <strong>APRÈS-MIDI</strong>
            <span>13:00 — 21:00</span>
            <div className="progress"><i /></div>
            <small>6 h 28 restantes</small>
          </div>
          <button className="primary-cta" disabled={!canNavigate('planning')} onClick={() => onNavigate('planning')}>Ouvrir le planning <ArrowUpRight size={19} /></button>
        </div>
      </section>

      <section className="metrics" aria-label="Indicateurs du jour">
        <MetricCard index={1} value="17" label="Techniciens planifiés" detail="4 équipes mobilisées" />
        <MetricCard index={2} value="08" label="Présents maintenant" detail="Couverture conforme" accent="green" />
        <MetricCard index={3} value="03" label="Interventions en cours" detail="Dont 1 prioritaire" accent="orange" />
        <MetricCard index={4} value="96%" label="Disponibilité atelier" detail="Objectif ≥ 95%" accent="green" />
      </section>

      <section className="today-section">
        <div className="section-heading">
          <div><span className="section-kicker">AUJOURD’HUI</span><h2>Équipes en poste</h2></div>
          <button className="text-button" disabled={!canNavigate('planning')} onClick={() => onNavigate('planning')}>Voir la semaine <ArrowUpRight size={17} /></button>
        </div>
        <div className="team-strip">
          {teams.slice(0, 3).map((team, index) => (
            <article className="team-now" key={team.id}>
              <div className="team-index">0{index + 1}</div>
              <div className="team-line" style={{ background: team.color }} />
              <div className="team-main"><span className="live-badge">{index === 1 ? 'EN POSTE' : index === 0 ? 'TERMINÉ' : 'À VENIR'}</span><h3>{team.name}</h3><p>{index === 0 ? '05:00 — 13:00' : index === 1 ? '13:00 — 21:00' : '21:00 — 05:00'}</p></div>
              <div className="team-meta"><Users size={18} /><strong>{team.people}</strong><span>techniciens</span></div>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}

function AuthenticatedApp() {
  const { user, logout } = useAuth()
  const [navOpen, setNavOpen] = useState(false)
  return (
    <div className="app-shell">
      <Navbar user={user} onLogout={logout} open={navOpen} onClose={() => setNavOpen(false)} />
      {navOpen && <button className="nav-backdrop" onClick={() => setNavOpen(false)} aria-label="Fermer le menu" />}
      <div className="content-shell">
        <Header onMenu={() => setNavOpen(true)} />
        <main><Suspense fallback={<p className="access-empty" role="status">Chargement de la page…</p>}><Outlet/></Suspense></main>
      </div>
    </div>
  )
}

function Dashboard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  return <MainPage onNavigate={page => navigate(pagePath(page))} canNavigate={page => canOpenPage(user, page)}/>
}

function Home() {
  const { user } = useAuth()
  const page = firstAllowedPage(user)
  return page === 'dashboard' ? <Dashboard/> : <Navigate to={pagePath(page)} replace/>
}

function MissingPage() {
  const { user } = useAuth()
  return <section className="page page-frame"><h1>Page introuvable</h1>
    <Link to={pagePath(firstAllowedPage(user))}>Revenir à l’accueil</Link>
  </section>
}

function RoutePage({ page, Screen }) {
  const { user } = useAuth()
  if (!canOpenPage(user, page)) {
    return <p className="access-empty" role="alert">Vous n’avez pas accès à cette rubrique.</p>
  }
  return <><Screen/><Outlet/></>
}

function SessionGate() {
  const { user, loading } = useAuth()
  if (loading) return <div className="auth-loading" role="status">Chargement de votre session…</div>
  if (!user) return <Login />
  if (user.must_change_password) return <PasswordChange mandatory />
  return <AuthenticatedApp key={user.id}/>
}

function SelectionRoute() { return null }

function section(page, label, Screen, children) {
  return {
    path: pagePaths[page].slice(1),
    element: <RoutePage page={page} Screen={Screen}/>,
    handle: { label },
    children,
  }
}

const router = createBrowserRouter([{
  path: '/',
  element: <SessionGate/>,
  children: [
    { index: true, Component: Home, handle: { label: 'Vue d’ensemble' } },
    { path: 'connexion', element: <Navigate to={pagePath('dashboard')} replace/> },
    { path: 'vue-d-ensemble', element: <Navigate to={pagePath('dashboard')} replace/> },
    section('planning', 'Planning équipes', Planning),
    section('equipment', 'Équipements', Equipments, [
      { path: 'arborescence', handle: { label: 'Arborescence', view: 'tree' }, Component: SelectionRoute, children: [
        { path: ':treeEquipment', handle: { labelParam: 'treeEquipment' }, Component: SelectionRoute, children: [
          { path: 'composants/:treeComponent', handle: { labelParam: 'treeComponent' }, Component: SelectionRoute },
        ] },
      ] },
      { path: ':equipmentCode', handle: { labelParam: 'equipmentCode' }, Component: SelectionRoute, children: [
        { path: 'composants/:componentCode', handle: { labelParam: 'componentCode' }, Component: SelectionRoute },
      ] },
    ]),
    section('stocks', 'Stocks', Stocks, Object.entries(stockSections).map(([area, { slug, label }]) => ({
      path: slug, handle: { area, label }, Component: SelectionRoute,
      children: area === 'kardex' ? undefined : [
        { path: ':stockItem', handle: { labelParam: 'stockItem' }, Component: SelectionRoute },
      ],
    }))),
    section('workorders', 'Interventions', Interventions, [
      { path: ':orderReference', handle: { labelParam: 'orderReference' }, Component: SelectionRoute },
    ]),
    { path: 'administration', handle: { label: 'Administration' }, Component: Outlet, children: [
      { index: true, element: <Navigate to={pagePath('users')} replace/> },
      { ...section('users', 'Utilisateurs', UsersManagement, [
        { path: ':userId', handle: { labelParam: 'userId' }, Component: SelectionRoute },
      ]), path: 'utilisateurs' },
    ] },
    section('account', 'Mon compte', Account),
    { path: '*', Component: MissingPage },
  ],
}])

export default function App() {
  return <AuthProvider><RouterProvider router={router}/></AuthProvider>
}

