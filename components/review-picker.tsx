'use client';

import { useEffect, useState } from 'react';

/**
 * Starting points for a guest's own review.
 *
 * Assembled from small pools and shuffled per visit rather than offered as a
 * fixed list, for two reasons: Google filters out reviews whose text matches
 * other reviews word for word, and a guest is likelier to make a line their own
 * when it does not read like a form letter. Every phrase is something true of
 * the room — PS5s, big screens, bean bags, per-bay pricing — so a guest is
 * never handed a claim they cannot stand behind.
 */
const OPENERS = [
  'Had a great time at LVL UP.',
  'Really fun evening at LVL UP.',
  'Went to LVL UP with friends and loved it.',
  'Good place to play PS5 in Nadiad.',
  'Tried LVL UP for the first time today.',
];
const MIDDLES = [
  'The PS5 setup and the big screen made every match feel intense.',
  'Bean bags, big screen, four controllers, everyone got to play.',
  'Controllers were clean and everything was ready when we sat down.',
  'Plenty of games to pick from and the staff helped us get started.',
  'One price for the whole bay, so it worked out cheap for our group.',
];
const CLOSERS = [
  'Will definitely come back.',
  'Coming back next weekend.',
  'Recommended for anyone who likes gaming.',
  'Perfect for a hangout with friends.',
  'Worth it.',
];

const shuffle = <T,>(items: T[]) => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

function draft(count: number) {
  const [o, m, c] = [shuffle(OPENERS), shuffle(MIDDLES), shuffle(CLOSERS)];
  return Array.from({ length: count }, (_, i) => `${o[i]} ${m[i]} ${c[i]}`);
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

export function ReviewPicker({ reviewUrl }: { reviewUrl: string }) {
  // drawn after mount: a server-rendered shuffle would differ from the client's and fail hydration
  const [options, setOptions] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    const first = draft(3);
    setOptions(first);
    setText(first[0]);
  }, []);

  const go = async () => {
    const ok = text.trim() === '' ? true : await copy(text.trim());
    setStatus(ok ? 'copied' : 'failed');
    // a beat to read "Copied", then Google; a failed copy stays so the text can be copied by hand
    if (ok) window.setTimeout(() => window.location.assign(reviewUrl), 700);
  };

  return (
    <div className="mt-6 grid gap-4">
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-mono text-[0.68rem] uppercase tracking-[0.16em] text-dimmer">
          Start from
        </legend>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={text === option}
            onClick={() => setText(option)}
            className={`border px-3 py-3 text-left text-[0.92rem] leading-snug transition-colors ${
              text === option ? 'border-accent bg-accent/10 text-paper' : 'border-edge bg-surface text-dim hover:border-edge-hi'
            }`}
          >
            {option}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            const next = draft(3);
            setOptions(next);
            setText(next[0]);
          }}
          className="min-h-11 justify-self-start font-mono text-[0.72rem] uppercase tracking-[0.14em] text-dim transition-colors hover:text-paper"
        >
          Show other lines
        </button>
      </fieldset>

      <label className="grid gap-1">
        <span className="font-mono text-[0.68rem] uppercase tracking-[0.16em] text-dimmer">
          Your review <span className="normal-case tracking-normal">(edit it, it&apos;s yours)</span>
        </span>
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setStatus('idle');
          }}
          rows={5}
          className="border border-edge-hi bg-surface px-3 py-2 text-[1rem] leading-relaxed text-paper"
        />
      </label>

      <button
        type="button"
        onClick={go}
        className="min-h-13 border border-accent bg-accent px-4 py-3 font-mono text-[0.85rem] font-semibold uppercase tracking-[0.14em] text-room transition-opacity hover:opacity-90"
      >
        {status === 'copied' ? 'Copied, opening Google…' : 'Copy & open Google'}
      </button>
      {status === 'failed' && (
        <p role="alert" className="text-[0.85rem] text-alarm">
          Couldn&apos;t copy automatically. Press and hold the text above to copy it, then{' '}
          <a href={reviewUrl} className="underline">
            open Google
          </a>
          .
        </p>
      )}

      <ol className="grid gap-1 border-t border-edge pt-4 text-[0.85rem] text-dim">
        <li>1. On Google, tap the stars you want to give.</li>
        <li>2. Press and hold the text box, tap Paste.</li>
        <li>3. Tap Post.</li>
      </ol>
      <a href={reviewUrl} className="text-[0.85rem] text-dim underline underline-offset-4 hover:text-paper">
        Rather write your own? Go straight to Google
      </a>
    </div>
  );
}
