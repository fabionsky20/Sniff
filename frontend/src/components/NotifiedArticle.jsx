import { useEffect, useState } from 'react';
import { getArticle } from '../api.js';
import ArticleList from './ArticleList.jsx';
import { CloseIcon } from './icons.jsx';
import { Status } from './ui.jsx';

// L'articolo della notifica toccata, in cima alla Home. Compare anche se i filtri, gli argomenti o
// i siti seguiti lo escluderebbero dall'elenco.
export default function NotifiedArticle({ articleId, onClose }) {
  const [article, setArticle] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getArticle(articleId)
      .then(setArticle)
      .catch((err) => setError({ ok: false, text: `Articolo non caricato: ${err.message}` }));
  }, [articleId]);

  return (
    <section className="notified" aria-labelledby="notified-title">
      <div className="notified-header">
        <h2 id="notified-title" className="section-label">
          Dalla notifica
        </h2>
        <button className="icon-button" onClick={onClose} aria-label="Chiudi">
          <CloseIcon size={20} />
        </button>
      </div>
      <Status status={error} />
      {article && <ArticleList articles={[article]} />}
    </section>
  );
}
