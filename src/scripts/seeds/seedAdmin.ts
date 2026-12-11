import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { DbClient } from "../../infrastructure/db/client";
import { users } from "../../infrastructure/db/schema";
import { BcryptPasswordHasher } from "../../infrastructure/security/passwordHasher";

const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@example.com").toLowerCase();
const password = process.env.SEED_ADMIN_PASSWORD ?? "change-me";

export async function seed(db: DbClient): Promise<void> {
    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
        console.log(`  admin: já existe ${email}`);
        return;
    }

    const passwordHash = await new BcryptPasswordHasher().hash(password);
    await db.insert(users).values({ id: randomUUID(), email, passwordHash });
    console.log(`  admin: criado ${email}`);
}
