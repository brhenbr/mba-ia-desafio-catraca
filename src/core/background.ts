import type { Db } from './types.ts';

interface Task {
  name: string;
  ms: number;
  fn: (db: Db) => Promise<void>;
}

/**
 * Laços de fundo no mesmo processo (ADR 0001). Cada tarefa roda a cada `ms`, nunca
 * sobreposta a ela mesma, e recebe o pool `bgDb`. Só começam em `start()` (depois do `ready`).
 */
export class BackgroundRunner {
  private readonly tasks: Task[] = [];
  private timers: NodeJS.Timeout[] = [];
  private stopped = false;
  private inFlight = new Set<Promise<void>>();
  private readonly db: Db;
  private readonly onError: (name: string, err: unknown) => void;

  constructor(db: Db, onError: (name: string, err: unknown) => void) {
    this.db = db;
    this.onError = onError;
  }

  every(name: string, ms: number, fn: (db: Db) => Promise<void>): void {
    if (this.tasks.some((t) => t.name === name)) {
      throw new Error(`laço de fundo duplicado: "${name}"`);
    }
    this.tasks.push({ name, ms, fn });
  }

  start(): void {
    this.stopped = false;
    for (const task of this.tasks) {
      let running = false;
      const timer = setInterval(() => {
        if (running || this.stopped) return;
        running = true;
        const p = task
          .fn(this.db)
          .catch((err) => this.onError(task.name, err))
          .finally(() => {
            running = false;
            this.inFlight.delete(p);
          });
        this.inFlight.add(p);
      }, task.ms);
      timer.unref();
      this.timers.push(timer);
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    await Promise.allSettled([...this.inFlight]);
  }
}
