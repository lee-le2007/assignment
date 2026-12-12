import { LOW_CONFIDENCE } from "@/lib/extract/quality";

export function confidenceTone(value: number): "low" | "medium" | "high" {
  if (value < LOW_CONFIDENCE) return "low";
  return value < 0.85 ? "medium" : "high";
}

const TONE_CLASSES = {
  low: "bg-amber-100 text-amber-900",
  medium: "bg-sky-100 text-sky-900",
  high: "bg-emerald-100 text-emerald-900",
} as const;

export function ConfidenceBadge({ value }: { value: number }) {
  return (
    <span className={`rounded px-1.5 py-0.5 tabular-nums ${TONE_CLASSES[confidenceTone(value)]}`}>
      {Math.round(value * 100)}%
    </span>
  );
}
