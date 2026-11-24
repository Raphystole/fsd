import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Plus, Search, X } from 'lucide-react';
import { apiFetch, apiError } from '../auth/api';
import './PlanningTeamDialog.css';

const DAYS = [
  { day: 1, label: 'Lundi' }, { day: 2, label: 'Mardi' },
  { day: 3, label: 'Mercredi' }, { day: 4, label: 'Jeudi' },
  { day: 5, label: 'Vendredi' }, { day: 6, label: 'Samedi' },
  { day: 7, label: 'Dimanche' },
];

function emptyDraft() {
  return {
    first_name: '', last_name: '', job_title: '', team_name: '', work_pattern: '',
    is_active: true, selectedDays: [],
    hours: Object.fromEntries(DAYS.map(({ day }) => [day, { start: '', end: '' }])),
  };
}

function fromPerson(person) {
  const next = emptyDraft();
  const schedule = Array.isArray(person.default_schedule) ? person.default_schedule : [];
  for (const item of schedule) {
    const day = Number(item.day);
    if (!DAYS.some((entry) => entry.day === day)) continue;
    next.selectedDays.push(day);
    next.hours[day] = { start: item.start || '', end: item.end || '' };
  }
  return {
    ...next, first_name: person.first_name || '', last_name: person.last_name || '',
    job_title: person.job_title || '', team_name: person.team_name || '',
    work_pattern: person.work_pattern || '', is_active: person.is_active !== false,
  };
}

