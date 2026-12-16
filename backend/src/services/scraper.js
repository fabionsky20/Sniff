import { decodeHTML } from 'entities';
import { PAGE_HEADERS, findOgImageInHtml, getAttribute } from './rss.js';

// Estrazione generica degli articoli dalla homepage, per i siti senza feed RSS.
// È euristica: riconosce gli articoli dalla forma dei link, quindi può perderne alcuni
// o prendere pagine che articoli non sono. La qualità cambia da sito a sito.

const MAX_LINKS = 20;
const PAGE_CONCURRENCY = 5;
const HOMEPAGE_TIMEOUT_MS = 10000;
const ARTICLE_TIMEOUT_MS = 5000;

// Le pagine che dichiarano una data più vecchia sono quasi sempre fisse ("Chi siamo", rubriche).
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const FILE_EXTENSION = /\.(?:jpe?g|png|gif|webp|svg|pdf|xml|json|css|js|zip|mp[34]|ics)$/i;

// Sezioni di servizio: mai articoli, anche quando il link ne ha la forma.
const SERVICE_SEGMENT =
  /^(?:tags?|autor[ei]|authors?|categor(?:y|ia|ie)|topics?|argoment[oi]|page|pagina|search|ricerca|cerca|login|accedi|registrazione|account|profilo|abbonament[oi]|abbonati|subscribe|newsletters?|privacy.*|cookie.*|termini.*|terms.*|condizioni.*|note-legali|contatti|contacts?|chi-siamo|about.*|redazione|pubblicita|advertising|shop|store|feed|rss)$/i;

async function fetchHtml(url, timeoutMs) {
  const res = await fetch(url, { headers: PAGE_HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`risposta ${res.status}`);
  const contentType = res.headers.get('content-type') ?? '';
  if (contentType && !/html/i.test(contentType)) throw new Error('non è una pagina HTML');
  return { html: decodeBody(await res.arrayBuffer(), contentType), finalUrl: res.url };
}

// Alcuni siti non usano UTF-8: la codifica è indicata nell'header oppure all'inizio della pagina.
function decodeBody(buffer, contentType) {
  const start = new TextDecoder('latin1').decode(buffer.slice(0, 2048));
  const charset = `${contentType} ${start}`.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(charset || 'utf-8').decode(buffer);
  } catch {
    return new TextDecoder().decode(buffer); // codifica sconosciuta
  }
}

function looksLikeArticle({ pathname }) {
  if (FILE_EXTENSION.test(pathname)) return false;
  const segments = pathname.split('/').filter(Boolean);
  if (!segments.length || segments.some((segment) => SERVICE_SEGMENT.test(segment))) return false;

  const slug = segments.at(-1).replace(/\.\w+$/, '');
  const wordCount = slug.split(/[-_]+/).filter((word) => /[a-z]/i.test(word)).length;
  const hasDate = /\/(?:19|20)\d{2}[/-]\d{1,2}(?:[/-]|$)/.test(pathname);
  const hasLongNumber = /\d{5,}/.test(pathname);

  if (wordCount >= 4) return true; // titolo nell'indirizzo: /il-governo-approva-la-manovra
  if (hasDate) return segments.length >= 4 || wordCount >= 2; // non gli archivi come /2026/12
  if (hasLongNumber) return slug.length >= 5;
  return segments.length >= 3 && wordCount >= 3;
}

// Link della homepage che sembrano articoli dello stesso sito, senza doppioni, in ordine.
export function findArticleLinks(html, pageUrl) {
  const site = new URL(pageUrl).hostname.replace(/^www\./, '');
  const body = html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>/gi, '');
  const links = new Set();

  for (const [tag] of body.matchAll(/<a\s(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    let url;
    try {
      url = new URL(decodeHTML(getAttribute(tag, 'href')), pageUrl);
    } catch {
      continue;
    }
    const host = url.hostname.replace(/^www\./, '');
    const isSameSite = host === site || host.endsWith(`.${site}`);
    if (!/^https?:$/.test(url.protocol) || !isSameSite || !looksLikeArticle(url)) continue;

    // Lo stesso articolo compare spesso con parametri di tracciamento diversi.
    url.hash = '';
    for (const name of [...url.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$|ref$)/i.test(name)) url.searchParams.delete(name);
    }
    links.add(url.href);
    if (links.size === MAX_LINKS) break;
  }
  return [...links];
}

