import { LoginRequest } from "../api/dtos/authDto";
import { HttpError } from "../api/httpError";
import { PasswordHasher, UserRepository } from "../domain/ports";
import { TokenPairIssuer } from "./tokenPair";

export class LoginUser {

    constructor(
        private readonly users: UserRepository,
        private readonly hasher: PasswordHasher,
        private readonly tokenPairs: TokenPairIssuer,
        private readonly refreshTokenTtlMs: number,
    ) { }

    async execute(input: LoginRequest): Promise<{ accessToken: string; refreshToken: string }> {
        const user = await this.users.findByEmail(input.email);
        if (!user || !(await this.hasher.compare(input.password, user.passwordHash))) {
            throw new HttpError(401, "INVALID_CREDENTIALS", "Invalid email or password");
        }

        const pair = await this.tokenPairs.issue(user.id, new Date(Date.now() + this.refreshTokenTtlMs));
        return { accessToken: pair.accessToken, refreshToken: pair.refreshToken };
    }
}
