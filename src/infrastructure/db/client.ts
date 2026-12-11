import { drizzle } from "drizzle-orm/mysql2";
import { createPool } from "mysql2/promise";
import * as schema from "./schema";

export function createDbClient(url: string) {
    const pool = createPool(url);
    return drizzle(pool, { schema, mode: "default" });
}

export type DbClient = ReturnType<typeof createDbClient>;
