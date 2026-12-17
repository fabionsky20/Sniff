import { useEffect, useRef, useState } from 'react';
import { getUserSources } from '../api.js';
import {
  NO_FILTERS,
  RECENT_DAYS,
  getDate,
  getCategoryFilter,
  getDayFilter,
  getDayLabel,
  hasFilters,
  toggle,
} from '../filters.js';
import { CATEGORIES, capitalize, categoryColor, getSiteLabel } from '../format.js';
import { CloseIcon } from './icons.jsx';
import { Status } from './ui.jsx';

function Option({ selected, color, onClick, children }) {
  return (
    <button
      className={`chip ${color ? 'chip-category' : ''}`}
      style={color && { '--category': color }}
      aria-pressed={selected}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

// Tendina dei filtri sotto la barra in alto. Le scelte si applicano subito e sono temporanee:
// gli argomenti partono da `interests`, quelli scelti nelle impostazioni, che restano come sono.
// `interests` è null finché non sono caricati.
export function FilterPanel({ interests, filters, onChange, onClose }) {
  const dialogRef = useRef(null);
  const [sources, setSources] = useState(null); // null = in caricamento
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal();
  }, []);

  useEffect(() => {
    getUserSources()
      .then((list) =>
        setSources(list.sort((a, b) => getSiteLabel(a.url).localeCompare(getSiteLabel(b.url))))
      )
      .catch((err) => setError({ ok: false, text: `Testate non caricate: ${err.message}` }));
  }, []);

  const set = (change) => onChange({ ...filters, ...change });
  const setCategories = (list) => set({ categories: getCategoryFilter(list, interests) });
  const categories = filters.categories ?? interests;

  return (
    <dialog
      ref={dialogRef}
      className="filter-panel"
      aria-labelledby="filter-title"
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && dialogRef.current.close()}
    >
      <div className="filter-content">
        <div className="sheet-header">
          <h2 id="filter-title">Filtra la Home</h2>
          {hasFilters(filters) && (
            <button className="text-button" onClick={() => onChange(NO_FILTERS)}>
              Ripristina
            </button>
          )}
          <button className="icon-button" onClick={() => dialogRef.current.close()} aria-label="Chiudi">
            <CloseIcon />
          </button>
        </div>

        <div className="filter-heading">
          <h3 className="section-label">Argomento</h3>
          <button className="text-button" disabled={!interests} onClick={() => setCategories(CATEGORIES)}>
            Tutti
          </button>
          <button className="text-button" disabled={!interests} onClick={() => setCategories([])}>
            Nessuno
          </button>
        </div>
        <div className="chips">
          {categories && CATEGORIES.map((category) => (
            <Option
              key={category}
              selected={categories.includes(category)}
              color={categoryColor(category)}
              onClick={() => setCategories(toggle(categories, category))}
            >
              {capitalize(category)}
            </Option>
          ))}
        </div>

        <h3 className="section-label">Giorno</h3>
        <div className="chips">
          {RECENT_DAYS.map(({ daysAgo, label }) => {
            const selected = filters.day === daysAgo;
            return (
              <Option
                key={label}
                selected={selected}
                onClick={() => set({ day: selected ? null : daysAgo })}
              >
                {label}
              </Option>
            );
          })}
        </div>
        <label className="filter-date">
          <span>Un altro giorno</span>
          <input
            type="date"
            max={getDate(0)}
            value={getDate(filters.day) ?? ''}
            onChange={(e) => set({ day: e.target.value ? getDayFilter(e.target.value) : null })}
          />
        </label>

        <h3 className="section-label">Testata</h3>
        <Status status={error} />
        {!sources && !error && <p className="small">Carico le testate…</p>}
        {sources?.length === 0 && <p className="small">Non segui ancora nessun sito.</p>}
        <div className="chips">
          {sources?.map(({ id, url }) => (
            <Option
              key={id}
              selected={filters.sources.some((source) => source.id === id)}
              onClick={() =>
                set({ sources: toggle(filters.sources, { id, url }, (source) => source.id === id) })
              }
            >
              {getSiteLabel(url)}
            </Option>
          ))}
        </div>
      </div>
    </dialog>
  );
}

function getCategoriesLabel(categories) {
  if (!categories.length) return 'Nessun argomento';
  if (categories.length > 3) return `${categories.length} argomenti`;
  return categories.map(capitalize).join(', ');
}

// I filtri attivi, sotto la barra in alto: un tocco ne toglie uno.
export function ActiveFilters({ filters, onChange }) {
  if (!hasFilters(filters)) return null;
  const active = [
    ...(filters.keyword
      ? [{ key: 'keyword', label: `“${filters.keyword}”`, without: { ...filters, keyword: null } }]
      : []),
    ...(filters.day !== null
      ? [{ key: 'day', label: getDayLabel(filters.day), without: { ...filters, day: null } }]
      : []),
    ...(filters.categories
      ? [
          {
            key: 'categories',
            label: getCategoriesLabel(filters.categories),
            without: { ...filters, categories: null },
          },
        ]
      : []),
    ...filters.sources.map((source) => ({
      key: source.id,
      label: getSiteLabel(source.url),
      without: { ...filters, sources: filters.sources.filter(({ id }) => id !== source.id) },
    })),
  ];

  return (
    <ul className="active-filters" aria-label="Filtri attivi">
      {active.map(({ key, label, without }) => (
        <li key={key}>
          <button className="chip" onClick={() => onChange(without)} aria-label={`Togli il filtro ${label}`}>
            <span>{label}</span>
            <CloseIcon size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}
