import { NextFunction, Request, Response } from "express";
import { TokenIssuer, UserRepository } from "../../domain/ports";
import { HttpError } from "../httpError";

function unauthorized(): HttpError {
    return new HttpError(401, "UNAUTHORIZED", "Invalid or expired access token");
}

export function authenticate(tokens: TokenIssuer, users: UserRepository) {
    return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
        const header = req.headers.authorization;
        if (!header?.startsWith("Bearer ")) {
            next(unauthorized());
            return;
        }

        try {
            const { userId } = tokens.verifyAccessToken(header.slice("Bearer ".length));
            const user = await users.findById(userId);
            if (!user) {
                next(unauthorized());
                return;
            }
            req.user = { id: user.id, email: user.email };
            next();
        } catch {
            next(unauthorized());
        }
    };
}
