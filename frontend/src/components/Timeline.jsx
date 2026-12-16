import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getTimeline, removeArticleFromBoard, sendMessage } from '../api.js';
import { formatMoment } from '../format.js';
import { useArticleActions } from '../useArticleActions.jsx';
import { useSwipeRight } from '../useSwipeRight.js';
import Article from './Article.jsx';
import { CloseIcon, ReplyIcon, ShareIcon } from './icons.jsx';
import { EmptyState, Status } from './ui.jsx';

// Ogni quanto controllare se ci sono novità, mentre la chat è sullo schermo.
const REFRESH_MS = 8000;
const MAX_MESSAGE_LENGTH = 2000;

const getKey = ({ type, id }) => `${type}-${id}`;

function isNearBottom() {
  return window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 150;
}

function scrollToBottom() {
  window.scrollTo(0, document.documentElement.scrollHeight);
}

// Unisce gli ultimi elementi appena letti a quelli più vecchi già caricati.
function mergeLatest(current, page) {
  if (!current || !page.before) return page;
  const firstAt = new Date(page.items[0].at);
  const keys = new Set(page.items.map(getKey));
  const older = current.items.filter(
    (item) => new Date(item.at) < firstAt && !keys.has(getKey(item))
  );
  return {
    items: [...older, ...page.items],
    before: older.length ? current.before : page.before,
  };
}

// A cosa risponde un messaggio. Toccandolo si torna all'originale, se è tra quelli caricati.
function Quote({ replyTo, userId }) {
  function handleClick() {
    const target = document.getElementById(getKey(replyTo));
    if (!target) return;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target.classList.add('highlighted');
    setTimeout(() => target.classList.remove('highlighted'), 1500);
  }
  return (
    <button className="quote" onClick={handleClick}>
      <span className="quote-label">{getReplyLabel(replyTo, userId)}</span>
      <span className="quote-text">{replyTo.text}</span>
    </button>
  );
}

function getReplyLabel({ type, user_id: authorId, user_name: authorName }, userId) {
  if (type === 'article') return 'Articolo';
  return String(authorId) === String(userId) ? 'Tu' : authorName;
}

function TimelineItem({ item, userId, articleProps, onReply }) {
  const swipe = useSwipeRight(onReply ?? (() => {}));
  const isMine = String(item.user_id) === String(userId);
  const author = isMine ? 'Tu' : item.user_name;
  const time = formatMoment(item.at);
  const classes = [
    'timeline-item',
    item.type === 'article' ? 'timeline-article' : 'timeline-message',
    isMine && 'mine',
  ];

  return (
    <li
      id={getKey(item)}
      className={classes.filter(Boolean).join(' ')}
      {...(onReply && swipe)}
    >
      {onReply && (
        <span className="swipe-hint">
          <ReplyIcon size={22} />
        </span>
      )}
      {item.type === 'article' ? (
        <Article
          {...articleProps}
          note={`Condiviso da ${isMine ? 'te' : item.user_name}, ${time}`}
          onReply={onReply}
        />
      ) : (
        <>
          <div className="bubble">
            <p className="bubble-meta">
              <strong>{author}</strong>, <time dateTime={item.at}>{time}</time>
            </p>
            {item.reply_to && <Quote replyTo={item.reply_to} userId={userId} />}
            <p className="bubble-text">{item.text}</p>
          </div>
          {onReply && (
            <button
              className="action hover-action"
              onClick={onReply}
              aria-label={`Rispondi a ${author}`}
              title="Rispondi"
            >
              <ReplyIcon size={20} />
            </button>
          )}
        </>
      )}
    </li>
  );
}

function Composer({ replyTo, userId, inputRef, onCancelReply, onSend }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    setError(null);
    try {
      await onSend(text);
      setText('');
    } catch (err) {
      setError({ ok: false, text: `Messaggio non inviato: ${err.message}` });
    } finally {
      setSending(false);
    }
  }

  // Con la tastiera del computer Invio spedisce e Maiusc+Invio va a capo; sul telefono va a capo.
  function handleKeyDown(e) {
    if (e.key === 'Escape') onCancelReply();
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || isTouch) return;
    handleSubmit(e);
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <Status status={error} />
      {replyTo && (
        <div className="reply-preview">
          <div className="quote">
            <span className="quote-label">Rispondi a: {getReplyLabel(replyTo, userId)}</span>
            <span className="quote-text">{replyTo.text}</span>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onCancelReply}
            aria-label="Annulla la risposta"
          >
            <CloseIcon size={20} />
          </button>
        </div>
      )}
      <div className="composer-row">
        <textarea
          ref={inputRef}
          rows={1}
          maxLength={MAX_MESSAGE_LENGTH}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Scrivi un messaggio"
          aria-label="Messaggio"
        />
        <button className="button send-button" disabled={!text.trim() || sending} aria-label="Invia">
          <ShareIcon size={20} />
        </button>
      </div>
    </form>
  );
}

