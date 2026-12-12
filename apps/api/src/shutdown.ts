import type { ServerType } from "@hono/node-server";
import type { SqlDatabase } from "./bindings";

export async function shutdown(server: ServerType, pending: Set<Promise<Response>>, database: SqlDatabase): Promise<void> {
  let deadline: NodeJS.Timeout | undefined;
  try {
    const drained = new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
    // A client can disconnect while its handler is still using SQLite.
    await Promise.race([
      Promise.all([drained, Promise.allSettled(pending)]),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => reject(new Error("shutdown timeout")), 8_000);
      }),
    ]);
  } finally {
    clearTimeout(deadline);
    database.close?.();
  }
}