export default function PlanningTeamDialog({ people = [], onSaved, onClose }) {
  const dialogRef = useRef(null);
  const firstNameRef = useRef(null);
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); if (previous?.isConnected) previous.focus(); };
  }, []);

  function changeField(key, value) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function choosePerson(person) {
    if (saving) return;
    setEditingId(person.id); setDraft(fromPerson(person)); setError(''); setNotice('');
    firstNameRef.current?.focus();
  }

  function newPerson() {
    if (saving) return;
    setEditingId(null); setDraft(emptyDraft()); setError(''); setNotice('');
    firstNameRef.current?.focus();
  }

  function changeDay(day, checked) {
    setDraft((current) => ({ ...current, selectedDays: checked
      ? [...new Set([...current.selectedDays, day])]
      : current.selectedDays.filter((value) => value !== day) }));
  }

  function changeTime(day, key, value) {
    setDraft((current) => ({ ...current, hours: {
      ...current.hours, [day]: { ...current.hours[day], [key]: value },
    } }));
  }

  async function save(event) {
    event.preventDefault();
    if (saving) return;
    setError(''); setNotice('');
    if (!draft.first_name.trim() || !draft.last_name.trim()) {
      setError('Renseignez le prénom et le nom.'); return;
    }
    const schedule = [];
    for (const { day, label } of DAYS) {
      if (!draft.selectedDays.includes(day)) continue;
      const { start, end } = draft.hours[day];
      if (Boolean(start) !== Boolean(end)) {
        setError(`${label} : renseignez le début et la fin, ou laissez les deux horaires vides.`); return;
      }
      if (start && start === end) {
        setError(`${label} : les horaires de début et de fin doivent être différents.`); return;
      }
      schedule.push({ day, start: start || null, end: end || null });
    }
    const payload = {
      first_name: draft.first_name.trim(), last_name: draft.last_name.trim(),
      job_title: draft.job_title.trim(), team_name: draft.team_name.trim(),
      work_pattern: draft.work_pattern || null, default_schedule: schedule,
      is_active: draft.is_active,
    };
    setSaving(true);
    try {
      const response = await apiFetch(editingId ? `/api/planning/team/${editingId}` : '/api/planning/team', {
        method: editingId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(await apiError(response, 'Impossible d’enregistrer cette personne.'));
      const saved = await response.json();
      onSaved(saved); setEditingId(saved.id); setDraft(fromPerson(saved));
      setNotice('Le profil a été enregistré.');
    } catch (err) {
      setError(err.message || 'Impossible d’enregistrer cette personne.');
    } finally { setSaving(false); }
  }

  const term = search.trim().toLocaleLowerCase('fr');
  const visiblePeople = people.filter((person) =>
    `${person.display_name || `${person.first_name || ''} ${person.last_name || ''}`} ${person.team_name || ''}`.toLocaleLowerCase('fr').includes(term));

  return <dialog ref={dialogRef} className="planning-team-dialog" aria-labelledby="planning-team-title"
    onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
    onClick={(event) => {
      if (saving || event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      const outside = event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom;
      if (outside) onClose();
    }}>
    <header className="planning-team-header">
      <div><span className="planning-team-eyebrow">PLANNING ÉQUIPES</span><h2 id="planning-team-title">Gérer les équipes</h2></div>
      <button type="button" className="planning-team-close" aria-label="Fermer la gestion des équipes" onClick={onClose} disabled={saving}><X size={20} /></button>
    </header>
    <div className="planning-team-layout">
      <aside className="planning-team-directory" aria-label="Personnes de l’équipe">
        <button type="button" className="planning-team-button" onClick={newPerson} disabled={saving}><Plus size={16} /> Ajouter une personne</button>
        <div className="planning-team-search"><Search size={15} /><input className="form-control" aria-label="Rechercher dans l’équipe" placeholder="Rechercher…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <div className="planning-team-people">
          {visiblePeople.map((person) => <button type="button" key={person.id} disabled={saving}
            className={`planning-team-person${editingId === person.id ? ' is-selected' : ''}`}
            aria-pressed={editingId === person.id} onClick={() => choosePerson(person)}>
            <strong>{person.display_name || `${person.first_name} ${person.last_name}`}</strong>
            <small>{person.team_name || 'Sans équipe'}{person.is_active === false ? ' · Inactif' : ''}</small>
          </button>)}
          {!visiblePeople.length && <p className="planning-team-hint">{people.length ? 'Aucune personne trouvée.' : 'Aucune personne pour le moment.'}</p>}
        </div>
      </aside>
      <form className="planning-team-form" onSubmit={save}>
        <div className="planning-team-feedback">
          {error && <div className="planning-team-error" role="alert">{error}</div>}
          {notice && <div className="planning-team-success" role="status"><Check size={15} />{notice}</div>}
        </div>
        <h3>{editingId ? 'Modifier une personne' : 'Ajouter une personne'}</h3>
        <div className="planning-team-fields">
          <label>Prénom<input ref={firstNameRef} className="form-control" required maxLength={100} value={draft.first_name} disabled={saving} onChange={(event) => changeField('first_name', event.target.value)} /></label>
          <label>Nom<input className="form-control" required maxLength={100} value={draft.last_name} disabled={saving} onChange={(event) => changeField('last_name', event.target.value)} /></label>
          <label>Poste<input className="form-control" maxLength={100} value={draft.job_title} disabled={saving} onChange={(event) => changeField('job_title', event.target.value)} /></label>
          <label>Équipe<input className="form-control" maxLength={100} value={draft.team_name} disabled={saving} onChange={(event) => changeField('team_name', event.target.value)} /></label>
          <label>Rythme de travail<select className="form-control" value={draft.work_pattern} disabled={saving} onChange={(event) => changeField('work_pattern', event.target.value)}><option value="">Non renseigné</option><option value="journee">Journée</option><option value="3x8">3 × 8</option></select></label>
          <label className="planning-team-active"><input type="checkbox" checked={draft.is_active} disabled={saving} onChange={(event) => changeField('is_active', event.target.checked)} /> Personne active</label>
        </div>
        <fieldset className="planning-team-schedule" disabled={saving}>
          <legend>Semaine habituelle</legend>
          <p className="planning-team-hint">Cochez les jours travaillés. Les horaires sont facultatifs ; une fin avant le début correspond au lendemain.</p>
          <div className="planning-team-schedule-heading" aria-hidden="true"><span>Jour travaillé</span><span>Début</span><span>Fin</span></div>
          {DAYS.map(({ day, label }) => {
            const selected = draft.selectedDays.includes(day);
            const hours = draft.hours[day];
            return <div className={`planning-team-day${selected ? ' is-worked' : ''}`} key={day}>
              <label className="planning-team-day-check"><input type="checkbox" checked={selected} onChange={(event) => changeDay(day, event.target.checked)} />{label}</label>
              <input className="form-control" type="time" aria-label={`${label} : début`} value={hours.start} disabled={!selected || saving} onChange={(event) => changeTime(day, 'start', event.target.value)} />
              <div><input className="form-control" type="time" aria-label={`${label} : fin`} value={hours.end} disabled={!selected || saving} onChange={(event) => changeTime(day, 'end', event.target.value)} />{selected && hours.start && hours.end && hours.end < hours.start && <small className="planning-team-next-day">Le lendemain</small>}</div>
            </div>;
          })}
        </fieldset>
        <footer className="planning-team-footer"><button className="planning-team-button" type="button" onClick={onClose} disabled={saving}>Fermer</button><button className="planning-team-button is-primary" type="submit" disabled={saving}>{saving ? <><Loader2 size={15} className="planning-team-spin" /> Enregistrement…</> : 'Enregistrer'}</button></footer>
      </form>
    </div>
  </dialog>;
}
