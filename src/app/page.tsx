import { AssetExtractor } from "@/components/AssetExtractor";
import { AI_ASSIST_ENABLED } from "@/lib/ai/suggest-mapping";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Asset Extractor</h1>
        <p className="text-sm text-slate-600">
          Drop in any spreadsheet of laptops, desktops and servers. The app finds the table, works out what each column
          means, pulls the specs out of free text and shows what it is unsure about.{" "}
          {AI_ASSIST_ENABLED
            ? "Files stay in your browser; Ask AI sends only the sample values you approve."
            : "Files never leave your browser."}
        </p>
      </header>
      <AssetExtractor />
    </main>
  );
}
