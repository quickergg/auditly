import type { ForecastConfidence, ForecastPoint, PredictionBundle } from "@/lib/predictions/types";

type Props = {
  predictions: PredictionBundle;
};

const CONFIDENCE_BADGE: Record<ForecastConfidence, string> = {
  high:     "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
  moderate: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  low:      "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
};

const CONFIDENCE_LABEL: Record<ForecastConfidence, string> = {
  high:     "High confidence",
  moderate: "Moderate confidence",
  low:      "Low confidence",
};

// Compare 1-decimal stored values directly — do NOT round to integers before comparing.
function directionText(forecast: ForecastPoint): string {
  if (forecast.value > forecast.lastObserved)
    return `↑ from ${forecast.lastObserved}% last observed`;
  if (forecast.value < forecast.lastObserved)
    return `↓ from ${forecast.lastObserved}% last observed`;
  return `→ stable at ${forecast.lastObserved}% last observed`;
}

const CARDS: Array<{ label: string; metricName: string; key: Exclude<keyof PredictionBundle, "activeYears"> }> = [
  { label: "Projected Pass Rate",        metricName: "Pass rate",        key: "passRateForecast" },
  { label: "Projected Average Score",    metricName: "Average score",    key: "avgScoreForecast" },
  { label: "Projected Publication Rate", metricName: "Publication rate", key: "publicationRateForecast" },
];

export function PredictionsPanel({ predictions }: Props) {
  return (
    <div className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-4">
      <h2 className="card-title mb-1">Predictions</h2>
      <p className="text-xs text-slate-500 dark:text-zinc-400 mb-3">
        Forecasts are based on historical pass rate, score, and publication data across academic years. Confidence reflects how many years of data were used.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {CARDS.map(({ label, metricName, key }) => {
          const forecast = predictions[key];
          return (
            <div key={label} className="rounded-md border border-slate-100 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-700/50 p-3">
              <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 mb-2">{label}</p>
              {forecast ? (
                <>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-2xl font-semibold text-slate-900 dark:text-zinc-100">
                      {forecast.value.toFixed(1)}%
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${CONFIDENCE_BADGE[forecast.confidence]}`}
                    >
                      {CONFIDENCE_LABEL[forecast.confidence]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">{directionText(forecast)}</p>
                  <p className="mt-0.5 text-xs text-slate-400 dark:text-zinc-500">
                    Based on {forecast.basis} year{forecast.basis !== 1 ? "s" : ""} of data
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-slate-500 dark:text-zinc-400">Not enough history yet</p>
                  <p className="mt-1 text-xs text-slate-400 dark:text-zinc-500">
                    {metricName} forecast requires at least 3 academic years — {predictions.activeYears} available.
                  </p>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
