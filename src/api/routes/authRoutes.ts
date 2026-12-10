import { Router } from "express";
import { TokenIssuer, UserRepository } from "../../domain/ports";
import {
    enable2faValidation,
    loginValidation,
    loginWith2faValidation,
    logoutValidation,
    passwordResetConfirmValidation,
    passwordResetRequestValidation,
    refreshValidation,
    registerValidation,
    validate,
} from "../../validations/authValidation";
import { AuthController } from "../controllers/authController";
import { authenticate } from "../middlewares/authenticate";
import { authRateLimiter } from "../middlewares/rateLimit";

// Mounted under /auth by the composition root.
export function createAuthRouter(
    controller: AuthController,
    tokens: TokenIssuer,
    users: UserRepository,
): Router {
    const router = Router();

    router.post("/register", registerValidation, validate, controller.register);
    router.post("/login", authRateLimiter, loginValidation, validate, controller.login);
    router.post("/refresh", authRateLimiter, refreshValidation, validate, controller.refresh);
    router.post("/logout", logoutValidation, validate, controller.logout);
    router.post("/password-reset/request", authRateLimiter, passwordResetRequestValidation, validate, controller.requestPasswordReset);
    router.post("/password-reset/confirm", authRateLimiter, passwordResetConfirmValidation, validate, controller.resetPasswordConfirm);
    router.get("/me", authenticate(tokens, users), controller.me);
    router.post("/2fa/setup", authRateLimiter, authenticate(tokens, users), controller.setup2fa);
    router.post("/2fa/enable", authRateLimiter, authenticate(tokens, users), enable2faValidation, validate, controller.enable2fa);
    router.post("/2fa/login", authRateLimiter, loginWith2faValidation, validate, controller.loginWith2fa);

    return router;
}
