export interface User {
    id: string;
    email: string;
    passwordHash: string;
    passwordResetTokenHash: string | null;
    passwordResetExpiresAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

export type NewUser = Pick<User, "email" | "passwordHash">;
