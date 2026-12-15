import { drizzle, NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>

// The bot's one database pool, created at start and handed to handlers as
// the `db` service, so commands don't open a pool per call (S1.2).
export function createDb(url: string): Db {
    return drizzle(url, { schema })
}

declare module "../Services/registry" {
    interface Services {
        db: Db
    }
}