function findMeta(head, name) {
  for (const [tag] of head.matchAll(/<meta\s(?:"[^"]*"|'[^']*'|[^>"'])*>/gi)) {
    const key = getAttribute(tag, 'property') || getAttribute(tag, 'name');
    if (key.toLowerCase() === name) return cleanText(getAttribute(tag, 'content'));
  }
  return '';
}

function cleanText(text) {
  return decodeHTML(text).replace(/\s+/g, ' ').trim();
}

// Ricava da una pagina gli stessi campi di un articolo RSS, o null se non ha un titolo o è vecchia.
export function parseArticlePage(html, articleUrl) {
  const head = html.split(/<\/head\s*>/i)[0].replace(/<!--[\s\S]*?-->/g, '');
  const title =
    findMeta(head, 'og:title') || cleanText(head.match(/<title[^>]*>([\s\S]*?)<\/title/i)?.[1] ?? '');
  if (!title) return null;

  const declared = new Date(findMeta(head, 'article:published_time')).getTime();
  if (Date.now() - declared > MAX_AGE_MS) return null;
  const publishedAt = Number.isNaN(declared) ? Date.now() : Math.min(declared, Date.now());
  return {
    title,
    url: articleUrl,
    summary: findMeta(head, 'og:description') || findMeta(head, 'description'),
    imageUrl: findOgImageInHtml(html, articleUrl),
    publishedAt: new Date(publishedAt).toISOString(),
  };
}

// Legge la homepage e ritorna gli articoli trovati, nello stesso formato di fetchNewItems.
// `findSavedUrls` riceve gli URL trovati e ritorna il Set di quelli già salvati, così non si
// riscaricano a ogni scan le stesse pagine.
export async function fetchScrapedItems(siteUrl, findSavedUrls = async () => new Set()) {
  console.warn(
    `[scraper] ${siteUrl}: nessun feed RSS, uso l'estrazione euristica dalla homepage. ` +
      'È meno affidabile di un feed vero: la qualità varia da sito a sito.'
  );

  const { html, finalUrl } = await fetchHtml(siteUrl, HOMEPAGE_TIMEOUT_MS);
  const links = findArticleLinks(html, finalUrl);
  if (!links.length) {
    console.warn(
      `[scraper] ${siteUrl}: nessun link ad articoli nell'HTML. Forse la pagina è costruita in JavaScript.`
    );
    return [];
  }
  const savedUrls = await findSavedUrls(links);
  const newLinks = links.filter((url) => !savedUrls.has(url));

  const items = new Array(newLinks.length).fill(null);
  let failedCount = 0;
  let next = 0;
  async function worker() {
    while (next < newLinks.length) {
      const index = next++;
      try {
        const page = await fetchHtml(newLinks[index], ARTICLE_TIMEOUT_MS);
        items[index] = parseArticlePage(page.html, newLinks[index]);
      } catch {
        failedCount++; // pagina non leggibile: si riprova al prossimo scan, se è ancora in homepage
      }
    }
  }
  await Promise.all(Array.from({ length: PAGE_CONCURRENCY }, worker));

  const found = items.filter(Boolean);
  console.log(
    `[scraper] ${siteUrl}: ${links.length} link che sembrano articoli, ${newLinks.length} nuovi, ` +
      `${found.length} utilizzabili, ${failedCount} pagine non leggibili`
  );
  return found;
}
