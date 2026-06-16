export async function register() {
  // Guard: Prisma and the scheduler are Node.js only.
  // instrumentation.ts runs in both Node.js and Edge runtimes — skip Edge.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Dynamic import keeps Prisma out of the Edge bundle at module load time.
  const { processDueScheduledReports } = await import(
    "@/lib/admin/reports/scheduler/processDueScheduledReports"
  );

  // Self-scheduling loop instead of setInterval — avoids interval stacking
  // if register() is called more than once (e.g., HMR in dev).
  (async function loop() {
    while (true) {
      try {
        await processDueScheduledReports();
      } catch (err) {
        console.error("[scheduler] unhandled error in polling loop:", err);
      }
      // Poll every 5 minutes. Granularity is coarse by design —
      // the finest supported schedule frequency is DAILY.
      await new Promise<void>((resolve) => setTimeout(resolve, 5 * 60 * 1000));
    }
  })();
}
