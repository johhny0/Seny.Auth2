import { and, eq, isNull } from "drizzle-orm";
import { NewRefreshToken, RefreshToken, RefreshTokenRepository } from "../../domain/ports";
import { DbClient } from "../db/client";
import { RefreshTokenRow, refreshTokens } from "../db/schema";

function toRefreshToken(row: RefreshTokenRow): RefreshToken {
    return {
        id: row.id,
        familyId: row.familyId,
        userId: row.userId,
        tokenHash: row.tokenHash,
        expiresAt: row.expiresAt,
        revokedAt: row.revokedAt,
        replacedById: row.replacedById,
        createdAt: row.createdAt,
    };
}

export class RefreshTokenRepositoryImpl implements RefreshTokenRepository {
    constructor(private readonly db: DbClient) {}

    async save(token: NewRefreshToken): Promise<RefreshToken> {
        const [row] = await this.db
            .insert(refreshTokens)
            .values({
                familyId: token.familyId,
                userId: token.userId,
                tokenHash: token.tokenHash,
                expiresAt: token.expiresAt,
            })
            .returning();
        return toRefreshToken(row);
    }

    async findByHash(tokenHash: string): Promise<RefreshToken | null> {
        const [row] = await this.db
            .select()
            .from(refreshTokens)
            .where(eq(refreshTokens.tokenHash, tokenHash))
            .limit(1);
        return row ? toRefreshToken(row) : null;
    }

    async revoke(id: string, replacedById?: string): Promise<void> {
        await this.db
            .update(refreshTokens)
            .set({
                revokedAt: new Date(),
                ...(replacedById ? { replacedById } : {}),
            })
            .where(eq(refreshTokens.id, id));
    }

    async revokeFamily(familyId: string): Promise<void> {
        await this.db
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
    }

    async revokeAllForUser(userId: string): Promise<void> {
        await this.db
            .update(refreshTokens)
            .set({ revokedAt: new Date() })
            .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
    }
}
