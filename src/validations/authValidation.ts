import { NextFunction, Request, Response } from "express";
import { body, ValidationChain, validationResult } from "express-validator";
import { HttpError } from "../api/httpError";

const emailRule = body("email")
    .trim()
    .isEmail()
    .withMessage("A valid email is required")
    .normalizeEmail();

const passwordRule = (field: string) => body(field)
    .isString()
    .isLength({ min: 8, max: 72 })
    .withMessage("Password must be between 8 and 72 characters");

const tokenRule = (field: string) => body(field)
    .isString()
    .trim()
    .notEmpty()
    .withMessage("A token is required");

export const registerValidation: ValidationChain[] = [emailRule, passwordRule("password")];
export const loginValidation: ValidationChain[] = [emailRule, passwordRule("password")];
export const refreshValidation: ValidationChain[] = [tokenRule("refreshToken")];
export const logoutValidation: ValidationChain[] = [tokenRule("refreshToken")];
export const passwordResetRequestValidation: ValidationChain[] = [emailRule];
export const passwordResetConfirmValidation: ValidationChain[] = [
    tokenRule("token"),
    passwordRule("newPassword"),
];

const codeRule = body("code")
    .isString()
    .trim()
    .matches(/^\d{6}$/)
    .withMessage("A 6-digit TOTP code is required");

export const enable2faValidation: ValidationChain[] = [codeRule];
export const loginWith2faValidation: ValidationChain[] = [tokenRule("mfaToken"), codeRule];

export function validate(req: Request, _res: Response, next: NextFunction): void {
    const result = validationResult(req);
    if (result.isEmpty()) {
        next();
        return;
    }
    next(new HttpError(400, "VALIDATION_ERROR", "Invalid request", result.array()));
}
