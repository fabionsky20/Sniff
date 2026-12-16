import { decodeHTML } from 'entities';
import Parser from 'rss-parser';

const parser = new Parser({
  timeout: 15000,
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail', { keepArray: true }],
    ],
  },
});

// Percorsi provati quando la homepage non dichiara un feed.
const COMMON_FEED_PATHS = [
  '/feed',
  '/rss',
  '/feed.xml',
  '/rss.xml',
  '/feeds/rss',
  '/rss/homepage/rss2.0.xml', // es. Repubblica
];

export const PAGE_HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; Scout)', Accept: 'text/html' };

const FEED_TYPES = ['application/rss+xml', 'application/atom+xml'];

// Toglie spazi e "/" finali e aggiunge "https://" se manca (es. "linkiesta.it"),
// così lo stesso sito ha sempre lo stesso URL.
export function normalizeSiteUrl(url) {
  const trimmed = url.trim().replace(/\/+$/, '');
  return !trimmed || /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function getAttribute(tag, name) {
  const match = tag.match(new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'));
  return match ? (match[1] ?? match[2] ?? match[3]).trim() : '';
}

// Cerca nel <head> un <link rel="alternate"> di tipo RSS o Atom.
export function findFeedInHtml(html, pageUrl) {
  const head = html.split(/<\/head\s*>/i)[0].replace(/<!--[\s\S]*?-->/g, '');
  for (const [tag] of head.matchAll(/<link\s(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    const rel = getAttribute(tag, 'rel').toLowerCase().split(/\s+/);
    const type = getAttribute(tag, 'type').toLowerCase().split(';')[0].trim();
    const href = decodeHTML(getAttribute(tag, 'href'));
    if (!rel.includes('alternate') || !FEED_TYPES.includes(type) || !href) continue;
    try {
      return new URL(href, pageUrl).href;
    } catch {
      // href non valido: prova il tag successivo
    }
  }
  return null;
}

async function findDeclaredFeed(siteUrl) {
  try {
    const res = await fetch(siteUrl, {
      headers: PAGE_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    return findFeedInHtml(await res.text(), res.url);
  } catch {
    return null; // homepage non raggiungibile: si passa ai percorsi comuni
  }
}

// Cerca il feed dichiarato nella homepage, poi prova i percorsi più comuni.
// Un feed vale solo se si legge davvero: alcuni siti ne dichiarano uno che non esiste più.
// Se non ne trova, la fonte viene letta dalla homepage (services/scraper.js).
export async function discoverRssFeed(siteUrl) {
  const declared = await findDeclaredFeed(siteUrl);
  const base = normalizeSiteUrl(siteUrl);
  const candidates = [declared, ...COMMON_FEED_PATHS.map((path) => base + path)].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const feed = await parser.parseURL(candidate);
      if (feed?.items?.length) return candidate;
    } catch {
      // continua a provare i percorsi successivi
    }
  }
  return null;
}

// Cerca l'immagine di un articolo nei campi usati dai feed RSS: enclosure, media:* oppure
// il primo <img> nel testo. Ritorna null se il feed non ne fornisce.
export function findItemImage(item) {
  const candidates = [];
  if (item.enclosure?.type?.startsWith('image/')) candidates.push(item.enclosure.url);

  // Alcuni feed offrono la stessa immagine in più dimensioni: si parte dalla più grande.
  const mediaContent = [...(item.mediaContent ?? [])].sort(
    (a, b) => (Number(b.$?.width) || 0) - (Number(a.$?.width) || 0)
  );
  for (const { $: media = {} } of mediaContent) {
    if (media.medium === 'image' || media.type?.startsWith('image/') || (!media.medium && !media.type)) {
      candidates.push(media.url);
    }
  }
  for (const { $: media = {} } of item.mediaThumbnail ?? []) candidates.push(media.url);

  const html = `${item.content ?? ''}${item['content:encoded'] ?? ''}`;
  for (const [tag] of html.matchAll(/<img\s[^>]*>/gi)) {
    const isTrackingPixel = getAttribute(tag, 'width') === '1' || getAttribute(tag, 'height') === '1';
    if (!isTrackingPixel) candidates.push(decodeHTML(getAttribute(tag, 'src')));
  }

  return candidates.find((url) => /^https?:\/\//i.test(url ?? '')) ?? null;
}

// Cerca l'immagine di anteprima (og:image) nel <head> di una pagina.
export function findOgImageInHtml(html, pageUrl) {
  const head = html.split(/<\/head\s*>/i)[0].replace(/<!--[\s\S]*?-->/g, '');
  for (const [tag] of head.matchAll(/<meta\s(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    if (getAttribute(tag, 'property').toLowerCase() !== 'og:image') continue;
    const content = decodeHTML(getAttribute(tag, 'content'));
    if (!content) continue;
    try {
      const url = new URL(content, pageUrl);
      if (/^https?:$/.test(url.protocol)) return url.href;
    } catch {
      // indirizzo non valido: prova il tag successivo
    }
  }
  return null;
}

// Scarica la pagina di un articolo e ne ritorna l'og:image, o null se manca,
// se la pagina non risponde o se impiega più di 5 secondi.
export async function fetchPageImage(pageUrl) {
  try {
    const res = await fetch(pageUrl, {
      headers: PAGE_HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return findOgImageInHtml(await res.text(), res.url);
  } catch {
    return null;
  }
}

// Data dichiarata dal feed, o null se manca o non è valida.
function getItemDate(item) {
  const date = new Date(item.isoDate || item.pubDate);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Ritorna null se il link non è un normale indirizzo web. Quelli relativi si completano con il feed.
function getItemUrl(link, feedUrl) {
  if (!link || !URL.canParse(link, feedUrl)) return null;
  const url = new URL(link, feedUrl);
  if (!/^https?:$/.test(url.protocol)) return null;
  return /^https?:/i.test(link) ? link : url.href;
}

// Ritorna i nuovi articoli di un feed pubblicati dopo `since`. Quelli senza data passano sempre
// (es. Sky TG24, Le Scienze): i doppioni li esclude l'URL al momento del salvataggio.
export async function fetchNewItems(rssFeedUrl, since) {
  const feed = await parser.parseURL(rssFeedUrl);
  return feed.items
    .map((item) => ({ item, date: getItemDate(item), url: getItemUrl(item.link, rssFeedUrl) }))
    .filter(({ item, date, url }) => item.title && url && (!since || !date || date > since))
    .map(({ item, date, url }) => ({
      title: item.title,
      url,
      summary: item.contentSnippet || item.summary || '',
      imageUrl: findItemImage(item),
      // Una data nel futuro terrebbe l'articolo in cima alla Home per giorni.
      publishedAt: new Date(Math.min(date ?? Date.now(), Date.now())).toISOString(),
    }));
}
