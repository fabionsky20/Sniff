import { useState } from 'react';
import { categoryColor, getHostname, timeAgo } from '../format.js';
import { useTaps } from '../useTaps.js';
import { BookmarkIcon, ReplyIcon, ShareIcon, TrashIcon } from './icons.jsx';

// Fonte, tempo e categorie, più l'eventuale stima del taglio politico.
function ArticleMeta({ article }) {
  const hostname = getHostname(article.url);
  return (
    <div className="meta">
      <p className="meta-line">
        {hostname && (
          <span className="meta-source">
            <img
              src={`https://www.google.com/s2/favicons?domain=${hostname}&sz=32`}
              alt=""
              width="14"
              height="14"
            />
            {hostname.replace(/^www\./, '')}
          </span>
        )}
        <time dateTime={article.published_at ?? undefined}>{timeAgo(article.published_at)}</time>
        {article.tags?.length > 0 && <span className="meta-category">{article.tags.join(', ')}</span>}
      </p>
      {article.political_lean && <p>taglio: {article.political_lean} (stima)</p>}
    </div>
  );
}

function ArticleActions({ saved, onToggleSave, onShare, onAskRemove, onReply }) {
  return (
    <div className="actions">
      {onReply && (
        <button
          className="action hover-action"
          onClick={onReply}
          aria-label="Rispondi all'articolo"
          title="Rispondi"
        >
          <ReplyIcon size={20} />
        </button>
      )}
      {onAskRemove && (
        <button className="action" onClick={onAskRemove} aria-label="Togli da qui" title="Togli da qui">
          <TrashIcon size={20} />
        </button>
      )}
      <button
        className="action"
        onClick={onToggleSave}
        aria-pressed={saved}
        aria-label="Salva"
        title={saved ? 'Togli dai salvati' : 'Salva'}
      >
        <BookmarkIcon size={20} filled={saved} />
      </button>
      <button className="action" onClick={onShare} aria-label="Condividi" title="Condividi">
        <ShareIcon size={20} />
      </button>
    </div>
  );
}

// Sostituisce la riga in fondo all'articolo mentre si chiede conferma.
function RemoveConfirm({ onConfirm, onCancel }) {
  return (
    <div className="remove-confirm">
      <span>Togliere l'articolo?</span>
      <span className="button-row">
        <button className="button button-secondary" onClick={onCancel} autoFocus>
          Annulla
        </button>
        <button className="button button-danger" onClick={onConfirm}>
          Togli
        </button>
      </span>
    </div>
  );
}

function ArticleTitle({ article }) {
  return (
    <h3>
      <a href={article.url} target="_blank" rel="noreferrer">
        {article.title}
      </a>
    </h3>
  );
}

const EXCERPT_LENGTH = 320;

// Accorcia il testo all'ultima parola intera.
function getExcerpt(summary) {
  const text = (summary ?? '').trim();
  if (text.length <= EXCERPT_LENGTH) return text;
  return `${text.slice(0, EXCERPT_LENGTH).replace(/\s+\S*$/, '')}…`;
}

// L'incipit dell'articolo, che compare con un tocco.
function Excerpt({ article }) {
  return (
    <div className="excerpt">
      <div>
        <p>{getExcerpt(article.summary) || 'Questa testata non fornisce un estratto.'}</p>
        <a className="excerpt-link" href={article.url} target="_blank" rel="noreferrer">
          Leggi l'articolo
        </a>
      </div>
    </div>
  );
}

function ArticleImage({ article, onError }) {
  return (
    <img
      src={article.image_url}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={onError}
    />
  );
}

// Un articolo, in uno di tre formati:
// - 'lead': apre il feed a tutta larghezza, con la foto o un blocco nel colore della categoria;
// - 'spotlight': come 'lead' ma più basso; senza foto diventa una riga;
// - 'row': riga compatta.
// Un tocco apre l'estratto (`expanded`), due aprono la pagina originale.
// `note` è una riga facoltativa sopra il titolo, es. chi ha condiviso l'articolo.
// Con `onRemove` la riga ha anche un cestino, per toglierla da una bacheca o da una chat;
// con `onReply` l'icona per rispondere, visibile al passaggio del mouse.
export default function Article({
  article,
  variant = 'row',
  note,
  expanded,
  onExpand,
  onCollapse,
  onRemove,
  ...actions
}) {
  const taps = useTaps({ expanded, onExpand, onCollapse });
  const [imageFailed, setImageFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const hasImage = article.image_url && !imageFailed;
  const image = hasImage && <ArticleImage article={article} onError={() => setImageFailed(true)} />;
  const style = { '--category': categoryColor(article.tags?.[0]) };

  if (variant === 'lead' || (variant === 'spotlight' && hasImage)) {
    const classes = ['lead', hasImage && 'lead-with-image', variant === 'spotlight' && 'spotlight'];
    return (
      <article className={classes.filter(Boolean).join(' ')} style={style} {...taps}>
        {image}
        <div className="lead-content">
          <ArticleTitle article={article} />
          {expanded && <Excerpt article={article} />}
          <div className="article-foot">
            <ArticleMeta article={article} />
            <ArticleActions {...actions} />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="row" style={style} {...taps}>
      {hasImage && <div className="row-thumb">{image}</div>}
      <div className="row-content">
        {note && <p className="row-note">{note}</p>}
        <ArticleTitle article={article} />
        {expanded && <Excerpt article={article} />}
        {confirming ? (
          <RemoveConfirm
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false);
              onRemove();
            }}
          />
        ) : (
          <div className="article-foot">
            <ArticleMeta article={article} />
            <ArticleActions {...actions} onAskRemove={onRemove && (() => setConfirming(true))} />
          </div>
        )}
      </div>
    </article>
  );
}
