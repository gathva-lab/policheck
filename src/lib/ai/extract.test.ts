import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({
  transcript: vi.fn(),
}));

vi.mock('youtube-transcript', () => ({
  YoutubeTranscript: { fetchTranscript: h.transcript },
}));

import {
  decodeHtmlEntities,
  esDescripcionGenerica,
  extractYoutube,
  fetchTranscript,
  NoTranscriptError,
  parseTimedText,
  TRANSCRIPT_RETRY_DELAYS_MS,
  TRANSCRIPT_TIMEOUT_MS,
} from './extract';

beforeEach(() => {
  h.transcript.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function youtubePageWithCaptions(): string {
  const description = 'Descripción suficientemente larga '.repeat(10);
  return `<html><head><meta name="description" content="${description}"></head><body>
    <script>var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{
      "captionTracks":[
        {"baseUrl":"https://www.youtube.com/api/timedtext?v=abc&lang=en","languageCode":"en"},
        {"baseUrl":"https://www.youtube.com/api/timedtext?v=abc&lang=es","languageCode":"es"}
      ],"audioTracks":[]}}};</script>
  </body></html>`;
}

function mockYoutubeFetch(html: string, timedText: string) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/oembed')) {
      return new Response(JSON.stringify({ title: 'Video de prueba' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/api/timedtext')) {
      return new Response(timedText, { status: 200 });
    }
    return new Response(html, { status: 200 });
  });
}

describe('fetchTranscript', () => {
  it('devuelve cadena vacía y avisa si la promesa no resuelve en 10s', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.transcript.mockReturnValue(new Promise(() => {}));

    const pending = fetchTranscript('https://www.youtube.com/watch?v=abc');
    await vi.advanceTimersByTimeAsync(TRANSCRIPT_TIMEOUT_MS);

    await expect(pending).resolves.toBe('');
    expect(warn).toHaveBeenCalledWith(
      '[extract] transcripción no disponible en 10s',
      'https://www.youtube.com/watch?v=abc'
    );
  });

  it('une los segmentos cuando la transcripción resuelve', async () => {
    h.transcript.mockResolvedValue([{ text: 'hola' }, { text: 'mundo' }]);

    await expect(fetchTranscript('https://www.youtube.com/watch?v=abc')).resolves.toBe('hola mundo');
  });
});

describe('esDescripcionGenerica', () => {
  it('detecta las páginas genéricas en español e inglés', () => {
    expect(esDescripcionGenerica('')).toBe(false);
    expect(
      esDescripcionGenerica(
        'Disfruta los videos y la música que te encantan, sube contenido original y compártelo con tus amigos, familiares y el resto del mundo en YouTube.'
      )
    ).toBe(true);
    expect(
      esDescripcionGenerica('Enjoy the videos and music you love, upload original content')
    ).toBe(true);
  });

  it('no confunde descripciones reales con la página genérica', () => {
    expect(esDescripcionGenerica('Descripción real del video con datos verificables.')).toBe(false);
  });
});

