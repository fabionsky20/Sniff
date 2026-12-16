import { useEffect, useState } from 'react';
import { getSavedArticles } from '../api.js';
import ArticleList from './ArticleList.jsx';
import { EmptyState, Status } from './ui.jsx';

export default function SavedArticles() {
  const [articles, setArticles] = useState(null); // null = in caricamento
  const [error, setError] = useState(null);

  useEffect(() => {
    getSavedArticles()
      .then(setArticles)
      .catch((err) => setError({ ok: false, text: `Articoli non caricati: ${err.message}` }));
  }, []);

  return (
    <>
      <Status status={error} />
      {articles?.length === 0 && (
        <EmptyState title="Nessun articolo salvato">
          Tocca il segnalibro su un articolo per ritrovarlo qui.
        </EmptyState>
      )}
      {/* L'elenco resta montato anche da vuoto, per mostrare la conferma dell'ultima rimozione. */}
      {articles && (
        <ArticleList
          articles={articles}
          onUnsaved={(id) => setArticles((list) => list.filter((article) => article.id !== id))}
        />
      )}
    </>
  );
}
