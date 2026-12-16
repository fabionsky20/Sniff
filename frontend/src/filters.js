import { CATEGORIES } from './format.js';

// Filtri della Home. `day` è il numero di giorni fa per quelli recenti (0 = oggi), una data locale
// "AAAA-MM-GG" per gli altri, oppure null. Il numero serve perché "Oggi", ritrovato il giorno
// dopo, deve indicare il nuovo oggi. `sources` contiene { id, url }, per mostrarne il nome.
export const NO_FILTERS = { categories: [], sources: [], day: null };

export function hasFilters({ categories, sources, day }) {
  return categories.length > 0 || sources.length > 0 || day !== null;
}

export function toggle(list, item, isSame = (other) => other === item) {
  return list.some(isSame) ? list.filter((other) => !isSame(other)) : [...list, item];
}

const RECENT_LABELS = ['Oggi', 'Ieri', "L'altro ieri"];
export const RECENT_DAYS = RECENT_LABELS.map((label, daysAgo) => ({ daysAgo, label }));

function pad(number) {
  return String(number).padStart(2, '0');
}

// La data "AAAA-MM-GG" di un filtro `day`.
export function getDate(day) {
  if (typeof day !== 'number') return day;
  const date = new Date();
  date.setDate(date.getDate() - day);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Il filtro `day` per una data scelta nel calendario: oggi, ieri e l'altro ieri restano tali.
export function getDayFilter(date) {
  const recent = RECENT_DAYS.find(({ daysAgo }) => getDate(daysAgo) === date);
  return recent ? recent.daysAgo : date;
}

function startOfDay(day, offset = 0) {
  const [year, month, date] = getDate(day).split('-').map(Number);
  return new Date(year, month - 1, date + offset);
}

export function getDayLabel(day) {
  if (typeof day === 'number') return RECENT_LABELS[day];
  return startOfDay(day).toLocaleDateString('it', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Parametri per l'API. Inizio e fine del giorno sono calcolati nel fuso orario dell'utente.
export function toFeedParams({ categories, sources, day }) {
  return {
    ...(categories.length && { categories: categories.join(',') }),
    ...(sources.length && { sources: sources.map(({ id }) => id).join(',') }),
    ...(day !== null && {
      from: startOfDay(day).toISOString(),
      to: startOfDay(day, 1).toISOString(),
    }),
  };
}

// I filtri restano salvati nel browser, separati per utente.
const getStorageKey = (userId) => `sniff_filters_${userId}`;

export function saveFilters(userId, filters) {
  localStorage.setItem(getStorageKey(userId), JSON.stringify(filters));
}

// Ignora i valori che non sono più validi, es. una categoria che non esiste più.
export function loadFilters(userId) {
  try {
    const { categories, sources, day } = JSON.parse(localStorage.getItem(getStorageKey(userId)));
    const isValidDay = RECENT_LABELS[day] || /^\d{4}-\d{2}-\d{2}$/.test(day);
    return {
      categories: categories.filter((category) => CATEGORIES.includes(category)),
      sources: sources.filter(({ id, url }) => Number.isInteger(id) && typeof url === 'string'),
      day: isValidDay ? day : null,
    };
  } catch {
    return NO_FILTERS; // niente di salvato, oppure dati illeggibili
  }
}
