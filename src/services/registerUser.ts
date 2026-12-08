import { RegisterRequest } from "../api/dtos/authDto";
import { HttpError } from "../api/httpError";
import { PasswordHasher, UserRepository } from "../domain/ports";
import { User } from "../domain/user";

function emailInUse(): HttpError {
    return new HttpError(409, "EMAIL_IN_USE", "Email is already registered");
}

function isUniqueViolation(error: unknown): boolean {
    return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

export class RegisterUser {

    constructor(
        private readonly users: UserRepository,
        private readonly hasher: PasswordHasher,
    ) { }

    async execute(input: RegisterRequest): Promise<{ id: string; email: string }> {
        if (await this.users.findByEmail(input.email)) {
            throw emailInUse();
        }

        const passwordHash = await this.hasher.hash(input.password);

        let saved: User;
        try {
            saved = await this.users.save({ email: input.email, passwordHash });
        } catch (error) {
            if (isUniqueViolation(error)) {
                throw emailInUse();
            }
            throw error;
        }

        return { id: saved.id, email: saved.email };
    }
}
