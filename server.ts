import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

interface ImdbMovieResult {
  imdbId: string;
  title: string;
  year: string;
  stars: string;
  rank: number | null;
  posterUrl: string;
  proxiedPosterUrl: string;
}

interface ImdbSuggestionItem {
  id?: string;
  l?: string;
  y?: number;
  q?: string;
  qid?: string;
  s?: string;
  rank?: number;
  i?: {
    imageUrl?: string;
    width?: number;
    height?: number;
  };
}

const lookupCache = new Map<string, ImdbMovieResult | null>();
const posterCache = new Map<string, { contentType: string; data: Buffer }>();
const MAX_POSTER_CACHE = 400;

const ALLOWED_POSTER_HOSTS = new Set([
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'ia.media-imdb.com',
]);

function normalizePosterUrl(rawUrl: string): string {
  // Resize huge original Amazon CDN images to crisp 450px width for fast 3:4 loading & PDF export
  if (rawUrl.includes('._V1_.')) {
    return rawUrl.replace('._V1_.', '._V1_SX450_.');
  }
  return rawUrl;
}

function toProxiedPoster(posterUrl: string): string {
  return `/api/imdb/poster?url=${encodeURIComponent(posterUrl)}`;
}

function mapSuggestionToMovie(item: ImdbSuggestionItem): ImdbMovieResult | null {
  if (!item.id || !item.id.startsWith('tt') || !item.l) return null;
  const rawImg = item.i?.imageUrl || '';
  if (!rawImg) return null;
  const posterUrl = normalizePosterUrl(rawImg);
  return {
    imdbId: item.id,
    title: item.l,
    year: item.y ? String(item.y) : '',
    stars: item.s || '',
    rank: typeof item.rank === 'number' ? item.rank : null,
    posterUrl,
    proxiedPosterUrl: toProxiedPoster(posterUrl),
  };
}

async function queryImdbSuggestion(query: string): Promise<ImdbMovieResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const isTtId = /^tt\d{5,10}$/i.test(trimmed);
  const slug = isTtId
    ? trimmed.toLowerCase()
    : trimmed
        .toLowerCase()
        .replace(/['’]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

  if (!slug) return [];

  const prefix = isTtId ? 't' : slug[0] && /[a-z0-9]/.test(slug[0]) ? slug[0] : 'x';
  const endpoint = `https://v3.sg.media-imdb.com/suggestion/${prefix}/${encodeURIComponent(slug)}.json`;

  const response = await fetch(endpoint, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PodsyProTopMoviesPoster/1.0)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) return [];
  const data = (await response.json()) as { d?: ImdbSuggestionItem[] };
  const items = data.d || [];

  const movies = items
    .filter((item) => {
      if (!item.id?.startsWith('tt')) return false;
      if (isTtId) return true;
      return item.qid === 'movie' || item.qid === 'tvMovie' || item.q === 'feature';
    })
    .map(mapSuggestionToMovie)
    .filter((item): item is ImdbMovieResult => item !== null);

  return movies;
}

async function lookupMovieOnImdb(title: string, year?: string): Promise<ImdbMovieResult | null> {
  const cacheKey = `${title.toLowerCase()}::${year || ''}`;
  if (lookupCache.has(cacheKey)) {
    return lookupCache.get(cacheKey) || null;
  }

  try {
    // Prefer exact IMDb tt-ID lookup if title itself is a ttID
    if (/^tt\d{5,10}$/i.test(title.trim())) {
      const hits = await queryImdbSuggestion(title.trim());
      const first = hits[0] || null;
      lookupCache.set(cacheKey, first);
      return first;
    }

    const withYearQuery = year ? `${title} ${year}` : title;
    let candidates = await queryImdbSuggestion(withYearQuery);

    if (candidates.length === 0 && year) {
      candidates = await queryImdbSuggestion(title);
    }

    let best: ImdbMovieResult | null = null;
    if (candidates.length > 0) {
      if (year) {
        best =
          candidates.find((c) => c.year === year) ||
          candidates.find((c) => Math.abs(Number(c.year) - Number(year)) <= 1) ||
          candidates[0];
      } else {
        best = candidates[0];
      }
    }

    lookupCache.set(cacheKey, best);
    return best;
  } catch {
    return null;
  }
}

async function runInBatches<T, R>(
  items: T[],
  batchSize: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const batchOut = await Promise.all(slice.map(worker));
    results.push(...batchOut);
  }
  return results;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/imdb', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Search IMDb titles + posters live
  app.get('/api/imdb/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    if (!q.trim()) {
      res.status(400).json({ error: 'Missing query parameter q' });
      return;
    }
    try {
      const results = await queryImdbSuggestion(q);
      res.json({ results });
    } catch {
      res.status(502).json({ error: 'Failed to reach IMDb suggestion service' });
    }
  });

  // Sync a full movie list (or pasted tt-IDs / search tokens) with IMDb metadata & posters
  app.post('/api/imdb/sync-list', async (req, res) => {
    const body = req.body as {
      items?: { id: string; title: string; year?: string }[];
      customTokens?: string[];
    };

    if (Array.isArray(body?.customTokens) && body.customTokens.length > 0) {
      const tokens = body.customTokens.slice(0, 100);
      const fetched = await runInBatches(tokens, 12, async (token) => {
        const ttMatch = token.match(/tt\d{5,10}/i);
        const query = ttMatch ? ttMatch[0] : token;
        return lookupMovieOnImdb(query);
      });
      res.json({
        items: fetched.filter((m): m is ImdbMovieResult => m !== null),
      });
      return;
    }

    const items = Array.isArray(body?.items) ? body.items.slice(0, 120) : [];
    if (items.length === 0) {
      res.status(400).json({ error: 'Provide items array or customTokens' });
      return;
    }

    const synced = await runInBatches(items, 15, async (item) => {
      const hit = await lookupMovieOnImdb(item.title, item.year);
      return {
        slotId: item.id,
        imdb: hit,
      };
    });

    res.json({ synced });
  });

  // Same-origin proxy for IMDb Amazon CDN posters (prevents Canvas/PDF CORS taint)
  app.get('/api/imdb/poster', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).send('Missing url');
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).send('Invalid URL');
      return;
    }

    if (parsed.protocol !== 'https:' || !ALLOWED_POSTER_HOSTS.has(parsed.hostname)) {
      res.status(403).send('Host not allowed');
      return;
    }

    const normalized = normalizePosterUrl(parsed.toString());
    const cached = posterCache.get(normalized);
    if (cached) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cached.data);
      return;
    }

    try {
      let upstream = await fetch(normalized, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PodsyProTopMoviesPoster/1.0)' },
      });

      // Fallback to unresized URL if SX450 variant wasn't cached on CDN
      if (!upstream.ok && normalized !== parsed.toString()) {
        upstream = await fetch(parsed.toString(), {
          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PodsyProTopMoviesPoster/1.0)' },
        });
      }

      if (!upstream.ok) {
        res.status(upstream.status).send('Poster unavailable');
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        res.status(415).send('Unsupported content type');
        return;
      }

      const arrayBuffer = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      if (posterCache.size >= MAX_POSTER_CACHE) {
        const firstKey = posterCache.keys().next().value;
        if (firstKey) posterCache.delete(firstKey);
      }
      posterCache.set(normalized, { contentType, data: buffer });

      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch {
      res.status(502).send('Failed to fetch poster');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PodsyPro Top Movies Poster server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
