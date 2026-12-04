'use client';

import Image from 'next/image';
import { useEffect } from 'react';

import { rupees } from '@/lib/admin/billing';

/**
 * The shop's Google Pay QR, exactly as Google Pay issued it.
 *
 * A static image on purpose: it is the code the owner's phone generated, so it
 * pays the right account in every UPI app. It carries no amount — the guest
 * types it — which is why the amount sits above it in the largest type on the
 * screen, where the guest reads it while their app is open.
 */
export const UPI_QR_SRC = '/pay/upi-qr.png';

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

type OverlayProps = {
  /** The bill, when there is one. Null shows the code alone. */
  amount: number | null;
  /** A line under the amount, e.g. the bay name. */
  label?: string;
  onClose: () => void;
};

/**
 * Full-screen QR to turn towards the guest.
 *
 * White and nothing else: a phone camera locks onto a QR fastest on a bright,
 * flat ground, and the dark console around it makes cameras hunt. Closing is
 * one tap anywhere on the close bar, or Escape on a counter keyboard.
 */
export function UpiQrOverlay({ amount, label, onClose }: OverlayProps) {
  return (
    <QrOverlay ariaLabel="Pay by UPI" onClose={onClose} image={<UpiQrImage priority />}>
      {amount !== null && (
        <div className="text-center">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.18em] text-[#5b6472]">Amount to pay</p>
          <p className="font-display text-[3.4rem] font-semibold leading-none tabular-nums">{rupees(amount)}</p>
          {label && <p className="mt-1 text-[0.95rem] text-[#5b6472]">{label}</p>}
        </div>
      )}
    </QrOverlay>
  );
}

/** The QR for lvlupzone.in/review, generated for that URL (public/pay/review-qr.png). */
export const REVIEW_QR_SRC = '/pay/review-qr.png';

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

export function ReviewQrOverlay({ onClose }: { onClose: () => void }) {
  return (
    <QrOverlay ariaLabel="Review us on Google" onClose={onClose} image={<ReviewQrImage priority />}>
      <div className="text-center">
        <p className="font-display text-[2rem] font-semibold uppercase leading-none">Enjoyed it?</p>
        <p className="mt-2 text-[1rem] text-[#5b6472]">Scan to leave us a Google review</p>
      </div>
    </QrOverlay>
  );
}

type QrOverlayProps = {
  ariaLabel: string;
  image: React.ReactNode;
  children?: React.ReactNode;
  onClose: () => void;
};

function QrOverlay({ ariaLabel, image, children, onClose }: QrOverlayProps) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    // the page under it must not scroll while the guest is scanning
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      className="fixed inset-0 z-50 flex flex-col bg-[#f1f4fb] text-[#1b1f27]"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
    >
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-4 py-4">
        {children}
        {/* capped by height as well as width so the whole code fits a landscape tablet */}
        <div className="w-full max-w-[26rem]" style={{ maxWidth: 'min(26rem, calc((100dvh - 14rem) * 0.72))' }}>
          {image}
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="min-h-14 w-full border-t border-[#d5dbe6] bg-white font-mono text-[0.85rem] uppercase tracking-[0.14em] text-[#1b1f27]"
      >
        Done
      </button>
    </div>
  );
}
