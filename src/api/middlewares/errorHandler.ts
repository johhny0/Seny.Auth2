import { ErrorRequestHandler } from "express";
import { HttpError } from "../httpError";

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof HttpError) {
        res.status(err.status).json({
            error: {
                code: err.code,
                message: err.message,
                ...(err.details === undefined ? {} : { details: err.details }),
            },
        });
        return;
    }

    if (err instanceof SyntaxError && "body" in err) {
        res.status(400).json({ error: { code: "INVALID_JSON", message: "Invalid JSON body" } });
        return;
    }

    console.error(err);
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
};
