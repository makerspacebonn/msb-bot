import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";
import type { Shutdownable } from "../Services/shutdown";

export type Db = NodePgDatabase<typeof schema> & Shutdownable

// The bot's one database pool, created at start and handed to handlers as
// the `db` service, so commands don't open a pool per call (S1.2).
export function createDb(url: string): Db {
    const db = drizzle(url, { schema })
    return Object.assign(db, { shutdown: () => db.$client.end() })
}

declare module "../Services/registry" {
    interface Services {
        db: Db
    }
}
