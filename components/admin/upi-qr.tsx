'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

import { rupees } from '@/lib/admin/billing';

/**
 * The shop's Google Pay QR, exactly as Google Pay issued it.
 *
 * A static image on purpose: it is the code the owner's phone generated, so it
 * pays the right account in every UPI app. It carries no amount — the guest
 * types it — which is why the amount sits above it in the largest type on the
 * sheet, where the guest reads it while their app is open.
 */
export const UPI_QR_SRC = '/pay/upi-qr.png';
/** The QR for lvlupzone.in/review, generated for that URL. */
export const REVIEW_QR_SRC = '/pay/review-qr.png';

export function UpiQrImage({ priority = false }: { priority?: boolean }) {
  return (
    <Image
      src={UPI_QR_SRC}
      alt="LVL UP UPI QR code. Scan with any UPI app to pay."
      width={1152}
      height={1600}
      priority={priority}
      className="h-auto w-full"
    />
  );
}

export function ReviewQrImage({ priority = false }: { priority?: boolean }) {
  return (
    <Image
      src={REVIEW_QR_SRC}
      alt="QR code for leaving LVL UP a Google review"
      width={888}
      height={888}
      priority={priority}
      className="h-auto w-full [image-rendering:pixelated]"
    />
  );
}

export type QrKind = 'pay' | 'review';

type SheetProps = {
  initial: QrKind;
  /** The bill, when there is one. Null shows the pay code alone. */
  amount?: number | null;
  /** A line under the amount, e.g. the bay name. */
  label?: string;
  onClose: () => void;
};

/**
 * The QR sheet: the whole screen, turned towards the guest.
 *
 * Takes the device fullscreen where the browser allows it (Android, desktop,
 * iPad; an iPhone keeps its bars but the sheet still covers the page) and
 * holds the screen awake, because a tablet dimming mid-scan is the commonest
 * way a scan fails. The code sits on a white card: cameras lock onto a QR
 * fastest on a bright flat ground. Pay and Review are one tap apart, so the
 * review code follows the payment without closing anything.
 */
