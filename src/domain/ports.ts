import { NewUser, User } from "./user";

export interface RefreshToken {
    id: string;
    familyId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    revokedAt: Date | null;
    replacedById: string | null;
    createdAt: Date;
}

export interface NewRefreshToken {
    familyId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
}

export interface UserRepository {
    findByEmail(email: string): Promise<User | null>;
    findById(id: string): Promise<User | null>;
    findByPasswordResetTokenHash(tokenHash: string): Promise<User | null>;
    save(user: NewUser): Promise<User>;
    update(user: User): Promise<User>;
}

export interface RefreshTokenRepository {
    save(token: NewRefreshToken): Promise<RefreshToken>;
    findByHash(tokenHash: string): Promise<RefreshToken | null>;
    revoke(id: string, replacedById?: string): Promise<void>;
    revokeFamily(familyId: string): Promise<void>;
    revokeAllForUser(userId: string): Promise<void>;
}

export interface PasswordHasher {
    hash(plainPassword: string): Promise<string>;
    compare(plainPassword: string, passwordHash: string): Promise<boolean>;
}

// Narrow ports: each use case depends only on the token operations it performs.
export interface AccessTokenIssuer {
    signAccessToken(userId: string): string;
    verifyAccessToken(token: string): { userId: string };
}

export interface PasswordResetTokenIssuer {
    signPasswordResetToken(userId: string): string;
    verifyPasswordResetToken(token: string): { userId: string };
}

export interface MfaTokenIssuer {
    signMfaToken(userId: string): string;
    verifyMfaToken(token: string): { userId: string };
}

export interface TokenIssuer extends AccessTokenIssuer, PasswordResetTokenIssuer, MfaTokenIssuer { }

export interface OpaqueTokenHasher {
    hash(token: string): string;
}

export interface OpaqueTokenGenerator {
    generate(): string;
}

export interface OpaqueTokens extends OpaqueTokenHasher, OpaqueTokenGenerator { }

export interface PasswordResetSender {
    send(email: string, token: string): Promise<void>;
}

export interface SecretCipher {
    encrypt(plain: string): string;
    decrypt(ciphertext: string): string;
}

export interface TotpProvider {
    generateSecret(): string;
    buildUri(email: string, secret: string): string;
    verify(token: string, secret: string): boolean;
    buildQrDataUrl(uri: string): Promise<string>;
}
