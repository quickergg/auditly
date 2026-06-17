import { LOW_PUBLICATION_RATE_WARNING, LOW_PUBLICATION_RATE_CRITICAL } from "../constants";
import type { Insight, InsightContext, InsightRule } from "../types";

export const publicationDelayRule: InsightRule = {
  id:              "publication_delay",
  priority:        80,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const pub = ctx.bundle.publication;
    if (!pub || pub.totalActive === 0 || pub.publicationRate === null) return null;

    const rate = pub.publicationRate;
    if (rate >= LOW_PUBLICATION_RATE_WARNING) return null;

    return {
      id:       "publication_delay",
      kind:     "publication_delay",
      severity: rate < LOW_PUBLICATION_RATE_CRITICAL ? "critical" : "warning",
      data: {
        rate,
        unpublishedCount: pub.unpublished,
        totalActive:      pub.totalActive,
      },
    };
  },
};