describe('extractYoutube fallback por captionTracks', () => {
  it('recupera la transcripción del HTML y prefiere la pista en español', async () => {
    h.transcript.mockResolvedValue([]);
    const fetchMock = mockYoutubeFetch(
      youtubePageWithCaptions(),
      '<transcript><text start="0" dur="1">Hola &amp;#39;mundo&amp;#39;</text><text start="1" dur="1">segundo</text></transcript>'
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractYoutube('https://www.youtube.com/watch?v=abc');

    expect(result.transcriptUsed).toBe(true);
    expect(result.transcriptMethod).toBe('caption-tracks');
    expect(result.text).toContain("Hola 'mundo' segundo");
    const timedTextCalls = fetchMock.mock.calls
      .map(([input]) => (typeof input === 'string' ? input : input.toString()))
      .filter((url) => url.includes('/api/timedtext'));
    expect(timedTextCalls).toHaveLength(1);
    expect(timedTextCalls[0]).toContain('lang=es');
    expect(timedTextCalls[0]).not.toContain('lang=en');
  });

  it('decodifica entidades HTML del XML de timedtext', () => {
    expect(decodeHtmlEntities('&amp;#39;hola&amp;quot;')).toBe("'hola\"");
    expect(decodeHtmlEntities('&amp;amp; &lt;texto&gt;')).toBe('& <texto>');
    expect(parseTimedText('<text>a &amp;#39;b&amp;#39;</text>')).toBe("a 'b'");
  });

  it('distingue el video sin subtítulos del bloqueo y no reintenta', async () => {
    h.transcript.mockResolvedValue([]);
    const fetchMock = mockYoutubeFetch(
      '<html><head><meta name="description" content="Descripción corta"></head><body></body></html>',
      ''
    );
    vi.stubGlobal('fetch', fetchMock);

    const error = await extractYoutube('https://www.youtube.com/watch?v=abc').catch(
      (caught: unknown) => caught
    );

    expect(error).toBeInstanceOf(NoTranscriptError);
    expect((error as NoTranscriptError).retryable).toBe(false);
    expect((error as NoTranscriptError).reason).toBe('sin_subtitulos');
    expect((error as NoTranscriptError).message).toBe(
      'No se pudo obtener el texto del video ni de sus subtítulos. Si el video no tiene subtítulos ni descripción, no puede analizarse: Policheck solo analiza texto.'
    );
    expect(h.transcript).toHaveBeenCalledTimes(2);
  });

  it('trata la página genérica de YouTube como bloqueo retryable', async () => {
    const delays: number[] = [];
    const realSetTimeout = global.setTimeout;
    const timerSpy = vi.spyOn(global, 'setTimeout').mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      delays.push(Number(ms));
      const wait = (TRANSCRIPT_RETRY_DELAYS_MS as readonly number[]).includes(Number(ms))
        ? 0
        : ms;
      return realSetTimeout(callback, wait, ...args);
    }) as typeof setTimeout);

    const descripcionGenerica =
      'Disfruta los videos y la música que te encantan, sube contenido original y compártelo con tus amigos, familiares y el resto del mundo en YouTube.';
    h.transcript.mockResolvedValue([]);
    const fetchMock = mockYoutubeFetch(
      `<html><head><meta name="description" content="${descripcionGenerica}"></head><body></body></html>`,
      ''
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      const error = await extractYoutube('https://www.youtube.com/watch?v=abc').catch(
        (caught: unknown) => caught
      );
      expect(error).toBeInstanceOf(NoTranscriptError);
      expect((error as NoTranscriptError).retryable).toBe(true);
      expect((error as NoTranscriptError).reason).toBe('bloqueo_probable');
    } finally {
      timerSpy.mockRestore();
    }

    expect(delays).toEqual(expect.arrayContaining([2000, 5000, 10000, 20000]));
  });

  it('analiza solo la descripción cuando es real y no hay captionTracks', async () => {
    const descripcionReal = 'Descripción real del video con contenido suficiente. '.repeat(10);
    h.transcript.mockResolvedValue([]);
    const fetchMock = mockYoutubeFetch(
      `<html><head><meta name="description" content="${descripcionReal}"></head><body></body></html>`,
      ''
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractYoutube('https://www.youtube.com/watch?v=abc');

    expect(result.transcriptUsed).toBe(false);
    expect(result.transcriptMethod).toBeNull();
    expect(result.text.trim()).toBe(descripcionReal.trim());
  });

  it('clasifica como bloqueo_probable si no hay título, descripción ni captionTracks', async () => {
    const delays: number[] = [];
    const realSetTimeout = global.setTimeout;
    const timerSpy = vi.spyOn(global, 'setTimeout').mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      delays.push(Number(ms));
      const wait = (TRANSCRIPT_RETRY_DELAYS_MS as readonly number[]).includes(Number(ms))
        ? 0
        : ms;
      return realSetTimeout(callback, wait, ...args);
    }) as typeof setTimeout);

    h.transcript.mockResolvedValue([]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/oembed')) return new Response('', { status: 403 });
      return new Response('<html><head></head><body></body></html>', { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const error = await extractYoutube('https://www.youtube.com/watch?v=abc').catch(
        (caught: unknown) => caught
      );
      expect(error).toBeInstanceOf(NoTranscriptError);
      expect((error as NoTranscriptError).retryable).toBe(true);
      expect((error as NoTranscriptError).reason).toBe('bloqueo_probable');
      expect((error as NoTranscriptError).message).toBe(
        'YouTube no devolvió la página del video. Es probable que esté limitando las peticiones desde este servidor. Inténtalo de nuevo en unos minutos.'
      );
    } finally {
      timerSpy.mockRestore();
    }

    expect(delays).toEqual(expect.arrayContaining([2000, 5000, 10000, 20000]));
  });

  it('reintenta con esperas más largas cuando YouTube bloquea las peticiones', async () => {
    const delays: number[] = [];
    const realSetTimeout = global.setTimeout;
    const timerSpy = vi.spyOn(global, 'setTimeout').mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      delays.push(Number(ms));
      // Solo se aceleran las esperas entre reintentos; los timeouts reales se
      // dejan intactos para no alterar el presupuesto de extracción.
      const wait = (TRANSCRIPT_RETRY_DELAYS_MS as readonly number[]).includes(Number(ms))
        ? 0
        : ms;
      return realSetTimeout(callback, wait, ...args);
    }) as typeof setTimeout);

    h.transcript.mockResolvedValue([]);
    const fetchMock = mockYoutubeFetch('<html><head></head><body></body></html>', '');
    vi.stubGlobal('fetch', fetchMock);

    try {
      const error = await extractYoutube('https://www.youtube.com/watch?v=abc').catch(
        (caught: unknown) => caught
      );
      expect(error).toBeInstanceOf(NoTranscriptError);
      expect((error as NoTranscriptError).retryable).toBe(true);
      expect((error as NoTranscriptError).reason).toBe('bloqueo_youtube');
      expect((error as NoTranscriptError).message).toBe(
        'YouTube está limitando las peticiones desde este servidor. Vuelve a intentarlo en unos minutos.'
      );
    } finally {
      timerSpy.mockRestore();
    }

    // Dos intentos de transcripción por cada una de las 5 pasadas completas.
    expect(h.transcript).toHaveBeenCalledTimes(10);
    expect(delays).toEqual(expect.arrayContaining([2000, 5000, 10000, 20000]));
  });

  it('mantiene reintentos si sin_subtitulos ocurre tras haber visto captionTracks', async () => {
    const delays: number[] = [];
    const realSetTimeout = global.setTimeout;
    const timerSpy = vi.spyOn(global, 'setTimeout').mockImplementation(((
      callback: (...args: unknown[]) => void,
      ms?: number,
      ...args: unknown[]
    ) => {
      delays.push(Number(ms));
      const wait = (TRANSCRIPT_RETRY_DELAYS_MS as readonly number[]).includes(Number(ms))
        ? 0
        : ms;
      return realSetTimeout(callback, wait, ...args);
    }) as typeof setTimeout);

    let paginasServidas = 0;
    h.transcript.mockResolvedValue([]);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/oembed')) {
        return new Response(JSON.stringify({ title: 'Video de prueba' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/timedtext')) {
        return new Response('error', { status: 500 });
      }
      paginasServidas += 1;
      if (paginasServidas === 1) {
        return new Response(
          `<html><head><meta name="description" content="Descripción corta"></head><body>
            <script>var ytInitialPlayerResponse = {"captions":{"playerCaptionsTracklistRenderer":{
              "captionTracks":[
                {"baseUrl":"https://www.youtube.com/api/timedtext?v=abc&lang=es","languageCode":"es"}
              ],"audioTracks":[]}}};</script>
          </body></html>`,
          { status: 200 }
        );
      }
      return new Response(
        '<html><head><meta name="description" content="Descripción corta"></head><body></body></html>',
        { status: 200 }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const error = await extractYoutube('https://www.youtube.com/watch?v=abc').catch(
        (caught: unknown) => caught
      );
      expect(error).toBeInstanceOf(NoTranscriptError);
      expect((error as NoTranscriptError).retryable).toBe(true);
      expect((error as NoTranscriptError).reason).toBe('sin_subtitulos');
    } finally {
      timerSpy.mockRestore();
    }

    expect(delays).toEqual(expect.arrayContaining([2000, 5000, 10000, 20000]));
  });

  it('usa el reintento cuando falla youtube-transcript y no hay captionTracks', async () => {
    h.transcript.mockResolvedValueOnce([]).mockResolvedValueOnce([{ text: 'desde reintento' }]);
    const fetchMock = mockYoutubeFetch('<html><head></head><body></body></html>', '');
    vi.stubGlobal('fetch', fetchMock);

    const result = await extractYoutube('https://www.youtube.com/watch?v=abc');

    expect(result.transcriptMethod).toBe('retry');
    expect(result.text).toContain('desde reintento');
    expect(h.transcript).toHaveBeenCalledTimes(2);
  });
});
