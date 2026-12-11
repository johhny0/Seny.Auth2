import { NextFunction, Request, Response } from "express";
import { AccessTokenIssuer, UserRepository } from "../../domain/ports";
import { unauthorizedError } from "../httpError";

export function authenticate(tokens: AccessTokenIssuer, users: UserRepository) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
        const header = req.headers.authorization;
        if (!header?.startsWith("Bearer ")) {
            next(unauthorizedError());
            return;
        }

        try {
            const { userId } = tokens.verifyAccessToken(header.slice("Bearer ".length));
            const user = await users.findById(userId);
            if (!user) {
                next(unauthorizedError());
                return;
            }
            req.user = { id: user.id, email: user.email };
            next();
        } catch {
            next(unauthorizedError());
        }
    };
}
