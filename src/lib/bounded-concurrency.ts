// Small bounded-concurrency helper for client-side batch uploads.
// Runs tasks in small Promise.allSettled batches instead of sequential awaits,
// and stops early on fatal (thrown) errors such as 401 or network failure.

export type BatchedTaskResult = {
  succeeded: number;
  failed: number;
  aborted: boolean;
};

export async function runBatchedTasks<T>(
  tasks: readonly T[],
  worker: (task: T) => Promise<boolean>,
  batchSize = 6,
): Promise<BatchedTaskResult> {
  let succeeded = 0;
  let failed = 0;
  const size = Math.max(1, Math.min(16, Math.floor(batchSize)));

  for (let i = 0; i < tasks.length; i += size) {
    const batch = tasks.slice(i, i + size);
    const settled = await Promise.allSettled(batch.map((task) => worker(task)));
    let abort = false;

    for (const result of settled) {
      if (result.status === "fulfilled" && result.value) {
        succeeded += 1;
      } else {
        failed += 1;
        if (result.status === "rejected") abort = true;
      }
    }

    if (abort) {
      return { succeeded, failed, aborted: true };
    }
  }

  return { succeeded, failed, aborted: false };
}
