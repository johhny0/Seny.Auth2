import { readdirSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { createDbClient, DbClient } from "../infrastructure/db/client";

dotenv.config();

type Seed = (db: DbClient) => Promise<void>;

async function main(): Promise<void> {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set (copy .env.example to .env)");

    const dir = path.resolve(process.argv[2] ?? path.join(__dirname, "seeds"));
    const ext = __filename.endsWith(".js") ? ".js" : ".ts";
    const files = readdirSync(dir).filter((file) => file.endsWith(ext)).sort();

    const db = createDbClient(url);
    try {
        for (const file of files) {
            const { seed } = require(path.join(dir, file)) as { seed: Seed };
            await seed(db);
        }
    } finally {
        await db.$client.end();
    }
    console.log(`Seeds executados: ${files.length}`);
}

main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});
