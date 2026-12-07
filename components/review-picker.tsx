'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import type { ReviewLine, ReviewTag } from '@/content/review-lines';

type Props = {
  lines: ReviewLine[];
  tags: { id: ReviewTag; label: string }[];
  /** Google's web "write a review" box: desktops. */
  reviewUrl: string;
  /** The listing's Maps page on its reviews tab: phones open it in the Maps app. */
  appUrl: string;
};

const TAG_EMOJI: Record<ReviewTag | 'all', string> = {
  all: '✨',
  short: '⚡',
  squad: '👾',
  hype: '🔥',
  chill: '😌',
  duo: '💞',
  first: '🆕',
};

const PICKS = 3;

/**
 * How long the paste hint stays up before Google opens on its own (desktop
 * only: a phone hands a link to the Maps app only from a tap, so there the
 * guest taps "open Google Maps" instead).
 */
const HINT_MS = 4500;

type Platform = 'ios' | 'android' | 'other';
function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac; a touch screen gives it away
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

/**
 * Where the button goes. Android gets an intent that names the Maps app, so it
 * opens there even when links default to a browser, with the web page as the
 * fallback; an iPhone opens the same link in Google Maps when it is installed
 * (a universal link) and in Safari when not.
 */
function targetFor(platform: Platform, reviewUrl: string, appUrl: string) {
  if (platform === 'other') return reviewUrl;
  if (platform === 'ios') return appUrl;
  const rest = appUrl.replace(/^https:\/\//, '');
  return `intent://${rest}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${encodeURIComponent(appUrl)};end`;
}

/** The paste step in the words the guest's own phone will show them. */
const PASTE_STEP: Record<Platform, { icon: string; text: string }[]> = {
  ios: [
    { icon: '⭐', text: 'tap your stars under Rate and review' },
    { icon: '👆', text: 'tap the review box' },
    { icon: '📋', text: 'tap Paste on the bubble (tap Allow Paste if iPhone asks)' },
    { icon: '🚀', text: 'tap Post' },
  ],
  android: [
    { icon: '⭐', text: 'tap your stars under Rate and review' },
    { icon: '👆', text: 'tap the review box' },
    { icon: '📋', text: 'tap your review in the strip above the keyboard (or hold the box → Paste)' },
    { icon: '🚀', text: 'tap Post' },
  ],
  other: [
    { icon: '⭐', text: 'click your stars' },
    { icon: '👆', text: 'click the review box' },
    { icon: '📋', text: 'paste (Ctrl/⌘ + V)' },
    { icon: '🚀', text: 'click Post' },
  ],
};

/** A fresh three, preferring lines this visitor has not been shown yet. */
function drawFrom(pool: ReviewLine[], seen: Set<string>): ReviewLine[] {
  let fresh = pool.filter((line) => !seen.has(line.text));
  if (fresh.length < PICKS) {
    // the whole pool has been seen: start over rather than run dry
    pool.forEach((line) => seen.delete(line.text));
    fresh = pool;
  }
  const out = [...fresh];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  const picked = out.slice(0, PICKS);
  picked.forEach((line) => seen.add(line.text));
  return picked;
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // older in-app browsers (Instagram, some UPI apps) block the async API
    const box = document.createElement('textarea');
    box.value = text;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

/**
 * Pick a vibe, tweak it, post it.
 *
 * Three random starting lines from a library of 200+, filterable by mood and
 * reshuffled without repeats. Whatever is chosen lands in an editable box: the
 * review is the guest's, the line is only a start. Google's form cannot be
 * prefilled, so the last step copies the text and opens Google's own review box
 * for the guest to pick stars, paste and post.
 */
export function ReviewPicker({ lines, tags, reviewUrl, appUrl }: Props) {
  const [tag, setTag] = useState<ReviewTag | 'all'>('all');
  const [options, setOptions] = useState<ReviewLine[]>([]);
  const [round, setRound] = useState(0);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [platform, setPlatform] = useState<Platform>('other');
  const seen = useRef(new Set<string>());
  const box = useRef<HTMLTextAreaElement>(null);

  const pool = useMemo(() => (tag === 'all' ? lines : lines.filter((line) => line.tags.includes(tag))), [lines, tag]);

  const shuffle = (from = pool) => {
    const next = drawFrom(from, seen.current);
    setOptions(next);
    setText(next[0]?.text ?? '');
    setStatus('idle');
    setRound((r) => r + 1);
  };

  // drawn after mount: a server-rendered shuffle would differ from the client's and fail hydration
  useEffect(() => setPlatform(detectPlatform()), []);
  const target = targetFor(platform, reviewUrl, appUrl);
  const onPhone = platform !== 'other';

  // desktop: the hint counts down, then hands over to Google; "open now" skips the wait
  useEffect(() => {
    if (status !== 'copied' || onPhone) return;
    const timer = window.setTimeout(() => window.location.assign(reviewUrl), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [status, reviewUrl, onPhone]);

  useEffect(() => {
    shuffle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pool]);

  const go = async () => {
    const value = text.trim();
    const ok = value === '' ? true : await copy(value);
    // copied: the paste hint takes over and opens Google; a failed copy stays put to copy by hand
    setStatus(ok ? 'copied' : 'failed');
  };

  const edited = text.trim() !== '' && !options.some((o) => o.text === text);

  return (
    <div
      className="relative mx-auto flex w-full max-w-[34rem] flex-col px-4"
      style={{
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.25rem)',
        paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 7.5rem)',
      }}
    >
      <header className="rise">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 font-mono text-[0.68rem] uppercase tracking-[0.18em] text-paper/80 backdrop-blur">
          <span className="size-1.5 rounded-full bg-live shadow-[0_0_10px_2px_rgba(52,211,153,0.7)]" />
          LVLUP · Nadiad
        </span>
        <h1 className="mt-4 font-display text-[2.6rem] font-semibold leading-[0.95] tracking-[-0.01em]">
          rate the{' '}
          <span className="bg-gradient-to-r from-accent via-[#7c8cff] to-[#c084fc] bg-clip-text text-transparent">
            vibe
          </span>{' '}
          ✨
        </h1>
        <p className="mt-3 max-w-[28rem] text-[0.98rem] leading-relaxed text-dim">
          your review helps the next squad find us. pick a line, make it yours, we copy it and open Google.
          takes like 20 seconds 🫶
        </p>
        <ol className="mt-4 flex gap-2 font-mono text-[0.66rem] uppercase tracking-[0.14em] text-dimmer">
          {['pick', 'tweak', 'post'].map((step, i) => (
            <li key={step} className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1">
              <span className="grid size-4 place-items-center rounded-full bg-white/10 text-[0.6rem] text-paper">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </header>

      {/* mood filter */}
      <div
        role="radiogroup"
        aria-label="Mood"
        className="no-scrollbar -mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-1"
      >
        {[{ id: 'all' as const, label: 'All' }, ...tags].map((t) => {
          const on = tag === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setTag(t.id)}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-[0.85rem] font-medium transition-all active:scale-95 ${
                on
                  ? 'border-transparent bg-paper text-room shadow-[0_6px_24px_-8px_rgba(0,168,255,0.8)]'
                  : 'border-white/10 bg-white/5 text-paper/80 hover:border-white/25'
              }`}
            >
              <span aria-hidden className="mr-1">
                {TAG_EMOJI[t.id]}
              </span>
              {t.label}
            </button>
          );
        })}
      </div>

      {/* the three picks */}
      <div role="radiogroup" aria-label="Pick a starting line" className="mt-4 grid gap-2.5">
        {options.map((option, i) => {
          const on = text === option.text;
          return (
            <button
              key={`${round}-${option.text}`}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                setText(option.text);
                setStatus('idle');
              }}
              style={{ '--rise-delay': `${i * 60}ms` } as React.CSSProperties}
              className={`rise group relative rounded-2xl border p-4 pr-11 text-left text-[0.98rem] leading-snug transition-all active:scale-[0.99] ${
                on
                  ? 'border-accent/70 bg-gradient-to-br from-accent/15 to-[#a855f7]/10 text-paper shadow-[0_10px_40px_-18px_rgba(0,168,255,0.9)]'
                  : 'border-white/8 bg-white/[0.04] text-paper/75 hover:border-white/20'
              }`}
            >
              {option.text}
              <span
                aria-hidden
                className={`absolute right-3.5 top-3.5 grid size-5 place-items-center rounded-full border text-[0.7rem] transition-colors ${
                  on ? 'border-accent bg-accent text-room' : 'border-white/20 text-transparent'
                }`}
              >
                ✓
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => shuffle()}
          className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 self-center rounded-full border border-white/10 bg-white/5 px-5 text-[0.9rem] font-medium text-paper transition-all hover:border-white/25 active:scale-95"
        >
          <span aria-hidden className="text-[1.05rem]">🎲</span> shuffle, show me 3 more
        </button>
      </div>

      {/* the guest's own words */}
      <label className="mt-6 grid gap-2">
        <span className="flex items-baseline justify-between">
          <span className="text-[0.95rem] font-semibold">make it yours ✍️</span>
          <span className="font-mono text-[0.66rem] uppercase tracking-[0.14em] text-dimmer">
            {edited ? 'edited ✓' : 'tap to edit'}
          </span>
        </span>
        <textarea
          ref={box}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setStatus('idle');
          }}
          rows={4}
          placeholder="say what you actually thought…"
          className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[1rem] leading-relaxed text-paper placeholder:text-dimmer focus:border-accent/70 focus:outline-none"
        />
        <span className="text-[0.82rem] text-dimmer">
          add your fav moment, who you came with, who won 👀. real details hit different.
        </span>
      </label>

      <div className="mt-5 rounded-2xl border border-white/8 bg-white/[0.03] p-4 text-[0.88rem] text-dim">
        <p className="font-semibold text-paper">on Google:</p>
        <p className="mt-1">
          {PASTE_STEP[platform].map((step) => `${step.icon} ${step.text.split(' (')[0]}`).join(' → ')}
        </p>
      </div>

      <a
        href={target}
        className="mt-4 self-center text-[0.85rem] text-dimmer underline decoration-white/20 underline-offset-4 hover:text-paper"
      >
        nah, I’ll write my own → straight to Google
      </a>

      {status === 'failed' && (
        <p role="alert" className="mt-4 rounded-2xl border border-alarm/40 bg-alarm/10 p-3 text-[0.88rem] text-paper">
          couldn’t copy automatically 😅 long-press the text above, copy it, then{' '}
          <a href={target} className="underline">
            open Google
          </a>
          .
        </p>
      )}

      {status === 'copied' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="paste-hint-title"
          className="fixed inset-0 z-20 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
        >
          <div
            className="rise w-full max-w-[34rem] rounded-t-3xl border border-white/10 bg-[#0d0f15] px-5 pt-5 sm:rounded-3xl"
            style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1.25rem)' }}
          >
            <p id="paste-hint-title" className="font-display text-[1.6rem] font-semibold leading-tight">
              copied ✅ now on Google:
            </p>
            <ol className="mt-4 grid gap-2.5">
              {PASTE_STEP[platform].map((step, i) => (
                <li
                  key={step.text}
                  style={{ '--rise-delay': `${80 + i * 90}ms` } as React.CSSProperties}
                  className="rise flex items-start gap-3 rounded-2xl bg-white/[0.05] px-3.5 py-3 text-[0.98rem] leading-snug"
                >
                  <span aria-hidden className="text-[1.3rem] leading-none">
                    {step.icon}
                  </span>
                  <span>{step.text}</span>
                </li>
              ))}
            </ol>
            {/* desktop: drains over HINT_MS so the guest can see when Google will open */}
            {!onPhone && (
              <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full origin-left rounded-full bg-gradient-to-r from-accent to-[#8b5cf6]"
                  style={{ animation: `hint-drain ${HINT_MS}ms linear forwards` }}
                />
              </div>
            )}
            <div className="mt-4 grid grid-cols-[auto_1fr] gap-2">
              <button
                type="button"
                onClick={() => setStatus('idle')}
                className="min-h-13 rounded-2xl border border-white/10 px-4 text-[0.92rem] text-dim transition-colors hover:text-paper"
              >
                back
              </button>
              <a
                href={target}
                className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-accent to-[#8b5cf6] px-4 text-[1rem] font-semibold text-white"
              >
                {onPhone ? 'open Google Maps' : 'open Google now'} <span aria-hidden>→</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* thumb-reach CTA */}
      <div
        className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#07080c] via-[#07080c]/95 to-transparent px-4 pt-6"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 1rem)' }}
      >
        <button
          type="button"
          onClick={go}
          disabled={status === 'copied'}
          className="mx-auto flex min-h-14 w-full max-w-[34rem] items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-accent to-[#8b5cf6] px-5 text-[1.02rem] font-semibold text-white shadow-[0_14px_40px_-12px_rgba(0,168,255,0.85)] transition-all active:scale-[0.98] disabled:opacity-90"
          aria-live="polite"
        >
          {status === 'copied' ? (
            <>copied ✅ opening Google…</>
          ) : (
            <>
              copy &amp; open Google <span aria-hidden>→</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
