import { useEffect, useId, useState } from 'react'
import { useNavigate } from 'react-router'
import RouteBreadcrumb from '../components/RouteBreadcrumb'
import { pagePath, useRouteParams } from '../data/navigation'
import { Check, Copy, KeyRound, Plus, RefreshCw, Search, ShieldCheck, X } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import { apiFetch } from '../auth/api'
import './Users.css'

const resources = [
  { key: 'dashboard', label: 'Vue d’ensemble', group: 'Pilotage' },
  { key: 'planning', label: 'Planning', group: 'Pilotage' },
  { key: 'equipment', label: 'Équipements', group: 'Maintenance' },
  { key: 'interventions', label: 'Interventions', group: 'Maintenance' },
  { key: 'stocks.maintenance', label: 'Magasin maintenance', group: 'Stocks' },
  { key: 'stocks.kardex', label: 'KARDEX', group: 'Stocks' },
  { key: 'stocks.lubricants', label: 'Huiles & Graisses', group: 'Stocks' },
  { key: 'stocks.outdoor', label: 'Matières premières', group: 'Stocks' },
  { key: 'stocks.spare_parts_issue', label: 'Valider les sorties de pièces', group: 'Stocks' },
  { key: 'purchasing', label: 'Achats', group: 'Gestion' },
]
const permissionModes = [
  { value: 'none', label: 'Aucun' },
  { value: 'read', label: 'Lecture' },
  { value: 'write', label: 'Modification' },
]
const displayName = account => account.nickname || [account.first_name, account.last_name].filter(Boolean).join(' ') || account.email
const sameUser = (left, right) => left !== null && left !== undefined && right !== null && right !== undefined && String(left) === String(right)
const emptyForm = () => ({ first_name: '', last_name: '', nickname: '', email: '', role: '', is_admin: false, is_active: true, permissions: {}, password: '' })
function accountForm(account) {
  return {
    first_name: account.first_name ?? '', last_name: account.last_name ?? '', nickname: account.nickname ?? '',
    email: account.email ?? '', role: account.role ?? '', is_admin: Boolean(account.is_admin), is_active: Boolean(account.is_active),
    permissions: { ...(account.permissions ?? {}) }, password: '',
  }
}
function sortUsers(accounts) { return [...accounts].sort((a, b) => displayName(a).localeCompare(displayName(b), 'fr')) }
async function request(path, options = {}) {
  const response = await apiFetch(path, { ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } })
  const result = await response.json().catch(() => null)
  if (!response.ok) {
    const detail = result?.detail
    const message = typeof detail === 'string' ? detail : detail?.message || (Array.isArray(detail) ? detail.map(issue => String(issue.msg ?? '').replace(/^Value error,\s*/, '')).filter(Boolean).join(' ') : '')
    throw new Error(message || 'La demande n’a pas pu être enregistrée. Réessayez.')
  }
  return result
}

function PermissionMatrix({ form, definitions, formId, disabled, onChange }) {
  const groups = [...new Set(definitions.map(resource => resource.group))]
  return <section className="users-permissions" aria-labelledby={`${formId}-permissions`}>
    <h3 id={`${formId}-permissions`}>Accès aux rubriques</h3>
    <p>{form.is_admin ? 'Un administrateur a accès à toutes les rubriques et peut gérer les utilisateurs.' : 'Lecture : consulter. Modification : consulter et modifier les données.'}</p>
    <table className="users-permission-table">
      <thead><tr><th scope="col">Rubrique</th>{permissionModes.map(mode => <th scope="col" key={mode.value}>{mode.label}</th>)}</tr></thead>
      {groups.map(group => <tbody key={group}>
        <tr className="users-permission-group"><th colSpan="4" scope="rowgroup">{group}</th></tr>
        {definitions.filter(resource => resource.group === group).map(resource => <tr key={resource.key}>
          <th scope="row">{resource.label}</th>
          {permissionModes.map(mode => <td key={mode.value}><label className="users-permission-choice">
            <input type="radio" name={`${formId}-${resource.key}`} value={mode.value}
              checked={(form.is_admin ? 'write' : form.permissions[resource.key] ?? 'none') === mode.value}
              disabled={disabled || form.is_admin} aria-label={`${resource.label} : ${mode.label}`}
              onChange={() => onChange(resource.key, mode.value)}/>
          </label></td>)}
        </tr>)}
      </tbody>)}
    </table>
  </section>
}

