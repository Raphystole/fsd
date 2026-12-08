import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import RouteBreadcrumb from '../components/RouteBreadcrumb';
import { useRouteParams, workOrderPath } from '../data/navigation';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Edit3, Loader2, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { apiFetch, apiError } from '../auth/api';
import SearchableSelect from '../components/SearchableSelect';
import WorkOrderParts from '../components/WorkOrderParts';
import './Interventions.css';
import './WorkOrderEditor.css';

const API = '/api/work-orders';
const PAGE_SIZE = 20;
const MAX_PRIORITY = 2_147_483_647;
const CATEGORIES = [{ value: 'correctif', label: 'Correctif' }, { value: 'preventif', label: 'Préventif' }, { value: 'amelioration', label: 'Amélioration' }, { value: 'reglementaire', label: 'Contrôle réglementaire' }, { value: 'autre', label: 'Autre' }];
const STATUSES = [{ value: 'a_faire', label: 'À faire' }, { value: 'planifie', label: 'Planifié' }, { value: 'en_cours', label: 'En cours' }, { value: 'en_attente', label: 'En attente' }, { value: 'termine', label: 'Terminé' }, { value: 'annule', label: 'Annulé' }];
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }).format(new Date());
const emptyDraft = () => ({ title: '', description: '', category: 'correctif', priority: '', status: 'a_faire', order_date: today(), equipment_id: '', component_id: '', assignee_ids: [] });
const validPriority = (value) => /^\d+$/.test(String(value)) && Number(value) <= MAX_PRIORITY;
const toDraft = (item) => ({ title: item.title || '', description: item.description || '', category: item.category, priority: item.priority, status: item.status, order_date: item.order_date, equipment_id: item.equipment_id || '', component_id: item.component_id || '', assignee_ids: (item.assignees || []).map((person) => person.id), version: item.version });
const label = (values, value) => values.find((item) => item.value === value)?.label || value || '—';
const formatDate = (value) => value ? new Intl.DateTimeFormat('fr-FR').format(new Date(`${value}T12:00:00`)) : '—';
const formatTimestamp = (value) => value ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—';

