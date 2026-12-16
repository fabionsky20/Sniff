import { useCallback, useEffect, useState } from 'react';
import { getSavedArticles, saveArticle, unsaveArticle } from './api.js';
import ShareSheet from './components/ShareSheet.jsx';

// Quello che serve a ogni elenco di articoli: salvataggio, condivisione, estratto aperto e
// messaggi di conferma. `onUnsaved` avvisa quando un articolo viene tolto dai salvati;
// `onRemove(id)`, se c'è, toglie un articolo dall'elenco (bacheche e chat).
// Ritorna getProps(article), da passare ad <Article>, e `overlays`, da mettere dopo l'elenco.
export function useArticleActions({ onUnsaved, onRemove, onShared }) {
  const [savedIds, setSavedIds] = useState(() => new Set());
  const [sharing, setSharing] = useState(null); // articolo da condividere
  const [toast, setToast] = useState(null);
  const [expandedId, setExpandedId] = useState(null); // articolo con l'estratto aperto
  const collapse = useCallback(() => setExpandedId(null), []);

  useEffect(() => {
    getSavedArticles()
      .then((saved) => setSavedIds(new Set(saved.map(({ id }) => id))))
      .catch(() => {}); // senza questo elenco i segnalibri appaiono solo non attivi
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  function markSaved(id, saved) {
    setSavedIds((ids) => {
      const next = new Set(ids);
      if (saved) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function toggleSave(id) {
    const wasSaved = savedIds.has(id);
    markSaved(id, !wasSaved);
    try {
      await (wasSaved ? unsaveArticle(id) : saveArticle(id));
      setToast({ text: wasSaved ? 'Tolto dai salvati' : 'Salvato: lo trovi nel Profilo' });
      if (wasSaved) onUnsaved?.(id);
    } catch (err) {
      markSaved(id, wasSaved);
      setToast({ text: `Modifica non riuscita: ${err.message}` });
    }
  }

  async function remove(id) {
    try {
      await onRemove(id);
      setToast({ text: 'Articolo tolto' });
    } catch (err) {
      setToast({ text: `Articolo non tolto: ${err.message}` });
    }
  }

  function getProps(article) {
    return {
      article,
      saved: savedIds.has(article.id),
      onToggleSave: () => toggleSave(article.id),
      onShare: () => setSharing(article),
      onRemove: onRemove && (() => remove(article.id)),
      expanded: expandedId === article.id,
      onExpand: () => setExpandedId(article.id),
      onCollapse: collapse,
    };
  }

  const overlays = (
    <>
      {sharing && (
        <ShareSheet
          article={sharing}
          onClose={() => setSharing(null)}
          onShared={(text) => {
            setSharing(null);
            setToast({ text });
            onShared?.();
          }}
        />
      )}
      <div className="toast-area" role="status">
        {toast && <p className="toast">{toast.text}</p>}
      </div>
    </>
  );

  return { getProps, overlays };
}