function TemporaryPassword({ value, onClose }) {
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')
  async function copy() {
    try { await navigator.clipboard.writeText(value.password); setCopied(true); setCopyError('') }
    catch { setCopyError('Sélectionnez le mot de passe ci-dessous pour le copier manuellement.') }
  }
  return <section className="users-temporary-password" aria-label="Mot de passe provisoire">
    <div className="users-panel-heading"><h3>Mot de passe provisoire</h3><button className="icon-button" type="button" onClick={onClose} aria-label="Masquer le mot de passe provisoire"><X size={16}/></button></div>
    <p>À communiquer à l’utilisateur : <strong>{value.email}</strong>. Il devra le changer à sa prochaine connexion.</p>
    <div className="users-password-copy"><input className="form-control" aria-label="Mot de passe provisoire" value={value.password} readOnly autoComplete="off" spellCheck={false} onFocus={event => event.target.select()}/><button type="button" className="outline-button" onClick={copy}>{copied ? <Check size={16}/> : <Copy size={16}/>}<span>{copied ? 'Copié' : 'Copier'}</span></button></div>
    <p className="users-help">Copiez-le avant de fermer cette fiche.</p>
    {copyError && <p role="status">{copyError}</p>}
  </section>
}

export default function Users() {
  const { user, refreshUser } = useAuth()
  const navigate = useNavigate()
  const { userId: selectedId } = useRouteParams()
  const formId = useId()
  const [accounts, setAccounts] = useState([])
  const [definitions, setDefinitions] = useState(resources)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [search, setSearch] = useState('')
  const [createOpen, setCreating] = useState(false)
  const creating = createOpen && !selectedId
  const [draft, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetTarget, setConfirmReset] = useState(null)
  const confirmReset = Boolean(selectedId && resetTarget === selectedId)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState(null)
  const isAdministrator = Boolean(user?.is_admin)

  useEffect(() => {
    if (!isAdministrator) return
    const controller = new AbortController()
    Promise.allSettled([
      request('/api/users', { signal: controller.signal }),
      request('/api/auth/resources', { signal: controller.signal }),
    ]).then(([usersResult, resourcesResult]) => {
      if (controller.signal.aborted) return
      if (usersResult.status === 'fulfilled') setAccounts(sortUsers(Array.isArray(usersResult.value) ? usersResult.value : usersResult.value?.users ?? []))
      else setLoadError(usersResult.reason.message)
      if (resourcesResult.status === 'fulfilled' && Array.isArray(resourcesResult.value)) {
        setDefinitions(resources.map(resource => ({ ...resource, ...resourcesResult.value.find(item => item.key === resource.key), key: resource.key })))
      }
      setLoading(false)
    })
    return () => controller.abort()
  }, [isAdministrator])

  const selected = accounts.find(account => sameUser(account.id, selectedId))
  const form = draft && draft.id === selectedId ? draft.fields : selected ? accountForm(selected) : emptyForm()
  const isSelf = !creating && sameUser(selectedId, user?.id)
  const editing = creating || Boolean(selected)
  const busy = saving || resetting
  const query = search.trim().toLocaleLowerCase('fr')
  const visible = accounts.filter(account => [displayName(account), account.first_name, account.last_name, account.email, account.role].filter(Boolean).join(' ').toLocaleLowerCase('fr').includes(query))

  function clearMessages() { setError(''); setMessage(''); setConfirmReset(null); setTemporaryPassword(null) }
  function selectAccount(account) {
    if (busy) return
    if (account.id !== selectedId) navigate(pagePath('users', account.id))
    setCreating(false); setForm(null); clearMessages()
  }
  function addAccount() {
    if (busy) return
    if (selectedId) navigate(pagePath('users'))
    setCreating(true); setForm(null); clearMessages()
  }
  function closeEditor() {
    if (busy) return
    if (selectedId) navigate(pagePath('users'))
    setCreating(false); setForm(null); clearMessages()
  }
  function updateField(event) {
    const { name, value, type, checked } = event.target
    setForm({ id: selectedId, fields: { ...form, [name]: type === 'checkbox' ? checked : value } })
    setError(''); setMessage(''); setConfirmReset(null)
  }
  async function reload() {
    setLoading(true); setLoadError('')
    try { const result = await request('/api/users'); setAccounts(sortUsers(Array.isArray(result) ? result : result?.users ?? [])) }
    catch (failure) { setLoadError(failure.message) }
    finally { setLoading(false) }
  }
  function rememberAccount(account) {
    setAccounts(current => sortUsers([...current.filter(item => !sameUser(item.id, account.id)), account]))
    if (account.id !== selectedId) navigate(pagePath('users', account.id))
    setCreating(false); setForm(null)
  }
  async function save(event) {
    event.preventDefault()
    if (busy) return
    setError(''); setMessage(''); setConfirmReset(null)
    if (![form.first_name, form.last_name, form.nickname].some(value => value.trim())) {
      setError('Indiquez un prénom, un nom ou un pseudonyme.'); return
    }
    if (!form.role.trim()) { setError('Indiquez une fonction ou un rôle.'); return }
    if (isSelf && (!form.is_active || !form.is_admin)) {
      setError('Vous ne pouvez pas désactiver votre compte ni retirer votre propre accès administrateur.'); return
    }
    const payload = {
      email: form.email.trim(), first_name: form.first_name.trim(), last_name: form.last_name.trim(), nickname: form.nickname.trim(),
      role: form.role.trim(), is_admin: form.is_admin, is_active: form.is_active, permissions: { ...form.permissions },
      ...(creating && form.password ? { password: form.password } : {}),
    }
    const wasCreating = creating
    const suppliedPassword = form.password
    setSaving(true)
    try {
      const result = await request(creating ? '/api/users' : `/api/users/${encodeURIComponent(selectedId)}`, { method: creating ? 'POST' : 'PUT', body: JSON.stringify(payload) })
      const saved = result.user ?? result
      rememberAccount(saved)
      const password = result.temporary_password || (wasCreating ? suppliedPassword : '')
      if (password) setTemporaryPassword({ accountId: saved.id, email: saved.email, password })
      setMessage(wasCreating ? 'Utilisateur créé.' : 'Utilisateur enregistré.')
      if (sameUser(saved.id, user?.id)) await refreshUser()
    } catch (failure) { setError(failure.message) }
    finally { setSaving(false) }
  }
  async function resetPassword() {
    if (busy || !selected || !confirmReset || isSelf) return
    setResetting(true); setError(''); setMessage(''); setTemporaryPassword(null)
    try {
      const result = await request(`/api/users/${encodeURIComponent(selected.id)}/reset-password`, { method: 'POST' })
      if (result.user) setAccounts(current => sortUsers(current.map(account => sameUser(account.id, result.user.id) ? result.user : account)))
      setTemporaryPassword({ accountId: selected.id, email: result.user?.email ?? selected.email, password: result.temporary_password })
      setConfirmReset(null); setMessage('Un nouveau mot de passe provisoire a été créé.')
    } catch (failure) { setError(failure.message) }
    finally { setResetting(false) }
  }

  if (!isAdministrator) return <div className="page page-frame users-page"><header className="users-heading"><div className="eyebrow">ADMINISTRATION / UTILISATEURS</div><div className="hero-copy"><h1>Utilisateurs</h1></div></header><p className="users-access-notice" role="alert">La gestion des utilisateurs est réservée aux administrateurs.</p></div>

  return <div className="page page-frame users-page">
    <header className="users-heading"><RouteBreadcrumb labels={{ userId: selected ? displayName(selected) : undefined }}/><div className="hero-copy"><h1>Utilisateurs</h1></div></header>
    {selectedId && !loading && !selected && !loadError && <p className="users-access-notice" role="status">Utilisateur introuvable.</p>}
    <div className="users-toolbar"><span className="users-count">{accounts.length} compte{accounts.length > 1 ? 's' : ''} · {accounts.filter(account => account.is_active).length} actif{accounts.filter(account => account.is_active).length > 1 ? 's' : ''}</span><div className="users-search"><Search size={15}/><input className="form-control" type="search" aria-label="Rechercher un utilisateur" placeholder="Nom, e-mail, fonction…" value={search} onChange={event => setSearch(event.target.value)}/></div><button type="button" className="primary-cta users-add" onClick={addAccount} disabled={busy || loading}>Ajouter un utilisateur<Plus size={16}/></button></div>
    {loadError && <div className="users-load-error" role="alert"><span>{loadError}</span><button type="button" className="text-button" disabled={loading} onClick={reload}><RefreshCw size={14}/>Réessayer</button></div>}
    <div className="users-workspace">
      <section className="users-list" aria-label="Comptes utilisateurs" aria-busy={loading}>
        <div className="users-table-scroll"><table className="users-table"><thead><tr><th scope="col">Nom affiché</th><th scope="col">E-mail</th><th scope="col">Fonction</th><th scope="col">Compte</th><th scope="col">État</th></tr></thead><tbody>
          {visible.map(account => <tr key={account.id} className={sameUser(account.id, selectedId) ? 'is-selected' : ''} aria-selected={sameUser(account.id, selectedId)} onClick={() => selectAccount(account)}>
            <td><button type="button" className="users-open" disabled={busy} onClick={event => { event.stopPropagation(); selectAccount(account) }}>{displayName(account)}{sameUser(account.id, user?.id) && <small>Vous</small>}</button></td>
            <td>{account.email}</td><td>{account.role || '—'}</td><td><span className={`users-account-type ${account.is_admin ? 'is-admin' : ''}`}>{account.is_admin && <ShieldCheck size={13}/>}<span>{account.is_admin ? 'Administrateur' : 'Utilisateur'}</span></span></td><td><span className={account.is_active ? 'users-status-active' : 'users-status-inactive'}>{account.is_active ? 'Actif' : 'Désactivé'}</span></td>
          </tr>)}
        </tbody></table></div>
        {loading ? <p className="users-list-empty">Chargement des comptes…</p> : !visible.length && <p className="users-list-empty">{search ? 'Aucun utilisateur ne correspond à la recherche.' : 'Aucun utilisateur à afficher.'}</p>}
      </section>
      <aside className="users-panel" aria-label="Fiche utilisateur">
        {editing ? <>
          <div className="users-panel-heading"><div><span className="section-kicker">COMPTE UTILISATEUR</span><h2>{creating ? 'Nouvel utilisateur' : displayName(selected)}</h2></div><button className="icon-button" type="button" onClick={closeEditor} disabled={busy} aria-label="Fermer la fiche utilisateur"><X size={18}/></button></div>
          {temporaryPassword && sameUser(temporaryPassword.accountId, selectedId) && <TemporaryPassword key={temporaryPassword.accountId} value={temporaryPassword} onClose={() => setTemporaryPassword(null)}/>}
          <form className="users-form" onSubmit={save} autoComplete="off"><fieldset disabled={busy}>
            <div className="users-field-row"><label>Prénom<input className="form-control" name="first_name" value={form.first_name} onChange={updateField} maxLength="100" autoComplete="off"/></label><label>Nom<input className="form-control" name="last_name" value={form.last_name} onChange={updateField} maxLength="100" autoComplete="off"/></label></div>
            <div className="users-field-row"><label>Pseudonyme<input className="form-control" name="nickname" value={form.nickname} onChange={updateField} maxLength="100" autoComplete="off"/></label><label>Fonction / rôle<input className="form-control" name="role" required value={form.role} onChange={updateField} maxLength="100" autoComplete="off"/></label></div>
            <label>E-mail<input className="form-control" name="email" type="email" required value={form.email} onChange={updateField} maxLength="254" autoComplete="off"/></label>
            {creating && <label>Mot de passe provisoire (facultatif)<input className="form-control" name="password" type="password" value={form.password} onChange={updateField} minLength="12" maxLength="128" autoComplete="new-password" placeholder="Laisser vide pour en générer un"/><small className="users-help">12 caractères minimum. À changer lors de la première connexion.</small></label>}
            <div className="users-account-options"><label><input type="checkbox" name="is_active" checked={form.is_active} onChange={updateField} disabled={isSelf}/>Compte actif</label><label><input type="checkbox" name="is_admin" checked={form.is_admin} onChange={updateField} disabled={isSelf}/>Administrateur</label></div>
            {isSelf && <p className="users-help">Vous conservez votre accès administrateur et votre compte actif.</p>}
            <PermissionMatrix form={form} definitions={definitions} formId={formId} disabled={busy} onChange={(key, mode) => { setForm({ id: selectedId, fields: { ...form, permissions: { ...form.permissions, [key]: mode } } }); setError(''); setMessage('') }}/>
            <button type="submit" className="primary-cta users-save">{saving ? 'Enregistrement…' : creating ? 'Créer l’utilisateur' : 'Enregistrer'}<Check size={16}/></button>
          </fieldset></form>
          {!creating && <section className="users-password-management"><h3>Mot de passe</h3>{isSelf ? <p className="users-help">Votre mot de passe se modifie depuis Mon compte.</p> : confirmReset ? <div className="users-reset-confirm" role="group" aria-label="Confirmer la réinitialisation du mot de passe"><p>Créer un nouveau mot de passe provisoire pour <strong>{selected.email}</strong> ? Le mot de passe actuel sera remplacé.</p><div><button className="outline-button" type="button" disabled={busy} onClick={resetPassword}>{resetting ? 'Réinitialisation…' : 'Réinitialiser le mot de passe'}</button><button type="button" className="text-button" disabled={busy} onClick={() => setConfirmReset(null)}>Annuler</button></div></div> : <button type="button" className="outline-button users-reset-button" disabled={busy} onClick={() => { setConfirmReset(selectedId); setError(''); setMessage('') }}>Réinitialiser le mot de passe<KeyRound size={16}/></button>}</section>}
          {error && <p className="users-error" role="alert">{error}</p>}{message && <p className="users-message" role="status">{message}</p>}
        </> : <div className="users-panel-empty"><ShieldCheck size={25} strokeWidth={1.2}/><span className="section-kicker">COMPTES ET ACCÈS</span><h2>Gérer les utilisateurs</h2><p>Ouvrez un compte pour modifier son identité, ses accès ou son mot de passe. Désactivez un compte pour suspendre son accès.</p></div>}
      </aside>
    </div>
  </div>
}
