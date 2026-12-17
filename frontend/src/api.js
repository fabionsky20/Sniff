import { toFeedParams } from './filters.js';
import { endSession, loadSession, saveSession } from './session.js';

const BASE = '/api';

// Chiama l'API a nome dell'utente collegato e ritorna il JSON della risposta (null se vuota).
// Se il server risponde con un errore, lancia un'eccezione con il suo messaggio.
async function request(path, body = null, method = body ? 'POST' : 'GET') {
  const token = loadSession()?.token;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    ...(body && { body: JSON.stringify(body) }),
  }).catch(() => {
    throw new Error('controlla la connessione e riprova');
  });
  // Token scaduto o non più valido: si torna all'accesso, a meno che nel frattempo sia già cambiato.
  if (res.status === 401 && token && token === loadSession()?.token) endSession();
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || `Errore del server (${res.status})`);
  return data;
}

// Avvia la sessione e ritorna { user, isNew }.
export async function loginWithGoogle(idToken) {
  const { token, user, isNew } = await request('/auth/google', { idToken });
  saveSession(token, user.id);
  return { user, isNew };
}

// Una pagina del feed: { articles, next }. `next` va ripassato per avere la pagina successiva
// ed è null quando gli articoli sono finiti. Per i filtri vedi filters.js.
export async function getFeed(filters, next = null) {
  const params = new URLSearchParams({ ...toFeedParams(filters), ...next });
  return request(`/articles/feed?${params}`);
}

export async function getTopics() {
  return request('/articles/topics');
}

export async function getSuggested() {
  return request('/articles/suggested');
}

// Toglie spazi e "/" finali, così lo stesso sito non viene salvato due volte.
function normalizeSiteUrl(url) {
  return url.trim().replace(/\/+$/, ''); // il server aggiunge "https://" se manca
}

export async function getSourceCatalog() {
  return request('/sources/catalog');
}

export async function getUserSources() {
  return request('/sources');
}

export async function addSource(url, notifySocial = false) {
  return request('/sources', { url: normalizeSiteUrl(url), notifySocial });
}

export async function removeSource(sourceId) {
  return request(`/sources/${sourceId}`, null, 'DELETE');
}

export async function getArticle(articleId) {
  return request(`/articles/${articleId}`);
}

export async function getSavedArticles() {
  return request('/articles/saved');
}

export async function saveArticle(articleId) {
  return request(`/articles/${articleId}/save`, null, 'POST');
}

export async function unsaveArticle(articleId) {
  return request(`/articles/${articleId}/save`, null, 'DELETE');
}

// L'utente collegato. La risposta porta un token nuovo: chi usa l'app non deve riaccedere.
export async function getUser() {
  const { token, user } = await request('/auth/me');
  if (loadSession()) saveSession(token, user.id); // se intanto è uscito, resta fuori
  return user;
}

export async function setUsername(username) {
  return request(`/auth/me/username`, { username }, 'PUT');
}

// `interests` è l'elenco degli argomenti scelti. La risposta li riporta come salvati: null = tutti.
export async function setInterests(interests) {
  return request('/auth/me/interests', { interests }, 'PUT');
}

// Parole chiave preferite: { id, keyword }.
export async function getKeywords() {
  return request('/keywords');
}

export async function addKeyword(keyword) {
  return request('/keywords', { keyword });
}

export async function removeKeyword(keywordId) {
  return request(`/keywords/${keywordId}`, null, 'DELETE');
}

// Notifiche push, vedi push.js.
export async function getPushKey() {
  return request('/push/key');
}

export async function addPushSubscription(subscription) {
  return request('/push', { subscription });
}

export async function removePushSubscription(endpoint) {
  return request('/push', { endpoint }, 'DELETE');
}

// Cerca per inizio del nome utente o per email completa.
export async function searchUsers(text) {
  return request(`/friends/search?${new URLSearchParams({ q: text })}`);
}

export async function sendFriendRequest(friendId) {
  return request('/friends/request', { friendId });
}

// Rifiuta una richiesta in arrivo oppure rimuove un amico.
export async function removeFriendship(friendId) {
  return request(`/friends/${friendId}`, null, 'DELETE');
}

export async function acceptFriendRequest(friendId) {
  return request('/friends/accept', { friendId });
}

export async function getPendingFriends() {
  return request('/friends/pending');
}

export async function getFriends() {
  return request('/friends');
}

export async function createBoard(name, memberIds = []) {
  return request('/boards', { name, memberIds });
}

export async function getUserBoards() {
  return request('/boards');
}

// Una pagina della cronologia: { items, before }. `before` va ripassato per avere quella
// precedente ed è null quando non c'è altro.
export async function getTimeline(boardId, before = null) {
  const params = before ? `?${new URLSearchParams({ before })}` : '';
  return request(`/boards/${boardId}/timeline${params}`);
}

// `replyTo` è { type: 'article' | 'message', id } oppure null.
export async function sendMessage(boardId, text, replyTo = null) {
  return request(`/boards/${boardId}/messages`, { text, replyTo });
}

export async function removeArticleFromBoard(boardId, articleId) {
  return request(`/boards/${boardId}/articles/${articleId}`, null, 'DELETE');
}

export async function getBoardMembers(boardId) {
  return request(`/boards/${boardId}/members`);
}

export async function inviteToBoard(boardId, friendId) {
  return request(`/boards/${boardId}/members`, { friendId });
}

export async function shareArticleToBoard(boardId, articleId) {
  return request(`/boards/${boardId}/share`, { articleId });
}

// Le chat sono bacheche a due: openChat ritorna quella con un amico, creandola se non c'è.
export async function getChats() {
  return request('/boards/chats');
}

export async function openChat(friendId) {
  const { boardId } = await request('/boards/direct', { friendId });
  return boardId;
}

export async function shareArticleWithFriend(friendId, articleId) {
  return shareArticleToBoard(await openChat(friendId), articleId);
}
