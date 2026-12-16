// Colori delle categorie: barra a sinistra di ogni articolo e blocco in evidenza.
const CATEGORY_COLORS = {
  politica: '#6B4F8A',
  economia: '#8A6B3F',
  ambiente: '#5B8A4F',
  aviazione: '#3F7D7D',
  scienza: '#3F6B8A',
  tecnologia: '#4A5568',
  intrattenimento: '#8A5B4F',
  gossip: '#B1587A',
  cronaca: '#8A3F3F',
  sport: '#4F8A5B',
};
const DEFAULT_COLOR = '#6B6F6A';

export const CATEGORIES = Object.keys(CATEGORY_COLORS).sort();

export function categoryColor(category) {
  return CATEGORY_COLORS[category] ?? DEFAULT_COLOR;
}

export function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// Es. "https://www.bbc.com/news" diventa "bbc.com/news".
export function getSiteLabel(url) {
  return url.replace(/^https?:\/\/(www\.)?/, '');
}

export function getHostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

// Ora di un messaggio: "22:41" se è di oggi, altrimenti "15 dic, 22:41".
export function formatMoment(value) {
  const date = new Date(value);
  const time = date.toLocaleTimeString('it', { hour: '2-digit', minute: '2-digit' });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString('it', { day: 'numeric', month: 'short' })}, ${time}`;
}

const relativeFormat = new Intl.RelativeTimeFormat('it', { numeric: 'auto' });
const UNITS = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

// Es. "3 ore fa", "ieri". Ritorna '' se la data manca o non è valida.
export function timeAgo(date) {
  const seconds = (Date.now() - new Date(date).getTime()) / 1000;
  if (!date || Number.isNaN(seconds)) return '';
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return relativeFormat.format(-Math.floor(seconds / size), unit);
  }
  return 'adesso';
}
