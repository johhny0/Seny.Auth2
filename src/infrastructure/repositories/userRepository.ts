import { eq } from "drizzle-orm";
import { UserRepository } from "../../domain/ports";
import { NewUser, User } from "../../domain/user";
import { DbClient } from "../db/client";
import { UserRow, users } from "../db/schema";

function normalizeEmail(email: string): string {
    return email.toLowerCase();
}

function toUser(row: UserRow): User {
    return {
        id: row.id,
        email: row.email,
        passwordHash: row.passwordHash,
        passwordResetTokenHash: row.passwordResetTokenHash,
        passwordResetExpiresAt: row.passwordResetExpiresAt,
        twoFactorEnabled: row.twoFactorEnabled,
        twoFactorSecret: row.twoFactorSecret,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
    };
}

export class UserRepositoryImpl implements UserRepository {
    constructor(private readonly db: DbClient) {}

    async findByEmail(email: string): Promise<User | null> {
        const [row] = await this.db
            .select()
            .from(users)
            .where(eq(users.email, normalizeEmail(email)))
            .limit(1);
        return row ? toUser(row) : null;
    }

    async findById(id: string): Promise<User | null> {
        const [row] = await this.db
            .select()
            .from(users)
            .where(eq(users.id, id))
            .limit(1);
        return row ? toUser(row) : null;
    }

    async findByPasswordResetTokenHash(tokenHash: string): Promise<User | null> {
        const [row] = await this.db
            .select()
            .from(users)
            .where(eq(users.passwordResetTokenHash, tokenHash))
            .limit(1);
        return row ? toUser(row) : null;
    }

    async save(user: NewUser): Promise<User> {
        const [row] = await this.db
            .insert(users)
            .values({
                email: normalizeEmail(user.email),
                passwordHash: user.passwordHash,
            })
            .returning();
        return toUser(row);
    }

    async update(user: User): Promise<User> {
        const [row] = await this.db
            .update(users)
            .set({
                email: normalizeEmail(user.email),
                passwordHash: user.passwordHash,
                passwordResetTokenHash: user.passwordResetTokenHash,
                passwordResetExpiresAt: user.passwordResetExpiresAt,
                twoFactorEnabled: user.twoFactorEnabled,
                twoFactorSecret: user.twoFactorSecret,
                updatedAt: new Date(),
            })
            .where(eq(users.id, user.id))
            .returning();
        if (!row) {
            throw new Error(`User not found: ${user.id}`);
        }
        return toUser(row);
    }
}