// Cronologia di una bacheca o di una chat: articoli condivisi e messaggi, con il campo per
// scrivere. `boardId` è null per una chat non ancora iniziata: la crea `createBoard` al primo
// messaggio. Senza `canWrite` si può solo leggere. `children` è il suggerimento mostrato quando
// non c'è ancora nulla.
export default function Timeline({ boardId, createBoard, userId, canWrite = true, children }) {
  const [currentId, setCurrentId] = useState(boardId);
  const [timeline, setTimeline] = useState(boardId ? null : { items: [], before: null });
  const [replyTo, setReplyTo] = useState(null);
  const [error, setError] = useState(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const inputRef = useRef(null);
  // Cosa fare della posizione della pagina quando cambiano gli elementi.
  const keepAtBottom = useRef(true);
  const heightBeforeOlder = useRef(null);

  const loadLatest = useCallback(async (id) => {
    const page = await getTimeline(id);
    keepAtBottom.current ||= isNearBottom();
    setTimeline((current) => mergeLatest(current, page));
    setError(null);
  }, [userId]);

  useEffect(() => {
    if (!currentId) return;
    loadLatest(currentId).catch((err) =>
      setError({ ok: false, text: `Chat non caricata: ${err.message}` })
    );
    const timer = setInterval(() => {
      // Se un controllo non riesce si riprova al prossimo.
      if (!document.hidden) loadLatest(currentId).catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [currentId, loadLatest]);

  const items = timeline?.items;
  useLayoutEffect(() => {
    if (!items) return;
    if (heightBeforeOlder.current !== null) {
      window.scrollBy(0, document.documentElement.scrollHeight - heightBeforeOlder.current);
      heightBeforeOlder.current = null;
    } else if (keepAtBottom.current) {
      scrollToBottom();
    }
    keepAtBottom.current = false;
  }, [items]);

  async function loadOlder() {
    setLoadingOlder(true);
    try {
      const page = await getTimeline(currentId, timeline.before);
      heightBeforeOlder.current = document.documentElement.scrollHeight;
      setTimeline((current) => ({ items: [...page.items, ...current.items], before: page.before }));
    } catch (err) {
      setError({ ok: false, text: `Messaggi precedenti non caricati: ${err.message}` });
    } finally {
      setLoadingOlder(false);
    }
  }

  async function handleSend(text) {
    const id = currentId ?? (await createBoard());
    await sendMessage(id, text, replyTo && { type: replyTo.type, id: replyTo.id });
    setCurrentId(id);
    setReplyTo(null);
    keepAtBottom.current = true;
    await loadLatest(id).catch(() => {}); // inviato: comparirà al prossimo controllo
  }

  async function handleRemove(articleId) {
    await removeArticleFromBoard(currentId, articleId);
    setTimeline((current) => ({
      ...current,
      items: current.items.filter(({ type, id }) => type !== 'article' || id !== articleId),
    }));
    setReplyTo((target) => (target?.type === 'article' && target.id === articleId ? null : target));
  }

  function startReply(item) {
    setReplyTo({ ...item, text: item.type === 'article' ? item.article.title : item.text });
    inputRef.current?.focus();
  }

  const { getProps, overlays } = useArticleActions({
    onRemove: handleRemove,
    onShared: () => currentId && loadLatest(currentId).catch(() => {}),
  });

  return (
    <div className="chat">
      <Status status={error} />
      {!items && !error && <p className="small">Carico la chat…</p>}
      {items?.length === 0 && <EmptyState title="Ancora niente qui">{children}</EmptyState>}
      {timeline?.before && (
        <button className="button button-secondary" onClick={loadOlder} disabled={loadingOlder}>
          {loadingOlder ? 'Carico…' : 'Mostra i precedenti'}
        </button>
      )}
      <ul className="timeline articles">
        {items?.map((item) => (
          <TimelineItem
            key={getKey(item)}
            item={item}
            userId={userId}
            articleProps={item.type === 'article' ? getProps(item.article) : undefined}
            onReply={canWrite ? () => startReply(item) : undefined}
          />
        ))}
      </ul>
      {overlays}
      {canWrite && (
        <Composer
          replyTo={replyTo}
          userId={userId}
          inputRef={inputRef}
          onCancelReply={() => setReplyTo(null)}
          onSend={handleSend}
        />
      )}
    </div>
  );
}
