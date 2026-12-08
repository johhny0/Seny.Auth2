export interface User {
    id: string;
    email: string;
    passwordHash: string;
    passwordResetTokenHash: string | null;
    passwordResetExpiresAt: Date | null;
    twoFactorEnabled: boolean;
    // Stored encrypted at rest; the domain only sees the stored string.
    twoFactorSecret: string | null;
    createdAt: Date;
    updatedAt: Date;
}

export type NewUser = Pick<User, "email" | "passwordHash">;
