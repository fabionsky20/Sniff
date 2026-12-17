const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent';

// Tempo massimo per ogni tentativo, lettura della risposta compresa.
const TIMEOUT_MS = 90_000;

// Attese prima del secondo e del terzo tentativo, solo se Gemini è sovraccarico (HTTP 503).
const RETRY_DELAYS_MS = [30_000, 90_000];

export const CATEGORIES = [
  'scienza',
  'politica',
  'gossip',
  'aviazione',
  'tecnologia',
  'economia',
  'sport',
  'intrattenimento',
  'ambiente',
  'cronaca',
];

const LEANINGS = ['sinistra', 'centro-sinistra', 'centro', 'centro-destra', 'destra'];

function buildPrompt(articles) {
  const list = articles
    .map(({ id, title, summary }) => {
      const text = (summary || '(nessuna)').replace(/\s+/g, ' ').slice(0, 500);
      return `id: ${id}\nTitolo: ${title}\nDescrizione: ${text}`;
    })
    .join('\n\n');

  return `Classifica questi ${articles.length} articoli di news. Ogni articolo è identificato dal suo id.

${list}

Categorie possibili: ${CATEGORIES.join(', ')}.
Rispondi SOLO con un array JSON valido, senza altro testo, con un elemento per ogni articolo, nello stesso ordine e con lo stesso id:
[{"id": 123, "tags": ["categoria1", "categoria2"], "political_lean": null}]
"political_lean" può essere ${LEANINGS.map((l) => `"${l}"`).join(', ')} oppure null.
Regole per "political_lean":
- Indica il taglio con cui è scritto l'articolo, NON il politico o il partito di cui parla. Valuta il tono e il linguaggio, critico o favorevole verso un governo o un partito, e la scelta delle fonti citate.
- Un articolo che parla di un politico non è automaticamente dello stesso orientamento di quel politico.
- Le opinioni riportate tra virgolette sono di chi parla, non dell'articolo.
- Se il taglio non è chiaramente individuabile dal solo titolo e dalla descrizione, rispondi null: non indovinare.
- Se l'articolo non parla di politica, rispondi null.`;
}

// Legge la risposta in streaming (Server-Sent Events) e concatena il testo via via.
async function readStream(res) {
  const decoder = new TextDecoder();
  const result = { text: '', finishReason: null, hasCandidates: false, lastEvent: '' };
  let buffer = '';

  const handleLine = (line) => {
    if (!line.startsWith('data:')) return;
    result.lastEvent = line.slice(5).trim();
    if (!result.lastEvent) return;

    const event = JSON.parse(result.lastEvent);
    if (event.error) {
      throw new Error(`errore durante lo streaming: ${JSON.stringify(event.error)}`);
    }
    const candidate = event.candidates?.[0];
    if (!candidate) return;
    result.hasCandidates = true;
    result.finishReason = candidate.finishReason ?? result.finishReason;
    for (const part of candidate.content?.parts ?? []) {
      if (!part.thought) result.text += part.text ?? '';
    }
  };

  for await (const chunk of res.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop(); // l'ultima riga può essere incompleta
    lines.forEach(handleLine);
  }
  handleLine(buffer + decoder.decode());
  return result;
}

// Invia la richiesta a Gemini e la ritenta solo in caso di HTTP 503.
// Ogni altra risposta (compreso il 429) viene restituita subito a chi chiama.
async function requestGemini(prompt) {
  const attempts = RETRY_DELAYS_MS.length + 1;
  for (let attempt = 1; ; attempt++) {
    const prefix = `[gemini] Tentativo ${attempt} di ${attempts}:`;
    let res;
    try {
      res = await fetch(`${GEMINI_URL}?alt=sse&key=${process.env.GEMINI_API_KEY}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          // Per assegnare categorie non serve ragionamento.
          generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      console.error(`${prefix} nessuna risposta (${err.message})`);
      throw err;
    }

    const delay = RETRY_DELAYS_MS[attempt - 1];
    if (res.status !== 503 || delay === undefined) {
      console.log(`${prefix} HTTP ${res.status}`);
      return res;
    }
    console.log(`${prefix} HTTP 503, riprovo tra ${delay / 1000} secondi`);
    await res.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

// Classifica più articoli ({ id, title, summary }) con una sola chiamata a Gemini.
// Ritorna [{ id, tags, politicalLean }] solo per gli articoli classificati:
// in caso di errore o quota esaurita logga il motivo e ritorna [], senza lanciare eccezioni.
export async function classifyArticles(articles) {
  if (!articles.length) return [];
  const label = `${articles.length} articoli non classificati`;

  try {
    const res = await requestGemini(buildPrompt(articles));
    if (!res.ok) {
      const reason = res.status === 429 ? 'quota esaurita (HTTP 429)' : `HTTP ${res.status}`;
      console.error(`[gemini] ${reason}, ${label}:`, (await res.text()).slice(0, 1000));
      return [];
    }

    const { text, finishReason, hasCandidates, lastEvent } = await readStream(res);
    if (!hasCandidates) {
      console.error(`[gemini] Risposta senza "candidates", ${label}:`, lastEvent.slice(0, 500));
      return [];
    }

    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error(
        `[gemini] Nessun array JSON nella risposta (finishReason: ${finishReason}), ${label}:`,
        text.slice(0, 500)
      );
      return [];
    }

    // Associa i risultati per id e scarta categorie o orientamenti non previsti.
    const byId = new Map(JSON.parse(jsonMatch[0]).map((result) => [String(result?.id), result]));
    const classified = articles
      .filter(({ id }) => Array.isArray(byId.get(String(id))?.tags))
      .map(({ id }) => {
        const result = byId.get(String(id));
        return {
          id,
          tags: result.tags.filter((tag) => CATEGORIES.includes(tag)),
          politicalLean: LEANINGS.includes(result.political_lean) ? result.political_lean : null,
        };
      });

    if (classified.length < articles.length) {
      console.error(
        `[gemini] Risposta incompleta: classificati ${classified.length} articoli su ${articles.length}`
      );
    }
    return classified;
  } catch (err) {
    // err.cause contiene il motivo reale di un "fetch failed" (timeout, connessione chiusa, ecc.).
    console.error(`[gemini] Classificazione fallita, ${label}:`, err.message);
    if (err.cause) console.error('[gemini] Causa:', err.cause);
    return [];
  }
}

// Classifica un solo articolo. In caso di errore ritorna un fallback neutro.
export async function classifyArticle({ title, summary }) {
  const [result] = await classifyArticles([{ id: 1, title, summary }]);
  return { tags: result?.tags ?? [], politicalLean: result?.politicalLean ?? null };
}
