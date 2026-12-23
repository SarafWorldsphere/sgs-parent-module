// Shared multilingual utilities:
//   SPEECH_LANG_MAP  – BCP-47 codes for supported languages
//   translateCached  – translate with module-level in-memory cache
//   translateBatch   – batch translation helper
//   useSpeechInput   – browser speech-to-text hook (webkitSpeechRecognition)
//   useTTS           – AI text-to-speech hook (Google TTS via /parent/speak endpoint)
//   useTranslation   – convenience hook: manages translated-text state + loading flag


import { useState, useRef, useCallback, useEffect } from 'react';
import { translateBatchTexts } from './api';
import { speakWithAI } from './aiService';
import { isContentTranslateLocale, SPEECH_LANG_MAP as LOCALE_SPEECH_MAP } from '@/i18n/locales';

// ── Supported speech languages ─────────────────────────────────────────

export const SPEECH_LANG_MAP: Record<string, string> = LOCALE_SPEECH_MAP;

// ── Shared translation cache and batch scheduler ────────────────────────

const _cache = new Map<string, string>();
const _pending = new Map<string, Promise<string>>();

type QueuedTranslation = {
  text: string;
  promise: Promise<string>;
  resolve: (value: string) => void;
  reject: (reason: unknown) => void;
};

type LanguageQueue = {
  items: Map<string, QueuedTranslation>;
  timer: ReturnType<typeof setTimeout> | null;
  flushing: boolean;
};

const _queues = new Map<string, LanguageQueue>();

const BATCH_WINDOW_MS = 30;

function getLanguageQueue(lang: string): LanguageQueue {
  let queue = _queues.get(lang);

  if (!queue) {
    queue = {
      items: new Map(),
      timer: null,
      flushing: false,
    };

    _queues.set(lang, queue);
  }

  return queue;
}

function scheduleFlush(lang: string, delay = BATCH_WINDOW_MS) {
  const queue = getLanguageQueue(lang);

  if (queue.timer !== null || queue.items.size === 0) return;

  queue.timer = setTimeout(() => {
    queue.timer = null;
    void flushTranslationQueue(lang);
  }, delay);
}

async function flushTranslationQueue(lang: string): Promise<void> {
  const queue = getLanguageQueue(lang);

  if (queue.flushing || queue.items.size === 0) return;

  queue.flushing = true;

  const batch = Array.from(queue.items.values());
  queue.items.clear();

  try {
    const translations = await translateBatchTexts(
      batch.map(item => item.text),
      lang
    );

    batch.forEach((item, index) => {
      const translated = translations[index];

      if (!translated?.trim()) {
        throw new Error('Empty translation received.');
      }

      const key = `${lang}\x00${item.text}`;

      _cache.set(key, translated);
      _pending.delete(key);

      item.resolve(translated);
    });
  } catch (error) {
    batch.forEach(item => {
      const key = `${lang}\x00${item.text}`;

      _pending.delete(key);
      item.reject(error);
    });
  } finally {
    queue.flushing = false;

    if (queue.items.size > 0) {
      scheduleFlush(lang, 0);
    }
  }
}

// ── Single-text translation with shared batching ───────────────────────

export function translateCached(
  text: string,
  lang: string
): Promise<string> {
  if (!text?.trim() || lang === 'en') {
    return Promise.resolve(text);
  }

  if (!isContentTranslateLocale(lang)) {
    return Promise.reject(
      new Error(`Unsupported language: ${lang}`)
    );
  }

  const key = `${lang}\x00${text}`;

  if (_cache.has(key)) {
    return Promise.resolve(_cache.get(key)!);
  }

  const existing = _pending.get(key);

  if (existing) return existing;

  const queue = getLanguageQueue(lang);

  let resolvePromise!: (value: string) => void;
  let rejectPromise!: (reason: unknown) => void;

  const promise = new Promise<string>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  _pending.set(key, promise);

  queue.items.set(text, {
    text,
    promise,
    resolve: resolvePromise,
    reject: rejectPromise,
  });

  scheduleFlush(lang);

  return promise;
}

// ── Multiple texts: shared batch translation ───────────────────────────

export async function translateBatch(
  texts: string[],
  lang: string
): Promise<string[]> {
  if (lang === 'en') return texts;

  if (!isContentTranslateLocale(lang)) {
    throw new Error(`Unsupported language: ${lang}`);
  }

  return Promise.all(
    texts.map(text => translateCached(text, lang))
  );
}

// ── useTranslation — single-source-of-truth translation hook ─────────────
// Manages a translated string array that stays in sync with `texts` and
// `language`. Resets to raw text immediately on any change to prevent stale
// translated content from a previous language appearing on screen.
//
// Returns { displayed, translating }
//   displayed  – array of currently shown strings (raw until translation arrives)
//   translating – true while an async batch translation is in flight


function publishTranslationStatus(unavailable: boolean) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('sgs:translation-status', {
        detail: { unavailable },
      })
    );
  }
}

// ── useTranslation ──────────────────────────────────────────────────────

