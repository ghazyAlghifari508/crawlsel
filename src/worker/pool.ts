/**
 * Bounded concurrency pool. At most `concurrency` tasks run at once; extra
 * tasks wait in FIFO order. `drain()` resolves when the queue is empty and every
 * started task settled, which is what graceful worker shutdown awaits.
 */
export interface BoundedPool {
  run<T>(task: () => Promise<T>): Promise<T>;
  drain(): Promise<void>;
  readonly active: number;
  readonly queued: number;
}

interface Waiting {
  start: () => void;
}

export function createBoundedPool(concurrency: number): BoundedPool {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new Error("Pool concurrency must be a positive integer.");
  }
  const waiting: Waiting[] = [];
  const running = new Set<Promise<void>>();
  let activeCount = 0;

  const release = (): void => {
    activeCount -= 1;
    const next = waiting.shift();
    if (next) next.start();
  };

  return {
    get active() {
      return activeCount;
    },
    get queued() {
      return waiting.length;
    },
    run<T>(task: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const start = (): void => {
          activeCount += 1;
          const execution = (async () => {
            try {
              resolve(await task());
            } catch (error) {
              reject(error);
            } finally {
              release();
            }
          })();
          running.add(execution);
          void execution.finally(() => running.delete(execution));
        };
        if (activeCount < concurrency) {
          start();
        } else {
          waiting.push({ start });
        }
      });
    },
    async drain(): Promise<void> {
      while (running.size > 0) {
        await Promise.allSettled([...running]);
      }
    },
  };
}
