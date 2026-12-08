import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import RouteBreadcrumb from '../components/RouteBreadcrumb';
import { useAuth } from '../auth/AuthContext';
import { apiError, apiFetch } from '../auth/api';
import PlanningTeamDialog from './PlanningTeamDialog';
import '../App.css';
import './Planning.css';

function parisToday() {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(new Date());
  const value = type => Number(parts.find(part => part.type === type)?.value);
  return new Date(value('year'), value('month') - 1, value('day'), 12);
}

function weekMonday(date) {
  const monday = new Date(date);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function personName(person) {
  return person.display_name || [person.first_name, person.last_name].filter(Boolean).join(' ');
}

function DefaultHours({ person, day }) {
  const schedule = Array.isArray(person.default_schedule) ? person.default_schedule : [];
  const entry = schedule.find(item => Number(item.day) === day);
  if (entry?.start && entry?.end) {
    const overnight = entry.end < entry.start;
    const label = `${entry.start} – ${entry.end}${overnight ? ', fin le lendemain' : ''}`;
    return <span className="planning-hours" aria-label={label} title={overnight ? 'Fin le lendemain (+1 j)' : undefined}>
      {entry.start} – {entry.end}{overnight ? ' +1 j' : ''}
    </span>;
  }
  if (entry) return <span className="planning-unspecified">À préciser</span>;
  return <span className="planning-rest">{schedule.length > 0 ? 'Repos' : '—'}</span>;
}

export default function Planning() {
  const { can } = useAuth();
  const [query, setQuery] = useSearchParams();
  const requestedWeek = query.get('semaine');
  const canEdit = can('planning', 'write');
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [teamOpen, setTeamOpen] = useState(false);
  const monday = useMemo(() => {
    const date = new Date(`${requestedWeek}T12:00:00`);
    return dateKey(date) === requestedWeek ? weekMonday(date) : weekMonday(parisToday());
  }, [requestedWeek]);

  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await apiFetch('/api/planning/team');
        if (!response.ok) throw new Error(await apiError(response, 'Impossible de charger le répertoire des équipes.'));
        const data = await response.json();
        if (active) setPeople(data);
      } catch (exception) {
        if (active) setError(exception.message || 'Impossible de charger le répertoire des équipes.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadAttempt]);

  const activePeople = useMemo(() => people.filter(person => person.is_active).sort((first, second) => {
    const firstKey = [first.last_name, first.first_name, first.display_name].filter(Boolean).join(' ');
    const secondKey = [second.last_name, second.first_name, second.display_name].filter(Boolean).join(' ');
    return firstKey.localeCompare(secondKey, 'fr');
  }), [people]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(day.getDate() + index);
    return day;
  }), [monday]);
  const todayKey = dateKey(parisToday());
  const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
  const weekLabel = `${shortDate.format(days[0])} – ${shortDate.format(days[6])} ${days[6].getFullYear()}`;

  function setMonday(date) {
    const next = new URLSearchParams(query);
    const key = dateKey(date);
    if (key === dateKey(weekMonday(parisToday()))) next.delete('semaine');
    else next.set('semaine', key);
    setQuery(next);
  }

  function moveWeek(direction) {
    const next = new Date(monday);
    next.setDate(next.getDate() + direction * 7);
    setMonday(next);
  }

  function upsert(saved) {
    setPeople(previous => {
      const exists = previous.some(person => person.id === saved.id);
      return exists ? previous.map(person => person.id === saved.id ? saved : person) : [...previous, saved];
    });
  }

  return (
    <section className="page page-frame planning-page" aria-labelledby="planning-title">
      <header className="planning-header">
        <div>
          <RouteBreadcrumb className="planning-eyebrow"/>
          <h1 id="planning-title">Planning des équipes</h1>
          <p className="planning-description">Horaires par défaut</p>
        </div>
        <button type="button" className="outline-button planning-button" disabled={!canEdit || loading || Boolean(error)}
          onClick={() => setTeamOpen(true)}>Gérer les équipes</button>
      </header>

      <nav className="planning-week-nav" aria-label="Navigation par semaine">
        <button type="button" className="planning-button" aria-label="Semaine précédente" onClick={() => moveWeek(-1)}>‹</button>
        <h2 className="planning-week-label" aria-live="polite">{weekLabel}</h2>
        <button type="button" className="planning-button" aria-label="Semaine suivante" onClick={() => moveWeek(1)}>›</button>
        <button type="button" className="planning-button" onClick={() => setMonday(weekMonday(parisToday()))}>Cette semaine</button>
      </nav>

      {error && <div className="planning-error" role="alert"><p>{error}</p>
        <button type="button" className="planning-button" onClick={() => {
          setLoading(true);
          setError('');
          setLoadAttempt(previous => previous + 1);
        }}>Réessayer</button>
      </div>}
      {loading ? <p role="status" className="planning-status">Chargement des équipes…</p> : error ? null : activePeople.length === 0 ? (
        <p className="planning-empty">Aucun membre actif dans le répertoire.</p>
      ) : <div className="planning-table-wrapper">
        <table className="planning-table" aria-label={`Calendrier des équipes du ${weekLabel}`}>
          <thead><tr>
            <th scope="col">Membre de l’équipe</th>
            {days.map(day => <th key={dateKey(day)} scope="col" className={dateKey(day) === todayKey ? 'planning-today' : ''}>
              {new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(day)}
              <time className="planning-day-date" dateTime={dateKey(day)}>{shortDate.format(day)}</time>
            </th>)}
          </tr></thead>
          <tbody>{activePeople.map(person => <tr key={person.id}>
            <th scope="row">
              {personName(person)}
              {(person.job_title || person.team_name) && <span className="planning-person-meta">
                {[person.job_title, person.team_name].filter(Boolean).join(' · ')}
              </span>}
              {person.work_pattern && <span className="planning-person-pattern">
                {person.work_pattern === '3x8' ? '3×8' : person.work_pattern === 'journee' ? 'Journée' : person.work_pattern}
              </span>}
            </th>
            {days.map((day, index) => <td key={dateKey(day)} className={dateKey(day) === todayKey ? 'planning-today' : ''}>
              <DefaultHours person={person} day={index + 1} />
            </td>)}
          </tr>)}</tbody>
        </table>
      </div>}

      {teamOpen && canEdit && <PlanningTeamDialog people={people} onSaved={upsert} onClose={() => setTeamOpen(false)} />}
    </section>
  );
}