export function QrSheet({ initial, amount = null, label, onClose }: SheetProps) {
  const [kind, setKind] = useState<QrKind>(initial);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // still inside the tap that opened the sheet, so the browser allows both
    const root = document.documentElement;
    const wentFull = !document.fullscreenElement && typeof root.requestFullscreen === 'function';
    if (wentFull) root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    let lock: WakeLockSentinel | null = null;
    navigator.wakeLock
      ?.request('screen')
      .then((sentinel) => {
        lock = sentinel;
      })
      .catch(() => {});

    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (wentFull && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      lock?.release().catch(() => {});
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={kind === 'pay' ? 'Pay by UPI' : 'Review us on Google'}
      className="fixed inset-0 z-50 flex flex-col bg-[#07080c] text-paper"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        background:
          kind === 'pay'
            ? 'radial-gradient(70% 50% at 50% 0%, rgba(0,168,255,0.22), transparent 70%), #07080c'
            : 'radial-gradient(70% 50% at 50% 0%, rgba(168,85,247,0.24), transparent 70%), #07080c',
      }}
    >
      {/* top bar: switch + close */}
      <div className="flex items-center justify-between gap-3 px-3 py-3">
        <div role="tablist" aria-label="QR code" className="flex rounded-full border border-white/10 bg-white/5 p-1">
          {(
            [
              { id: 'pay', label: '💳 Pay' },
              { id: 'review', label: '⭐ Review' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={kind === tab.id}
              onClick={() => setKind(tab.id)}
              className={`min-h-10 rounded-full px-4 text-[0.9rem] font-semibold transition-all ${
                kind === tab.id ? 'bg-paper text-room' : 'text-paper/70 hover:text-paper'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="grid size-11 place-items-center rounded-full border border-white/10 bg-white/5 text-[1.3rem] leading-none text-paper transition-colors hover:bg-white/10"
        >
          ×
        </button>
      </div>

      {/* the code */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto px-4 pb-4">
        {kind === 'pay' ? (
          <div key="pay" className="rise flex w-full flex-col items-center gap-4">
            {amount !== null && (
              <div className="text-center">
                <p className="font-mono text-[0.72rem] uppercase tracking-[0.2em] text-dim">Amount to pay</p>
                <p className="font-display text-[clamp(3rem,12vw,5rem)] font-semibold leading-none tabular-nums">
                  {rupees(amount)}
                </p>
                {label && <p className="mt-1 text-[0.95rem] text-dim">{label}</p>}
              </div>
            )}
            <div
              className="w-full overflow-hidden rounded-3xl bg-[#f1f4fb] shadow-[0_30px_80px_-30px_rgba(0,168,255,0.6)]"
              style={{ maxWidth: `min(28rem, calc((100dvh - ${amount !== null ? 19 : 12}rem) * 0.72))` }}
            >
              <UpiQrImage priority />
            </div>
          </div>
        ) : (
          <div key="review" className="rise flex w-full flex-col items-center gap-4">
            <div className="text-center">
              <p className="font-display text-[clamp(2rem,8vw,3rem)] font-semibold leading-none">
                enjoyed it?{' '}
                <span className="bg-gradient-to-r from-accent to-[#c084fc] bg-clip-text text-transparent">
                  rate the vibe
                </span>{' '}
                ✨
              </p>
              <p className="mt-2 text-[1rem] text-dim">scan → pick a line → post on Google. 20 seconds.</p>
            </div>
            <div
              className="w-full rounded-3xl bg-white p-4 shadow-[0_30px_80px_-30px_rgba(168,85,247,0.7)]"
              style={{ maxWidth: 'min(24rem, calc(100dvh - 19rem))' }}
            >
              <ReviewQrImage priority />
            </div>
          </div>
        )}
      </div>

      <div className="px-4 pb-4">
        <button
          type="button"
          onClick={onClose}
          className="min-h-14 w-full rounded-2xl border border-white/10 bg-white/5 font-mono text-[0.85rem] uppercase tracking-[0.14em] text-paper transition-colors hover:bg-white/10"
        >
          Done
        </button>
      </div>
    </div>
  );
}

/** Two buttons that open the sheet. Used in the Floor header and the Pay tab. */
export function QrLauncher({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const [open, setOpen] = useState<QrKind | null>(null);
  const base =
    size === 'lg'
      ? 'min-h-24 flex-col gap-1 rounded-2xl text-[1rem]'
      : 'min-h-11 gap-1.5 rounded-full px-4 text-[0.85rem]';

  return (
    <>
      <div className={size === 'lg' ? 'grid grid-cols-2 gap-3' : 'flex gap-2'}>
        <button
          type="button"
          onClick={() => setOpen('pay')}
          className={`inline-flex items-center justify-center border border-accent/50 bg-accent/10 font-semibold text-paper transition-all hover:bg-accent/20 active:scale-95 ${base}`}
        >
          <span aria-hidden className={size === 'lg' ? 'text-[1.6rem]' : ''}>💳</span> UPI QR
        </button>
        <button
          type="button"
          onClick={() => setOpen('review')}
          className={`inline-flex items-center justify-center border border-[#a855f7]/50 bg-[#a855f7]/10 font-semibold text-paper transition-all hover:bg-[#a855f7]/20 active:scale-95 ${base}`}
        >
          <span aria-hidden className={size === 'lg' ? 'text-[1.6rem]' : ''}>⭐</span> Review QR
        </button>
      </div>
      {open && <QrSheet initial={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** The sheet opened from a bay's bill: Pay first, with the amount. */
export function UpiQrOverlay({
  amount,
  label,
  onClose,
}: {
  amount: number | null;
  label?: string;
  onClose: () => void;
}) {
  return <QrSheet initial="pay" amount={amount} label={label} onClose={onClose} />;
}