async function request(path, init = {}) {
  const response = await apiFetch(path, init);
  if (!response.ok) {
    const error = new Error(await apiError(response, 'Une erreur est survenue. Veuillez réessayer.'));
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

function Choices({ values }) {
  return values.map((item) => <option key={item.value} value={item.value}>{item.label}</option>);
}

function Assignees({ people, selected, onChange, disabled }) {
  const [search, setSearch] = useState('');
  const visible = people.filter((person) => person.display_name.toLocaleLowerCase('fr').includes(search.toLocaleLowerCase('fr')));
  return <fieldset className="ot-assignees" disabled={disabled}>
    <legend>Personnes affectées <span className="ot-muted">({selected.length})</span></legend>
    {people.length > 5 && <input className="form-control" aria-label="Rechercher une personne" placeholder="Rechercher une personne…" value={search} onChange={(event) => setSearch(event.target.value)} />}
    <div className="ot-assignee-list">
      {visible.map((person) => <label className="ot-check" key={person.id}>
        <input type="checkbox" checked={selected.includes(person.id)} onChange={(event) => onChange(event.target.checked ? [...selected, person.id] : selected.filter((id) => id !== person.id))} />
        <span>{person.display_name}{!person.is_active && <small> · Inactif</small>}</span>
      </label>)}
      {!visible.length && <p className="ot-muted">{people.length ? 'Aucune personne trouvée.' : 'Aucune personne dans l’équipe. Ajoutez une personne depuis Planning équipes → Gérer les équipes.'}</p>}
    </div>
    <small className="ot-muted">L’affectation est facultative. Plusieurs personnes peuvent être sélectionnées.</small>
  </fieldset>;
}

function WorkOrderEditor({
  editing, record, draft, setDraft, options, optionsReady, saving, conflict, error,
  onSave, onClose, onReload,
}) {
  const dialogRef = useRef(null);
  const titleRef = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const dialog = dialogRef.current;
    dialog.showModal();
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  const disabled = saving || conflict || !optionsReady;
  const equipments = options.equipments || [];
  const equipment = equipments.find((item) => item.id === draft.equipment_id);
  const equipmentChoices = [
    { value: '', label: 'Intervention générale' },
    ...equipments.map((item) => ({
      value: item.id,
      label: item.code === item.name || !item.code ? item.name : `${item.code} · ${item.name}`,
    })),
  ];
  const componentChoices = [
    { value: '', label: 'Équipement complet' },
    ...(equipment?.components || []).map((item) => {
      const path = (item.path?.length ? item.path : [item.name]).join(' › ');
      const label = item.code && !item.code.startsWith('node-') ? `${path} (${item.code})` : path;
      return { value: item.id, label };
    }),
  ];
  const assignmentPeople = (options.team_members || []).filter((person) => person.is_active !== false);
  for (const person of record?.assignees || []) {
    if (!assignmentPeople.some((item) => item.id === person.id)) assignmentPeople.push(person);
  }

  function changeDraft(key, value) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function changeEquipment(equipmentId) {
    setDraft((current) => (
      equipmentId === current.equipment_id
        ? current
        : { ...current, equipment_id: equipmentId, component_id: '' }
    ));
  }

  return (
    <dialog
      ref={dialogRef}
      className="ot-editor-dialog"
      aria-labelledby="ot-editor-title"
      aria-busy={saving}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onClick={(event) => {
        if (saving || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const outside = event.clientX < bounds.left || event.clientX > bounds.right
          || event.clientY < bounds.top || event.clientY > bounds.bottom;
        if (outside) onClose();
      }}
    >
      <header className="ot-panel-heading ot-editor-header">
        <div>
          {editing && <span className="ot-eyebrow">{record.reference}</span>}
          <h2 id="ot-editor-title">{editing ? 'Modifier l’ordre de travail' : 'Nouvel ordre de travail'}</h2>
        </div>
        <button type="button" className="ot-icon-button" aria-label="Fermer le formulaire" disabled={saving} onClick={onClose}>
          <X size={20} />
        </button>
      </header>
      <form className="ot-editor-form" onSubmit={onSave}>
        {error && (
          <div className="ot-editor-feedback">
            <div className="ot-message ot-error" role="alert">
              {error}
              {conflict && <button type="button" onClick={onReload}>Recharger la dernière version</button>}
            </div>
          </div>
        )}
        <div className="ot-editor-content">
          <div className="ot-editor-fields">
            <label>
              Titre
              <input ref={titleRef} className="form-control" required maxLength={200} value={draft.title}
                disabled={disabled} onChange={(event) => changeDraft('title', event.target.value)} />
            </label>
            <div className="ot-form-grid ot-editor-meta">
              <label>
                Catégorie
                <select className="form-control" value={draft.category} disabled={disabled}
                  onChange={(event) => changeDraft('category', event.target.value)}>
                  <Choices values={options.categories?.length ? options.categories : CATEGORIES} />
                </select>
              </label>
              <label>
                Priorité
                <input className="form-control" type="number" required min="0" max={MAX_PRIORITY} step="1"
                  value={draft.priority} disabled={disabled}
                  onChange={(event) => changeDraft('priority', event.target.value)} />
              </label>
              <label>
                Statut
                <select className="form-control" value={draft.status} disabled={disabled}
                  onChange={(event) => changeDraft('status', event.target.value)}>
                  <Choices values={options.statuses?.length ? options.statuses : STATUSES} />
                </select>
              </label>
              <label>
                Date de création
                <input type="date" className="form-control" required value={draft.order_date} disabled={disabled}
                  onChange={(event) => changeDraft('order_date', event.target.value)} />
              </label>
            </div>
            <div className="ot-editor-targets">
              <SearchableSelect
                label="Équipement"
                options={equipmentChoices}
                value={draft.equipment_id}
                placeholder="Rechercher un équipement…"
                disabled={disabled}
                onChange={changeEquipment}
              />
              <SearchableSelect
                key={draft.equipment_id}
                label="Composant"
                options={componentChoices}
                value={equipment ? draft.component_id : undefined}
                placeholder={equipment ? 'Rechercher un composant…' : 'Choisir d’abord un équipement'}
                disabled={disabled || !equipment}
                help={equipment && !equipment.components?.length ? 'Cet équipement ne comporte pas encore de composant.' : undefined}
                onChange={(value) => changeDraft('component_id', value)}
              />
            </div>
          </div>
          <div className="ot-editor-details">
            <label>
              Description
              <textarea className="form-control" rows={3} maxLength={20000} value={draft.description}
                disabled={disabled} onChange={(event) => changeDraft('description', event.target.value)} />
            </label>
            <Assignees people={assignmentPeople} selected={draft.assignee_ids} disabled={disabled}
              onChange={(value) => changeDraft('assignee_ids', value)} />
          </div>
        </div>
        <footer className="ot-form-actions ot-editor-footer">
          <button type="button" className="ot-button" disabled={saving} onClick={onClose}>Annuler</button>
          <button type="submit" className="ot-button ot-button-primary" disabled={disabled}>
            {saving ? <><Loader2 className="ot-spin" size={16} /> Enregistrement…</> : editing ? 'Enregistrer' : 'Créer l’OT'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export default function Interventions() {
  const navigate = useNavigate();
  const location = useLocation();
  const { orderReference } = useRouteParams();
  const referenceMatch = /^OT-(\d+)$/i.exec(orderReference ?? '');
  const orderId = Number(referenceMatch?.[1]);
  const selectedId = Number.isSafeInteger(orderId) && orderId > 0 ? orderId : null;
  const { can } = useAuth();
  const canRead = can('interventions');
  const canWrite = can('interventions', 'write');
  const [options, setOptions] = useState({ categories: CATEGORIES, statuses: STATUSES, equipments: [], team_members: [] });
  const [optionsReady, setOptionsReady] = useState(false);
  const [optionsError, setOptionsError] = useState('');
  const [optionsRevision, setOptionsRevision] = useState(0);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', category: '', priority: '', assignee_id: '', equipment_id: '' });
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState(null);
  const editorMode = editor?.selectedId === selectedId ? editor.mode : null;
  const [loadedRecord, setRecord] = useState(null);
  const record = loadedRecord?.id === selectedId ? loadedRecord : null;
  const [draft, setDraft] = useState(emptyDraft);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailRevision, setDetailRevision] = useState(0);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const panelRef = useRef(null);
  const newOrderButton = useRef(null);
  const selectedButton = useRef(null);
  const saveGeneration = useRef(0);
  const categories = options.categories?.length ? options.categories : CATEGORIES;
  const statuses = options.statuses?.length ? options.statuses : STATUSES;

  useEffect(() => {
    const timeout = setTimeout(() => { setSearch(searchInput.trim()); setOffset(0); }, 250);
    return () => clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- A new options request invalidates the previous choices until it completes.
    setOptionsReady(false);
    request(`${API}/options`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) { setOptions(data); setOptionsError(''); setOptionsReady(true); }
    }).catch((err) => { if (!controller.signal.aborted) setOptionsError(err.message); });
    return () => controller.abort();
  }, [canRead, optionsRevision]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Filters and pagination start a new server request.
    setLoading(true); setListError('');
    const query = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) });
    if (search) query.set('search', search);
    Object.entries(filters).forEach(([key, value]) => { if (value) query.set(key, value); });
    request(`${API}?${query}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return;
      setItems(data.items); setTotal(data.total);
      if (offset && offset >= data.total) setOffset(Math.max(0, Math.floor(Math.max(0, data.total - 1) / PAGE_SIZE) * PAGE_SIZE));
    }).catch((err) => { if (!controller.signal.aborted) { setListError(err.message); setItems([]); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [canRead, filters, search, offset, revision]);

  useEffect(() => {
    if (!selectedId || !canRead) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The selected record is fetched independently from the paginated list.
    setDetailLoading(true); setDetailError('');
    request(`${API}/${selectedId}`, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setRecord(data);
    }).catch((err) => { if (!controller.signal.aborted) setDetailError(err.message); }).finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, canRead, detailRevision]);

  useEffect(() => {
    if (!selectedId) return;
    const frame = requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [selectedId]);

  function closePanel() {
    if (saving) return;
    saveGeneration.current += 1;
    navigate({ pathname: workOrderPath(), search: location.search });
    setRecord(null); setNotice('');
    const trigger = selectedButton.current;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }
  function closeEditor() {
    if (saving) return;
    setEditor(null); setFormError(''); setConflict(false);
  }
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape' && !event.defaultPrevented && selectedId && !editorMode && !saving) {
        event.preventDefault();
        closePanel();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  });

  function openRecord(item, button) {
    if (!canRead || saving) return;
    selectedButton.current = button; setRecord(null); setNotice(''); setDetailError('');
    if (selectedId === item.id) setDetailRevision((value) => value + 1);
    else navigate({ pathname: workOrderPath(item.id), search: location.search });
  }
  function createOrder() {
    if (!canWrite || saving || !optionsReady) return;
    setDraft(emptyDraft()); setFormError(''); setConflict(false); setEditor({ mode: 'create', selectedId });
  }
  function editOrder() {
    if (!canWrite || !record || saving || !optionsReady) return;
    setDraft(toDraft(record)); setFormError(''); setConflict(false); setEditor({ mode: 'edit', selectedId });
  }
  function changeFilter(key, value) {
    if (key === 'priority' && value !== '' && !validPriority(value)) return;
    setFilters((current) => ({ ...current, [key]: value })); setOffset(0);
  }
  async function saveOrder(event) {
    event.preventDefault();
    if (!canWrite || saving || !optionsReady || conflict || !editorMode) return;
    const editing = editorMode === 'edit';
    if (!validPriority(draft.priority)) {
      setFormError('Saisissez un nombre entier pour la priorité.');
      return;
    }
    const generation = ++saveGeneration.current;
    setSaving(true); setFormError('');
    try {
      const payload = { ...draft, title: draft.title.trim(), description: draft.description.trim(), priority: Number(draft.priority), equipment_id: draft.equipment_id || null, component_id: draft.component_id || null };
      const data = await request(editing ? `${API}/${record.id}` : API, { method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (generation !== saveGeneration.current) return;
      if (!editing) selectedButton.current = newOrderButton.current;
      setRecord(data);
      if (selectedId !== data.id) navigate({ pathname: workOrderPath(data.id), search: location.search });
      setEditor(null);
      setNotice('L’ordre de travail a été enregistré.');
      setRevision((value) => value + 1);
    } catch (err) {
      if (generation !== saveGeneration.current) return;
      if (err.status === 409) { setConflict(true); setFormError('Cet ordre de travail a été modifié entre-temps. Rechargez la dernière version avant de reprendre vos modifications.'); }
      else setFormError(err.message);
    } finally { if (generation === saveGeneration.current) setSaving(false); }
  }
  function reloadRecord() {
    if (!canRead || saving) return;
    closeEditor();
    setNotice('');
    setDetailRevision((value) => value + 1);
  }
  const hasFilters = searchInput || Object.values(filters).some(Boolean);

  if (!canRead) return <div className="page page-frame interventions-page"><p role="alert">Vous n’avez pas accès aux interventions.</p></div>;

  return <div className="page page-frame interventions-page">
    <header className="ot-page-header"><RouteBreadcrumb className="ot-breadcrumb" labels={{ orderReference: record?.reference }}/><div className="ot-title-row"><div className="ot-hero-copy"><h1>Interventions</h1></div></div></header>
    {orderReference && !selectedId && <p className="ot-message ot-error" role="alert">Référence d’ordre de travail invalide.</p>}
    <div className={`ot-layout${selectedId ? ' ot-layout-open' : ''}`}>
      <section className="ot-list-section" aria-label="Liste des ordres de travail">
        <div className="ot-toolbar"><div className="ot-search"><Search size={17} /><input className="form-control" aria-label="Rechercher un ordre de travail" placeholder="Rechercher un OT…" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /></div><div className="ot-toolbar-actions">{canWrite && <button ref={newOrderButton} className="ot-button ot-button-primary" type="button" onClick={createOrder} disabled={!optionsReady || saving}><Plus size={17} /> Nouveau OT</button>}</div></div>
        <div className="ot-filters">
          <select className="form-control" aria-label="Filtrer par statut" value={filters.status} onChange={(event) => changeFilter('status', event.target.value)}><option value="">Tous les statuts</option><Choices values={statuses} /></select>
          <select className="form-control" aria-label="Filtrer par catégorie" value={filters.category} onChange={(event) => changeFilter('category', event.target.value)}><option value="">Toutes les catégories</option><Choices values={categories} /></select>
          <input className="form-control" type="number" min="0" max={MAX_PRIORITY} step="1" aria-label="Filtrer par priorité" placeholder="Toutes les priorités" value={filters.priority} onChange={(event) => changeFilter('priority', event.target.value)} />
          <select className="form-control" aria-label="Filtrer par personne affectée" value={filters.assignee_id} onChange={(event) => changeFilter('assignee_id', event.target.value)}><option value="">Toutes les personnes</option>{(options.team_members || []).map((person) => <option key={person.id} value={person.id}>{person.display_name}{person.is_active === false ? ' (inactif)' : ''}</option>)}</select>
          <select className="form-control" aria-label="Filtrer par équipement" value={filters.equipment_id} onChange={(event) => changeFilter('equipment_id', event.target.value)}><option value="">Tous les équipements</option>{(options.equipments || []).map((item) => <option key={item.id} value={item.id}>{item.code ? `${item.code} · ` : ''}{item.name}</option>)}</select>
          {hasFilters && <button type="button" className="ot-filter-reset" onClick={() => { setSearchInput(''); setSearch(''); setFilters({ status: '', category: '', priority: '', assignee_id: '', equipment_id: '' }); setOffset(0); }}>Effacer les filtres</button>}
        </div>
        {optionsError && <div className="ot-message ot-error" role="alert">Les choix de saisie n’ont pas pu être chargés. {optionsError}<button type="button" onClick={() => setOptionsRevision((value) => value + 1)}>Réessayer</button></div>}
        <div className="ot-table-wrap" aria-busy={loading}>
          <table className="ot-table"><thead><tr><th>Référence / Titre</th><th>Cible</th><th>Catégorie</th><th>Priorité</th><th>Statut</th><th>Date de création</th><th>Affectation</th></tr></thead><tbody>
            {loading ? <tr><td colSpan={7}><div className="ot-empty"><Loader2 size={20} className="ot-spin" /><span>Chargement des interventions…</span></div></td></tr> : listError ? <tr><td colSpan={7}><div className="ot-empty" role="alert"><p>{listError}</p><button className="ot-button" type="button" onClick={() => setRevision((value) => value + 1)}><RefreshCw size={15} /> Réessayer</button></div></td></tr> : !items.length ? <tr><td colSpan={7}><div className="ot-empty"><strong>{hasFilters ? 'Aucun ordre de travail ne correspond aux filtres.' : 'Aucun ordre de travail pour le moment.'}</strong><p>{hasFilters ? 'Modifiez les filtres pour afficher d’autres interventions.' : canWrite ? 'Créez un premier OT avec le bouton « Nouveau OT ».' : 'Les ordres de travail apparaîtront ici.'}</p></div></td></tr> : items.map((item) => <tr key={item.id} className={selectedId === item.id ? 'ot-row-selected' : ''} onClick={(event) => openRecord(item, event.currentTarget.querySelector('button'))}>
              <td><button type="button" className="ot-row-link" aria-label={`Ouvrir ${item.reference} : ${item.title}`} onClick={(event) => { event.stopPropagation(); openRecord(item, event.currentTarget); }}><small>{item.reference}</small><strong>{item.title}</strong></button></td>
              <td className="ot-target-cell">{item.target_path?.length ? item.target_path.join(' › ') : 'Intervention générale'}</td><td>{label(categories, item.category)}</td><td>{item.priority}</td><td><span className={`ot-badge ot-status-${item.status}`}>{label(statuses, item.status)}</span></td><td className="ot-date-cell">{formatDate(item.order_date)}</td><td>{item.assignees?.length ? item.assignees.map((person) => person.display_name).join(', ') : <span className="ot-muted">Non affecté</span>}</td>
            </tr>)}
          </tbody></table>
        </div>
        <div className="ot-pagination"><span>{loading ? 'Chargement…' : `${total ? offset + 1 : 0}–${Math.min(offset + items.length, total)} sur ${total} OT`}</span><div><button type="button" className="ot-icon-button" aria-label="Page précédente" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ChevronLeft size={18} /></button><span>Page {Math.floor(offset / PAGE_SIZE) + 1} / {Math.max(1, Math.ceil(total / PAGE_SIZE))}</span><button type="button" className="ot-icon-button" aria-label="Page suivante" disabled={loading || offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}><ChevronRight size={18} /></button></div></div>
      </section>
      {selectedId && <aside className="ot-panel" ref={panelRef} tabIndex={-1} aria-labelledby="ot-panel-title">
        <div className="ot-panel-heading"><div><span className="ot-eyebrow">{record?.reference || 'ORDRE DE TRAVAIL'}</span><h2 id="ot-panel-title">Détail de l’OT</h2></div><button type="button" className="ot-icon-button" aria-label="Fermer le détail" disabled={saving} onClick={closePanel}><X size={20} /></button></div>
        <div className="ot-panel-body">
          {notice && <div className="ot-message ot-success" role="status"><Check size={16} />{notice}</div>}
          {detailLoading ? <div className="ot-empty"><Loader2 size={20} className="ot-spin" />Chargement de l’OT…</div> : detailError ? <div className="ot-message ot-error" role="alert">{detailError}<button type="button" onClick={reloadRecord}>Réessayer</button></div> : record && <div className="ot-details">
            <h3>{record.title}</h3><div className="ot-detail-badges"><span className={`ot-badge ot-status-${record.status}`}>{label(statuses, record.status)}</span><span className="ot-detail-priority">Priorité : {record.priority}</span></div>
            <dl><div><dt>Catégorie</dt><dd>{label(categories, record.category)}</dd></div><div><dt>Date de création</dt><dd>{formatDate(record.order_date)}</dd></div><div className="ot-detail-wide"><dt>Cible</dt><dd>{record.target_path?.length ? record.target_path.join(' › ') : 'Intervention générale'}</dd></div><div className="ot-detail-wide"><dt>Personnes affectées</dt><dd>{record.assignees?.length ? record.assignees.map((person) => <span className="ot-person-chip" key={person.id}>{person.display_name}{person.is_active === false ? ' · Inactif' : ''}</span>) : 'Non affecté'}</dd></div><div className="ot-detail-wide"><dt>Description</dt><dd className="ot-description">{record.description || 'Aucune description.'}</dd></div><div className="ot-detail-wide"><dt>Enregistré le</dt><dd>{formatTimestamp(record.created_at)}{record.created_by?.display_name ? ` par ${record.created_by.display_name}` : ''}</dd></div><div className="ot-detail-wide"><dt>Dernière modification</dt><dd>{formatTimestamp(record.updated_at)}</dd></div></dl>
            {canWrite && <div className="ot-form-actions"><button type="button" className="ot-button ot-button-primary" onClick={editOrder} disabled={!optionsReady}><Edit3 size={16} /> Modifier</button></div>}
            <WorkOrderParts key={record.id} order={record} />
          </div>}
          <button className="ot-panel-back" type="button" disabled={saving} onClick={closePanel}><ArrowLeft size={15} /> Retour à la liste</button>
        </div>
      </aside>}
    </div>
    {editorMode && canWrite && (
      <WorkOrderEditor
        editing={editorMode === 'edit'}
        record={editorMode === 'edit' ? record : null}
        draft={draft}
        setDraft={setDraft}
        options={options}
        optionsReady={optionsReady}
        saving={saving}
        conflict={conflict}
        error={formError}
        onSave={saveOrder}
        onClose={closeEditor}
        onReload={reloadRecord}
      />
    )}
  </div>;
}
