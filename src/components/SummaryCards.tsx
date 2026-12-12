import type { Asset } from "@/lib/extract/types";

function countBy(assets: Asset[], key: (asset: Asset) => string): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const asset of assets) counts.set(key(asset), (counts.get(key(asset)) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function Card({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: Array<[string, number]> }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="mb-2 text-xs text-slate-500">{title}</p>
      <ul className="flex flex-wrap gap-1.5 text-xs">
        {rows.map(([name, count]) => (
          <li key={name} className="rounded-full bg-slate-100 px-2 py-0.5">
            {name} <span className="font-semibold tabular-nums">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SummaryCards({ assets }: { assets: Asset[] }) {
  const computers = assets.filter((asset) => asset.isComputer === true).length;
  const notComputers = assets.filter((asset) => asset.isComputer === false).length;
  const needsReview = assets.filter((asset) =>
    asset.warnings.some((warning) => warning.code !== "not-a-computer"),
  ).length;
  const computerAssets = assets.filter((asset) => asset.isComputer !== false);

  return (
    <section aria-label="Fleet summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Card label="Rows extracted" value={assets.length} />
      <Card label="Computers" value={computers} hint={`${assets.length - computers - notComputers} unclear`} />
      <Card label="Not computers" value={notComputers} hint="monitors, peripherals…" />
      <Card label="Need a second look" value={needsReview} hint="duplicates, missing serials, low confidence" />
      <div className="sm:col-span-2">
        <Breakdown title="By type" rows={countBy(computerAssets, (asset) => asset.assetType?.value ?? "unknown")} />
      </div>
      <div className="sm:col-span-2">
        <Breakdown title="By manufacturer" rows={countBy(computerAssets, (asset) => asset.manufacturer?.value ?? "unknown")} />
      </div>
    </section>
  );
}
