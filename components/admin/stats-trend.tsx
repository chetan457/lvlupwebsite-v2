'use client';

import { useEffect, useRef, useState } from 'react';

import { rupees } from '@/lib/admin/billing';
import { PAY_SERIES as SERIES, type TrendPoint } from '@/lib/admin/stats';

/**
 * Money per day (or week, or month), stacked by how it was paid, with the
 * previous period as a thin line behind.
 *
 * Colours are validated for the console's dark surface (dataviz validator,
 * all checks pass): UPI blue, cash aqua, pending amber. Stack order is fixed,
 * bottom up, so a filter never repaints a series. Tap or hover a bar to read
 * it; the readout sits above the plot rather than under a thumb.
 */
const PREVIOUS = '#7d8590';

const H = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 48 };

function niceMax(value: number): number {
  if (value <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(value));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * step >= value) return m * step;
  return 10 * step;
}

const compact = (n: number) => (n >= 100_000 ? `₹${(n / 100_000).toFixed(n >= 1_000_000 ? 0 : 1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : `₹${n}`);

export function StatsTrend({ points, compare }: { points: TrendPoint[]; compare: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const totals = points.map((p) => p.upi + p.cash + p.pending);
  const max = niceMax(Math.max(...totals, ...points.map((p) => p.previous ?? 0), 0));
  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(points.length, 1);
  const barW = Math.max(2, Math.min(36, slot * 0.68));
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const x = (i: number) => PAD.left + slot * i + slot / 2;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  // a label every few bars so they never collide
  const every = Math.max(1, Math.ceil(points.length / Math.floor(plotW / 54)));

  const shown = picked ?? (points.length ? points.length - 1 : null);
  const current = shown !== null ? points[shown] : null;
  const showPrev = compare && points.some((p) => p.previous !== null);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      {/* readout: the picked bar, or the latest one */}
      <div className="flex min-h-[3.25rem] flex-wrap items-end justify-between gap-x-4 gap-y-1" aria-live="polite">
        {current && (
          <>
            <div>
              <p className="eyebrow text-dimmer">{current.title}</p>
              <p className="font-mono text-2xl tabular-nums text-paper">{rupees(current.upi + current.cash)}</p>
            </div>
            <p className="font-mono text-[0.8rem] tabular-nums text-dim">
              UPI {rupees(current.upi)} · Cash {rupees(current.cash)}
              {current.pending ? ` · Pending ${rupees(current.pending)}` : ''} · {current.sessions} sessions
              {showPrev && current.previous !== null ? ` · before ${rupees(current.previous)}` : ''}
            </p>
          </>
        )}
      </div>

      <div ref={box} className="w-full">
        <svg
          width={width}
          height={H}
          role="img"
          aria-label="Revenue over time, stacked by payment method"
          className="block select-none"
          onMouseLeave={() => setPicked(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="#1a2029" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-dimmer font-mono text-[10px]">
                {compact(t)}
              </text>
            </g>
          ))}

          {points.map((p, i) => {
            let base = 0;
            const cx = x(i);
            const segments = SERIES.map((s) => {
              const v = p[s.id];
              const seg = { s, y0: base, y1: base + v };
              base += v;
              return seg;
            }).filter((seg) => seg.y1 > seg.y0);
            const dim = shown !== null && picked !== null && i !== shown;
            return (
              <g key={p.key} opacity={dim ? 0.45 : 1}>
                {segments.map((seg, k) => {
                  const top = y(seg.y1);
                  const bottom = y(seg.y0);
                  // 2px surface gap between stacked fills; only the top segment gets rounded ends
                  const h = Math.max(0, bottom - top - (k > 0 ? 2 : 0));
                  const isTop = k === segments.length - 1;
                  const r = isTop ? Math.min(4, barW / 2, h) : 0;
                  return (
                    <path
                      key={seg.s.id}
                      fill={seg.s.color}
                      d={`M${cx - barW / 2},${top + h} V${top + r} Q${cx - barW / 2},${top} ${cx - barW / 2 + r},${top} H${cx + barW / 2 - r} Q${cx + barW / 2},${top} ${cx + barW / 2},${top + r} V${top + h} Z`}
                    />
                  );
                })}
                {i % every === 0 && (
                  <text x={cx} y={H - 8} textAnchor="middle" className="fill-dimmer font-mono text-[10px]">
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}

          {showPrev && (
            <polyline
              fill="none"
              stroke={PREVIOUS}
              strokeWidth={2}
              strokeDasharray="4 4"
              strokeLinejoin="round"
              points={points.map((p, i) => `${x(i)},${y(p.previous ?? 0)}`).join(' ')}
            />
          )}

          {/* hit targets: the whole column, wider than the bar */}
          {points.map((p, i) => (
            <rect
              key={`hit-${p.key}`}
              x={PAD.left + slot * i}
              y={PAD.top}
              width={slot}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setPicked(i)}
              onClick={() => setPicked(i)}
            >
              <title>{`${p.title}: ${rupees(p.upi + p.cash)}`}</title>
            </rect>
          ))}
        </svg>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-dim" aria-label="Legend">
        {SERIES.map((s) => (
          <li key={s.id} className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
            {s.label}
          </li>
        ))}
        {showPrev && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: PREVIOUS }} />
            Previous period (money in)
          </li>
        )}
      </ul>

      <details className="text-[0.85rem] text-dim">
        <summary className="cursor-pointer select-none text-dimmer hover:text-paper">Show as table</summary>
        <div className="mt-2 max-h-80 overflow-auto">
          <table className="w-full font-mono text-[0.8rem] tabular-nums">
            <thead className="text-dimmer">
              <tr>
                <th className="py-1 text-left font-normal">Period</th>
                <th className="py-1 text-right font-normal">UPI</th>
                <th className="py-1 text-right font-normal">Cash</th>
                <th className="py-1 text-right font-normal">Pending</th>
                <th className="py-1 text-right font-normal">Sessions</th>
                {showPrev && <th className="py-1 text-right font-normal">Before</th>}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.key} className="border-t border-edge">
                  <td className="py-1">{p.title}</td>
                  <td className="py-1 text-right">{rupees(p.upi)}</td>
                  <td className="py-1 text-right">{rupees(p.cash)}</td>
                  <td className="py-1 text-right">{rupees(p.pending)}</td>
                  <td className="py-1 text-right">{p.sessions}</td>
                  {showPrev && <td className="py-1 text-right">{rupees(p.previous ?? 0)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
