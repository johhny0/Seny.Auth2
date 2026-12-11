import { NextFunction, Request, RequestHandler, Response } from "express";

// Shared by both controllers: run a use case, map it to a response, forward failures.
export function route<T>(
    action: (req: Request) => Promise<T>,
    status: number,
    withBody: boolean = true,
): RequestHandler {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        try {
            const result = await action(req);
            if (withBody) {
                res.status(status).json(result);
            } else {
                res.status(status).end();
            }
        } catch (error) {
            next(error);
        }
    };
}