export function useTranslation(texts: string[], language: string) {
  const [displayed, setDisplayed] = useState<string[]>(texts);
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState(false);

  useEffect(() => {
    setDisplayed(texts);
    setTranslationError(false);

    if (language === 'en' || texts.length === 0) {
      setTranslating(false);
      publishTranslationStatus(false);
      return;
    }

    setTranslating(true);
    let live = true;

    translateBatch(texts, language)
      .then(results => {
        if (!live) return;

        setDisplayed(results);
        setTranslating(false);
        setTranslationError(false);
        publishTranslationStatus(false);
      })
      .catch(error => {
        console.error('[Translation] Batch failed:', error);

        if (!live) return;

        setTranslating(false);
        setTranslationError(true);
        publishTranslationStatus(true);
      });

    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texts.join('\x00'), language]);

  return { displayed, translating, translationError };
}

// ── useTranslatedText ───────────────────────────────────────────────────

export function useTranslatedText(
  text: string | null,
  language: string,
): {
  displayed: string | null;
  translating: boolean;
  translationError: boolean;
} {
  const [displayed, setDisplayed] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState(false);

  useEffect(() => {
    if (text === null) {
      setDisplayed(null);
      setTranslating(false);
      setTranslationError(false);
      return;
    }

    if (language === 'en') {
      setDisplayed(text);
      setTranslating(false);
      setTranslationError(false);
      publishTranslationStatus(false);
      return;
    }

    let cancelled = false;

    setDisplayed(null);
    setTranslating(true);
    setTranslationError(false);

    translateCached(text, language)
      .then(result => {
        if (cancelled) return;

        setDisplayed(result);
        setTranslating(false);
        setTranslationError(false);
        publishTranslationStatus(false);
      })
      .catch(error => {
        console.error('[Translation] Text translation failed:', error);

        if (cancelled) return;

        setDisplayed(text);
        setTranslating(false);
        setTranslationError(true);
        publishTranslationStatus(true);
      });

    return () => {
      cancelled = true;
    };
  }, [text, language]);

  return { displayed, translating, translationError };
}

// ── Speech-to-text hook ───────────────────────────────────────────────────
// Uses webkitSpeechRecognition (Chrome/Edge) with SpeechRecognition fallback.
// `activeField` holds the key of the currently listening field (or null).

export function useSpeechInput(language: string, unsupportedMessage?: string) {
  const [activeField, setActiveField] = useState<string | null>(null);

  const startFor = useCallback(
    (fieldKey: string, onResult: (text: string) => void) => {
      const SR =
        (window as any).webkitSpeechRecognition ||
        (window as any).SpeechRecognition;
      if (!SR) {
        alert(unsupportedMessage || 'Speech recognition is not supported in this browser. Try Chrome or Edge.');
        return;
      }
      const rec = new SR();
      rec.lang = SPEECH_LANG_MAP[language] ?? 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (e: any) => {
        onResult(e.results[0][0].transcript);
        setActiveField(null);
      };
      rec.onerror = () => setActiveField(null);
      rec.onend   = () => setActiveField(null);
      rec.start();
      setActiveField(fieldKey);
    },
    [language, unsupportedMessage],
  );

  return { activeField, startFor };
}

// ── Text-to-speech hook ───────────────────────────────────────────────────
// Uses the AI /parent/speak endpoint (Google Cloud TTS) instead of browser
// SpeechSynthesis. Preserves the same external interface as the old hook so
// all call sites (notices, remarks, communication) require no changes.
//
// `speaking`    – key of the item currently loading or playing (or null)
// `fallbackLang` – always null; AI TTS has no fallback concept
// Toggle behaviour: clicking speak on the same key stops playback.
// Race-condition safe: a ref tracks the expected key so stale API responses
// from a superseded call are discarded.

export function useTTS() {
  const [speaking, setSpeaking] = useState<string | null>(null);
  const audioRef  = useRef<HTMLAudioElement | null>(null);
  const urlRef    = useRef<string | null>(null);
  const keyRef    = useRef<string | null>(null);

  const cleanup = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  const stop = useCallback(() => {
    keyRef.current = null;
    cleanup();
    setSpeaking(null);
  }, [cleanup]);

  useEffect(() => () => { cleanup(); }, [cleanup]);

  const speak = useCallback(async (text: string, lang: string, key: string) => {
    // Toggle off if this key is already loading or playing
    if (keyRef.current === key) { stop(); return; }

    cleanup();
    keyRef.current = key;
    setSpeaking(key); // optimistic — button shows pulsing blue during load and play

    const result = await speakWithAI({ text, targetLang: lang });

    // Discard if stop() was called or a different speak() started while loading
    if (keyRef.current !== key) return;

    if (!result.success) {
      keyRef.current = null;
      setSpeaking(null);
      return;
    }

    try {
      const binary = atob(result.data);
      const bytes  = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'audio/mpeg' });
      const url  = URL.createObjectURL(blob);
      urlRef.current  = url;

      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => { keyRef.current = null; setSpeaking(null); cleanup(); };
      audio.onerror = () => { keyRef.current = null; setSpeaking(null); cleanup(); };
      await audio.play();
    } catch {
      keyRef.current = null;
      setSpeaking(null);
      cleanup();
    }
  }, [stop, cleanup]);

  return { speaking, speak, stop, fallbackLang: null as string | null };
}
