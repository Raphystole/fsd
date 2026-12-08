import { useId, useState } from 'react'
import { ArrowUpRight, Eye, EyeOff, KeyRound, LogOut } from 'lucide-react'
import { useAuth } from '../auth/AuthContext'
import RouteBreadcrumb from '../components/RouteBreadcrumb'
import './Auth.css'

function PasswordField({ label, name, autoComplete, minLength, autoFocus = false }) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  return <label className="auth-field" htmlFor={id}>{label}<span className="auth-password-control">
    <input id={id} name={name} className="form-control" type={visible ? 'text' : 'password'} autoComplete={autoComplete} minLength={minLength} maxLength={128} required autoFocus={autoFocus}/>
    <button type="button" className="auth-password-toggle" aria-label={visible ? `Masquer : ${label}` : `Afficher : ${label}`} aria-pressed={visible} onClick={() => setVisible(value => !value)}>{visible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
  </span></label>
}

function AuthLayout({ children }) {
  return <main className="auth-page"><section className="auth-brand-panel"><div className="auth-brand"><img src="/FSD-logo.png" alt=""/><span>FSD</span></div><div><span className="auth-eyebrow">FONDERIES DE SAINT-DIZIER</span><h1>Maintenance</h1><div className="auth-brand-rule"/></div><span className="auth-brand-footer">ESPACE DE GESTION</span></section><section className="auth-form-panel">{children}</section></main>
}

export default function Login() {
  const { login, error: connectionError, refreshUser } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const fields = new FormData(event.currentTarget)
    setSaving(true); setError('')
    try { await login(String(fields.get('login')), String(fields.get('password'))) }
    catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  return <AuthLayout><div className="auth-form-content"><span className="section-kicker">ESPACE MAINTENANCE</span><h2>Connexion</h2><p>Connectez-vous avec votre compte.</p>
    <form onSubmit={submit}><fieldset disabled={saving}>
      <label className="auth-field">Adresse e-mail<input className="form-control" name="login" type="email" maxLength="254" autoComplete="username" placeholder="prenom.nom@fsd-fonderies.fr" required autoFocus/></label>
      <PasswordField label="Mot de passe" name="password" autoComplete="current-password"/>
      <button className="primary-cta auth-submit" type="submit">{saving ? 'Connexion…' : 'Se connecter'}<ArrowUpRight size={18}/></button>
    </fieldset></form>
    {(error || connectionError) && <p className="auth-error" role="alert">{error || connectionError}</p>}
    {connectionError && <button type="button" className="text-button" disabled={saving} onClick={() => refreshUser().catch(err => setError(err.message))}>Réessayer la connexion au serveur</button>}
  </div></AuthLayout>
}

export function PasswordChange({ mandatory = false }) {
  const { user, changePassword, logout } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (saving) return
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    if (fields.new_password !== fields.confirm_password) { setError('Les deux nouveaux mots de passe ne correspondent pas.'); return }
    if (fields.current_password === fields.new_password) { setError('Choisissez un mot de passe différent du mot de passe actuel.'); return }
    setSaving(true); setError(''); setMessage('')
    try { await changePassword(fields.current_password, fields.new_password); form.reset(); setMessage('Votre mot de passe a été modifié.') }
    catch (err) { setError(err.message) }
    finally { setSaving(false) }
  }
  const content = <div className="auth-form-content"><KeyRound size={25} strokeWidth={1.4}/><h2>{mandatory ? 'Choisir votre mot de passe' : 'Changer de mot de passe'}</h2>
    <p>{mandatory ? `${user.display_name}, remplacez votre mot de passe temporaire pour accéder au site.` : 'Choisissez un mot de passe d’au moins 12 caractères.'}</p>
    <form onSubmit={submit}><fieldset disabled={saving}>
      <PasswordField label={mandatory ? 'Mot de passe temporaire' : 'Mot de passe actuel'} name="current_password" autoComplete="current-password" autoFocus={mandatory}/>
      <PasswordField label="Nouveau mot de passe · 12 caractères minimum" name="new_password" autoComplete="new-password" minLength={12}/>
      <PasswordField label="Confirmer le nouveau mot de passe" name="confirm_password" autoComplete="new-password" minLength={12}/>
      <button type="submit" className="primary-cta auth-submit">{saving ? 'Enregistrement…' : 'Enregistrer le mot de passe'}<ArrowUpRight size={18}/></button>
    </fieldset></form>
    {error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="auth-success" role="status">{message}</p>}
    {mandatory && <button className="text-button auth-signout" disabled={saving} onClick={() => logout().catch(err => setError(err.message))}><LogOut size={15}/>Se déconnecter</button>}
  </div>
  return mandatory ? <AuthLayout>{content}</AuthLayout> : content
}

export function Account() {
  const { user } = useAuth()
  return <div className="page page-frame account-page"><header><RouteBreadcrumb/><div className="hero-copy"><h1>{user.display_name}</h1></div></header><div className="account-content"><dl className="account-identity"><div><dt>Adresse e-mail</dt><dd>{user.email}</dd></div><div><dt>Fonction</dt><dd>{user.role || 'Non renseignée'}</dd></div><div><dt>Profil</dt><dd>{user.is_admin ? 'Administrateur' : 'Accès personnalisés'}</dd></div></dl><PasswordChange/></div></div>
}
