import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { pagePath } from '../data/navigation';
import { apiError, apiFetch } from '../auth/api';
import './EquipmentTree.css';

const ROOT = '/api/equipment-structure';

function normalize(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr');
}

function matchingBranch(equipment, terms) {
  const equipmentText = normalize(`${equipment.code} ${equipment.name}`);
  if (terms.every(term => equipmentText.includes(term))) {
    return [{ equipment, matchesOnly: false }];
  }

  const byId = new Map(equipment.components.map(node => [node.id, node]));
  const visibleIds = new Set();
  for (const node of equipment.components) {
    const path = normalize([node.code, ...(node.path ?? [node.name])].join(' '));
    if (!terms.every(term => equipmentText.includes(term) || path.includes(term))) continue;

    let ancestor = node;
    while (ancestor && !visibleIds.has(ancestor.id)) {
      visibleIds.add(ancestor.id);
      ancestor = byId.get(ancestor.parent_id);
    }
  }

  if (!visibleIds.size) return [];
  return [{ equipment: { ...equipment, components: equipment.components.filter(node => visibleIds.has(node.id)) }, matchesOnly: true }];
}

function TreeNode({ node, childrenByParent, collapsed, onToggle, selectedId, onSelect }) {
  const children = childrenByParent.get(node.id) || [];
  const expanded = !onToggle || !collapsed.has(node.id);
  return (
    <li>
      <div className="equipment-tree__row">
        {children.length > 0 && onToggle ? (
          <button type="button" className="equipment-tree__toggle" aria-expanded={expanded}
            aria-label={`${expanded ? 'Replier' : 'Déplier'} ${node.name}`} onClick={() => onToggle(node.id)}>
            {expanded ? '▾' : '▸'}
          </button>
        ) : <span className="equipment-tree__spacer" />}
        <button type="button" className="equipment-tree__node" aria-pressed={selectedId === node.id}
          onClick={() => onSelect(node.id)}>{node.name}</button>
      </div>
      {expanded && children.length > 0 && (
        <ul>{children.map(child => <TreeNode key={child.id} node={child} childrenByParent={childrenByParent}
          collapsed={collapsed} onToggle={onToggle} selectedId={selectedId} onSelect={onSelect} />)}</ul>
      )}
    </li>
  );
}

function EquipmentBranch({ equipment, collapsed, onToggle, selectedId, onSelect, onSelectEquipment }) {
  const childrenByParent = useMemo(() => {
    const ids = new Set(equipment.components.map(component => component.id));
    const result = new Map();
    equipment.components.forEach(component => {
      const parent = ids.has(component.parent_id) ? component.parent_id : null;
      if (!result.has(parent)) result.set(parent, []);
      result.get(parent).push(component);
    });
    return result;
  }, [equipment]);
  return (
    <details className="equipment-tree__equipment" open>
      <summary>{equipment.code} — {equipment.name}</summary>
      <button type="button" className="equipment-tree__node" aria-pressed={selectedId === equipment.id}
        onClick={() => onSelectEquipment(equipment.id)}>Sélectionner l’équipement</button>
      {equipment.components.length === 0 && <p className="equipment-tree__status">Aucun composant.</p>}
      <ul>{(childrenByParent.get(null) || []).map(node => (
        <TreeNode key={node.id} node={node} childrenByParent={childrenByParent} collapsed={collapsed}
          onToggle={onToggle} selectedId={selectedId} onSelect={id => onSelect(equipment.id, id)} />
      ))}</ul>
    </details>
  );
}

