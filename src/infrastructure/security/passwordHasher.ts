import bcrypt from "bcryptjs";
import { PasswordHasher } from "../../domain/ports";

export class BcryptPasswordHasher implements PasswordHasher {

    constructor(private readonly saltRounds: number = 12) { }

    hash(plainPassword: string): Promise<string> {
        return bcrypt.hash(plainPassword, this.saltRounds);
    }

    compare(plainPassword: string, passwordHash: string): Promise<boolean> {
        return bcrypt.compare(plainPassword, passwordHash);
    }
}
