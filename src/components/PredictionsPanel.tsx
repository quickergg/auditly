import type { ForecastConfidence, ForecastPoint, PredictionBundle } from "@/lib/predictions/types";

type Props = {
  predictions: PredictionBundle;
};

const CONFIDENCE_BADGE: Record<ForecastConfidence, string> = {
  high:     "bg-green-100 text-green-700",
  moderate: "bg-blue-100 text-blue-700",
  low:      "bg-amber-100 text-amber-700",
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
    <div className="rounded-lg border bg-white p-4">
      <p className="text-sm font-semibold text-gray-700 mb-3">Predictions</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {CARDS.map(({ label, metricName, key }) => {
          const forecast = predictions[key];
          return (
            <div key={label} className="rounded-md border bg-gray-50 p-3">
              <p className="text-xs font-medium text-gray-500 mb-2">{label}</p>
              {forecast ? (
                <>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-semibold text-gray-900">
                      {forecast.value.toFixed(1)}%
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${CONFIDENCE_BADGE[forecast.confidence]}`}
                    >
                      {forecast.confidence}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">{directionText(forecast)}</p>
                  <p className="mt-0.5 text-xs text-gray-400">
                    Based on {forecast.basis} years of data
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-gray-500">Insufficient data</p>
                  <p className="mt-1 text-xs text-gray-400">
                    {metricName} requires 3 years — {predictions.activeYears} available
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
