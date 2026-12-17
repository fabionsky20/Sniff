import { useEffect, useRef, useState } from 'react';
import { getFeed, getSuggested } from '../api.js';
import { NO_FILTERS, hasFilters } from '../filters.js';
import ArticleList from './ArticleList.jsx';
import PullToRefresh from './PullToRefresh.jsx';
import { EmptyState, Status } from './ui.jsx';

// Quanto prima del fondo della pagina si comincia a caricare la successiva.
const PRELOAD_MARGIN = '800px';

// Carica la pagina successiva quando si avvicina allo schermo.
function NextPage({ load }) {
  const ref = useRef(null);
  const [error, setError] = useState(null);

  async function run() {
    setError(null);
    try {
      await load();
    } catch (err) {
      setError({ ok: false, text: `Altri articoli non caricati: ${err.message}` });
    }
  }

  // Parte una volta sola: a ogni pagina caricata il componente viene ricreato (vedi key).
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        run();
      },
      { rootMargin: PRELOAD_MARGIN }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="feed-end">
      {error ? (
        <>
          <Status status={error} />
          <button className="button" onClick={run}>
            Riprova
          </button>
        </>
      ) : (
        <p className="small">Carico altri articoli…</p>
      )}
    </div>
  );
}

// kind: 'preferiti' (siti seguiti) oppure 'consigliati' (tutti gli altri).
// `hasInterests` dice se l'utente ha scelto gli argomenti della Home. Filtri e argomenti valgono
// solo per i preferiti. Se cambiano, chi usa Feed deve ricrearlo con una key.
export default function Feed({ kind, filters = NO_FILTERS, hasInterests, onOpenSettings, onClearFilters }) {
  const [articles, setArticles] = useState(null); // null = in caricamento
  const [next, setNext] = useState(null); // null = non ci sono altre pagine
  const [error, setError] = useState(null);
  const refreshCount = useRef(0);
  const isHome = kind === 'preferiti';

  async function loadFirstPage() {
    if (filters.categories?.length === 0) return { articles: [], next: null };
    return isHome
      ? getFeed(filters)
      : getSuggested().then((result) => ({ articles: result, next: null }));
  }

  useEffect(() => {
    let current = true;
    loadFirstPage()
      .then((page) => {
        if (!current) return;
        setArticles(page.articles);
        setNext(page.next);
      })
      .catch(
        (err) => current && setError({ ok: false, text: `Articoli non caricati: ${err.message}` })
      );
    return () => {
      current = false;
    };
  }, [isHome, filters]);

  async function refresh() {
    const page = await loadFirstPage();
    refreshCount.current++;
    setArticles(page.articles);
    setNext(page.next);
    setError(null);
  }

  async function loadNext() {
    const startedAt = refreshCount.current;
    const page = await getFeed(filters, next);
    if (startedAt !== refreshCount.current) return; // intanto il feed è stato aggiornato
    setArticles((shown) => {
      const shownIds = new Set(shown.map(({ id }) => id));
      return [...shown, ...page.articles.filter(({ id }) => !shownIds.has(id))];
    });
    setNext(page.next);
  }

  if (articles?.length > 0) {
    return (
      <>
        <h2 className="visually-hidden">{isHome ? 'Le tue notizie' : 'Consigliati'}</h2>
        <PullToRefresh onRefresh={refresh} />
        <ArticleList articles={articles} featured />
        {next && <NextPage key={`${next.asOf}-${next.offset}`} load={loadNext} />}
        {isHome && !next && <p className="feed-end small">Non ci sono altri articoli.</p>}
      </>
    );
  }

  return (
    <div className="padded">
      <PullToRefresh onRefresh={refresh} />
      <Status status={error} />
      {!articles && !error && <p className="small">Carico gli articoli…</p>}
      {articles && isHome && hasFilters(filters) && (
        <EmptyState
          title={
            filters.keyword
              ? `Nessun articolo su “${filters.keyword}”`
              : 'Nessun articolo con questi filtri'
          }
        >
          {filters.keyword
            ? 'Cerco solo tra i tuoi argomenti e i siti che segui. Gli articoli raccolti prima del 17 dicembre 2026 non hanno parole chiave.'
            : 'Prova con un altro giorno o togli qualche filtro.'}
          <button className="button" onClick={onClearFilters}>
            Togli tutti i filtri
          </button>
        </EmptyState>
      )}
      {articles && isHome && !hasFilters(filters) && (
        <EmptyState title={hasInterests ? 'Nessun articolo sui tuoi argomenti' : 'Ancora nessun articolo'}>
          {hasInterests
            ? 'Aggiungi un sito o altri argomenti dalle impostazioni.'
            : 'Aggiungi un sito dalle impostazioni: gli articoli compariranno qui.'}
          <button className="button" onClick={onOpenSettings}>
            {hasInterests ? 'Vai alle impostazioni' : 'Aggiungi un sito'}
          </button>
        </EmptyState>
      )}
      {articles && !isHome && (
        <EmptyState title="Nessun consiglio per ora">
          Qui trovi gli articoli dei siti che non segui. Se li segui già tutti, li leggi nella Home.
        </EmptyState>
      )}
    </div>
  );
}
