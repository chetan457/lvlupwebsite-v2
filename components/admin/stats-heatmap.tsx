'use client';

import { useState } from 'react';

import { WEEKDAYS, type Heatmap } from '@/lib/admin/stats';

/**
 * Weekday × hour, shaded by how many bays were busy on average.
 *
 * One hue (the UPI blue), more ink for more play: a sequential scale, so dark
 * cells are quiet and bright ones are rushes. Tap a cell to read it; the
 * readout sits above the grid, out from under the thumb.
 */
const HUE = '57, 135, 229';

const hourLabel = (h: number) => (h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`);
const hourRange = (h: number) => `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`;

export function StatsHeatmap({ data }: { data: Heatmap }) {
  const [picked, setPicked] = useState<{ w: number; c: number } | null>(null);
  const { hours, cells, max, bays } = data;

  // the busiest cell, as the default readout
  let peak = { w: 0, c: 0 };
  cells.forEach((row, w) => row.forEach((v, c) => v > cells[peak.w][peak.c] && (peak = { w, c })));
  const shown = picked ?? peak;
  const value = cells[shown.w]?.[shown.c] ?? 0;
  const alpha = (v: number) => (max > 0 ? 0.06 + 0.94 * (v / max) : 0.06);

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div className="min-h-[3.25rem]" aria-live="polite">
        <p className="eyebrow text-dimmer">
          {picked ? '' : 'Busiest · '}
          {WEEKDAYS[shown.w]} {hourRange(hours[shown.c])}
        </p>
        <p className="font-mono text-2xl tabular-nums text-paper">
          {value.toFixed(1)} <span className="text-[0.9rem] text-dim">of {bays} bays busy on average</span>
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[20rem] table-fixed border-separate border-spacing-[2px]" aria-label="Average bays busy by weekday and hour">
          <thead>
            <tr>
              <th className="w-9" />
              {hours.map((h, c) => (
                <th key={h} scope="col" className="pb-1 text-center font-mono text-[10px] font-normal text-dimmer">
                  {c % 2 === 0 ? hourLabel(h) : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cells.map((row, w) => (
              <tr key={WEEKDAYS[w]}>
                <th scope="row" className="pr-1 text-left font-mono text-[11px] font-normal text-dim">
                  {WEEKDAYS[w]}
                </th>
                {row.map((v, c) => {
                  const on = shown.w === w && shown.c === c;
                  return (
                    <td key={hours[c]} className="p-0">
                      <button
                        type="button"
                        onClick={() => setPicked({ w, c })}
                        onMouseEnter={() => setPicked({ w, c })}
                        aria-label={`${WEEKDAYS[w]} ${hourRange(hours[c])}: ${v.toFixed(1)} bays busy`}
                        className={`block h-7 w-full rounded-[4px] ${on ? 'ring-2 ring-inset ring-paper' : ''}`}
                        style={{ background: `rgba(${HUE}, ${alpha(v)})` }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2 text-[0.78rem] text-dim">
        <span>quiet</span>
        <span
          aria-hidden
          className="h-2.5 w-32 rounded-full"
          style={{ background: `linear-gradient(to right, rgba(${HUE},0.06), rgba(${HUE},1))` }}
        />
        <span>
          busy <span className="font-mono text-dimmer">({max.toFixed(1)} bays at peak)</span>
        </span>
      </div>
    </div>
  );
}