export default function EquipmentTree({ canEdit = false, onOpenEquipment, search = '', treeEquipment, treeComponent, onLabelsChange }) {
  const navigate = useNavigate();
  const location = useLocation();
  const formId = useId();
  const detailPanel = useRef(null);
  const [equipments, setEquipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [collapsed, setCollapsed] = useState(new Set());
  const [editor, setMode] = useState(null);
  const mode = editor?.pathname === location.pathname ? editor.mode : null;
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    const response = await apiFetch(ROOT);
    if (!response.ok) throw new Error(await apiError(response, 'Impossible de charger l’arborescence.'));
    const data = await response.json();
    setEquipments(data);
    return data;
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await apiFetch(ROOT);
        if (!response.ok) throw new Error(await apiError(response, 'Impossible de charger l’arborescence.'));
        const data = await response.json();
        if (active) setEquipments(data);
      } catch (exception) {
        if (active) setError(exception.message || 'Impossible de charger l’arborescence.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const equipment = equipments.find(item => item.code === treeEquipment);
  const component = equipment?.components.find(item => item.id === treeComponent);
  const selection = equipment ? { equipmentId: equipment.id, componentId: component?.id } : null;
  const equipmentName = equipment?.name;
  const componentName = component?.name;
  useEffect(() => {
    onLabelsChange({ treeEquipment: equipmentName, treeComponent: componentName });
  }, [equipmentName, componentName, onLabelsChange]);

  function showSelection(code, id) {
    const segments = id ? [code, 'composants', id] : [code];
    navigate({ pathname: pagePath('equipment', 'arborescence', ...segments), search: location.search });
  }
  const invalidParents = useMemo(() => {
    const result = new Set();
    if (mode !== 'edit' || !component || !equipment) return result;
    result.add(component.id);
    let changed = true;
    while (changed) {
      changed = false;
      equipment.components.forEach(item => {
        if (result.has(item.parent_id) && !result.has(item.id)) {
          result.add(item.id);
          changed = true;
        }
      });
    }
    return result;
  }, [mode, component, equipment]);

  function select(equipmentId, componentId = null) {
    if (saving) return;
    detailPanel.current?.scrollTo(0, 0);
    const code = equipments.find(item => item.id === equipmentId)?.code;
    if (code) showSelection(code, componentId);
    setMode(null);
    setMessage('');
    setError('');
  }

  function startForm(nextMode) {
    if (!canEdit || saving) return;
    setMode({ mode: nextMode, pathname: location.pathname });
    setName(nextMode === 'edit' ? component.name : '');
    setParentId(nextMode === 'edit' ? component.parent_id || '' : component?.id || '');
    setError('');
    setMessage('');
  }

  async function submit(event) {
    event.preventDefault();
    if (!canEdit || !equipment || !name.trim() || saving) return;
    setSaving(true);
    setError('');
    try {
      const isEdit = mode === 'edit';
      const response = await apiFetch(`${ROOT}/${equipment.id}/components${isEdit ? `/${component.id}` : ''}`, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), parent_id: parentId || null }),
      });
      if (!response.ok) throw new Error(await apiError(response, 'Impossible d’enregistrer le composant.'));
      const saved = await response.json();
      await load();
      if (saved.id !== treeComponent) showSelection(equipment.code, saved.id);
      setCollapsed(previous => {
        const next = new Set(previous);
        equipment.components.forEach(item => next.delete(item.id));
        return next;
      });
      setMode(null);
      setMessage(isEdit ? 'Composant modifié.' : 'Composant ajouté.');
    } catch (exception) {
      setError(exception.message || 'Impossible d’enregistrer le composant.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p role="status">Chargement de l’arborescence…</p>;
  const terms = normalize(search).trim().split(/\s+/).filter(Boolean);
  const visible = equipments.flatMap(item => matchingBranch(item, terms));
  return (
    <div className="equipment-tree">
      <section className="equipment-tree__panel" aria-label="Arborescence des équipements" tabIndex={0}>
        <h2>Arborescence</h2>
        {equipments.length === 0 && <p className="equipment-tree__status">Aucun équipement enregistré.</p>}
        {equipments.length > 0 && !visible.length && <p className="equipment-tree__status">Aucun équipement ne correspond à votre recherche.</p>}
        {visible.map(({ equipment: item, matchesOnly }) => <EquipmentBranch key={matchesOnly ? `${item.id}:${terms.join(' ')}` : item.id} equipment={item} collapsed={collapsed}
          onToggle={matchesOnly ? undefined : id => setCollapsed(previous => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
          })} selectedId={selection?.componentId || selection?.equipmentId}
          onSelect={select} onSelectEquipment={id => select(id)} />)}
      </section>
      <section className="equipment-tree__panel" aria-label="Détail du composant" ref={detailPanel} tabIndex={0}>
        {error && <p role="alert" className="equipment-tree__error">{error}</p>}
        {message && <p role="status" className="equipment-tree__status">{message}</p>}
        {!equipment ? <p>Sélectionnez un équipement ou un composant pour consulter sa fiche et son emplacement.</p> : <>
          <h2>{component?.name || equipment.name}</h2>
          <p className="equipment-tree__path">{[equipment.code, ...(component?.path || [])].join(' › ')}</p>
          <div className="equipment-tree__actions">
            {onOpenEquipment && <button type="button" onClick={() => onOpenEquipment(equipment.code)}>Ouvrir la fiche équipement</button>}
            {canEdit && <button type="button" onClick={() => startForm('add')}>{component ? 'Ajouter un sous-composant' : 'Ajouter un composant'}</button>}
            {canEdit && component && <button type="button" onClick={() => startForm('edit')}>Renommer / déplacer</button>}
          </div>
          {canEdit && mode && <form className="equipment-tree__form" onSubmit={submit}>
            <h3>{mode === 'edit' ? 'Modifier le composant' : 'Nouveau composant'}</h3>
            <label htmlFor={`${formId}-name`}>Nom
              <input className="form-control" id={`${formId}-name`} value={name} onChange={event => setName(event.target.value)} maxLength={150} required autoFocus disabled={saving}/>
            </label>
            <label htmlFor={`${formId}-parent`}>Parent
              <select className="form-control" id={`${formId}-parent`} value={parentId} onChange={event => setParentId(event.target.value)} disabled={saving}>
                <option value="">{equipment.code} — racine de l’équipement</option>
                {equipment.components.filter(item => !invalidParents.has(item.id)).map(item => (
                  <option key={item.id} value={item.id}>{item.path.join(' › ')}</option>
                ))}
              </select>
            </label>
            <div className="equipment-tree__actions">
              <button type="submit" disabled={saving || !name.trim()}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
              <button type="button" disabled={saving} onClick={() => setMode(null)}>Annuler</button>
            </div>
          </form>}
        </>}
      </section>
    </div>
  );
}
