import { useEffect, useState } from 'react';
import { addSource, getSourceCatalog } from '../api.js';
import { categoryColor, getHostname } from '../format.js';
import { CheckIcon, ChevronIcon, PlusIcon } from './icons.jsx';
import { Status } from './ui.jsx';

// Raggruppa i siti per categoria, nell'ordine del catalogo.
function groupByCategory(sites) {
  const groups = new Map();
  for (const site of sites) {
    groups.set(site.category, [...(groups.get(site.category) ?? []), site]);
  }
  return [...groups.entries()];
}

export default function SuggestedSites({ followedUrls, onAdded }) {
  const [sites, setSites] = useState([]);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    getSourceCatalog()
      .then(setSites)
      .catch((err) => setLoadError({ ok: false, text: `Siti suggeriti non caricati: ${err.message}` }));
  }, []);

  return (
    <section>
      <h3 className="section-label">Siti suggeriti</h3>
      <Status status={loadError} />
      {groupByCategory(sites).map(([category, categorySites]) => (
        <details key={category} className="site-group" style={{ '--category': categoryColor(category) }}>
          <summary>
            <span className="site-group-name">{category}</span>
            <span className="small">{categorySites.length} siti</span>
            <ChevronIcon size={20} />
          </summary>
          <ul className="list">
            {categorySites.map((site) => (
              <SuggestedSite
                key={site.url}
                site={site}
                followed={followedUrls.has(site.url)}
                onAdded={onAdded}
              />
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}

function SuggestedSite({ site, followed, onAdded }) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  async function handleAdd() {
    setAdding(true);
    setError(null);
    try {
      await addSource(site.url);
      await onAdded();
    } catch (err) {
      setError({ ok: false, text: `Sito non aggiunto: ${err.message}` });
    } finally {
      setAdding(false);
    }
  }

  return (
    <li>
      <div className="list-row">
        <span className="list-text">
          <span className="list-title">{site.name}</span>
          <span className="list-preview">
            {getHostname(site.url).replace(/^www\./, '')}
            {site.language === 'en' && ', in inglese'}
          </span>
        </span>
        {followed ? (
          <span className="site-added" role="status">
            <CheckIcon size={18} /> Aggiunto
          </span>
        ) : (
          <button
            className="icon-button"
            onClick={handleAdd}
            disabled={adding}
            aria-label={`Aggiungi ${site.name}`}
          >
            <PlusIcon />
          </button>
        )}
      </div>
      <Status status={error} />
    </li>
  );
}
