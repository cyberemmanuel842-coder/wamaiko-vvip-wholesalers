import type { Category } from '@/lib/types';

const APPAREL = [
  ['XS', '82–86', '66–70', '88–92'],
  ['S', '87–92', '71–76', '93–97'],
  ['M', '93–100', '77–84', '98–104'],
  ['L', '101–108', '85–92', '105–111'],
  ['XL', '109–116', '93–100', '112–118'],
  ['XXL', '117–124', '101–108', '119–125'],
];
const SHOES = [
  ['38', '5', '24.0'],
  ['39', '6', '24.6'],
  ['40', '6.5', '25.3'],
  ['41', '7.5', '26.0'],
  ['42', '8', '26.6'],
  ['43', '9', '27.3'],
  ['44', '10', '28.0'],
  ['45', '11', '28.6'],
];

export function SizeGuide({ category }: { category: Category }) {
  if (category === 'accessories') {
    return <p className="text-sm text-brand-600">Accessories are one size unless stated. Belts adjust across the range shown in the fit note.</p>;
  }
  const shoes = category === 'shoes';
  const head = shoes ? ['EU', 'UK', 'Foot length (cm)'] : ['Size', 'Chest (cm)', 'Waist (cm)', 'Hips (cm)'];
  const rows = shoes ? SHOES : APPAREL;
  return (
    <div>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-brand-100 text-brand-500">
            {head.map((h) => (
              <th key={h} className="py-2 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-brand-50">
              {r.map((c, i) => (
                <td key={i} className={i === 0 ? 'py-2 font-semibold' : 'py-2 text-brand-700'}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-brand-500">
        {shoes ? 'Between sizes? Go half a size up.' : 'Measure around the fullest part of your chest and hips, and your natural waist. Between sizes? Size up for a relaxed fit.'}
      </p>
    </div>
  );
}
