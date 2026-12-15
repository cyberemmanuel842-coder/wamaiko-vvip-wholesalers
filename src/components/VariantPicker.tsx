'use client';

import clsx from 'clsx';
import { sortSizes } from '@/lib/catalog';
import type { Variant } from '@/lib/types';

/**
 * Colour + size selector. Sizes that are out of stock in the chosen colour
 * are shown struck-through but still selectable (to request a restock alert).
 */
export function VariantPicker({
  variants,
  color,
  size,
  onColor,
  onSize,
  compact,
}: {
  variants: Variant[];
  color: string | null;
  size: string | null;
  onColor: (c: string) => void;
  onSize: (s: string) => void;
  compact?: boolean;
}) {
  const colors = Array.from(new Set(variants.map((v) => v.color)));
  const sizes = sortSizes(Array.from(new Set(variants.filter((v) => !color || v.color === color).map((v) => v.size))));
  const stockOf = (s: string) => variants.find((v) => v.size === s && v.color === color)?.stock_quantity ?? 0;

  return (
    <div className={compact ? 'space-y-2' : 'space-y-4'}>
      {colors.length > 1 && (
        <div>
          {!compact && (
            <p className="mb-2 text-sm">
              Colour: <span className="font-semibold">{color}</span>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {colors.map((c) => (
              <button key={c} type="button" onClick={() => onColor(c)} className={clsx('chip', compact && 'px-2.5 py-1 text-xs', color === c && 'chip-active')}>
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        {!compact && <p className="mb-2 text-sm">Size{size ? <>: <span className="font-semibold">{size}</span></> : ''}</p>}
        <div className="flex flex-wrap gap-2">
          {sizes.map((s) => {
            const stock = stockOf(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => onSize(s)}
                aria-label={`${s}${stock === 0 ? ' (sold out)' : ''}`}
                className={clsx(
                  'relative min-w-12 rounded-xl border px-3 text-sm font-medium transition',
                  compact ? 'py-1.5 text-xs' : 'py-2.5',
                  size === s ? 'border-brand-900 bg-brand-900 text-white' : 'border-brand-200 bg-white',
                  stock === 0 && 'text-brand-300 line-through decoration-brand-300',
                  stock === 0 && size === s && 'bg-brand-400 text-white',
                )}
              >
                {s}
                {stock > 0 && stock <= 2 && !compact && (
                  <span className="absolute -right-1 -top-2 rounded-full bg-accent-500 px-1.5 text-[9px] font-bold text-white no-underline">
                    {stock} left
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
