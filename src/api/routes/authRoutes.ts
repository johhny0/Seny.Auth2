import { Router } from "express";
import { AccessTokenIssuer, UserRepository } from "../../domain/ports";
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
import { TwoFactorController } from "../controllers/twoFactorController";
import { authenticate } from "../middlewares/authenticate";
import { authRateLimiter } from "../middlewares/rateLimit";

// Mounted under /auth by the composition root.
export function createAuthRouter(
    controller: AuthController,
    twoFactorController: TwoFactorController,
    tokens: AccessTokenIssuer,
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
    router.post("/2fa/setup", authRateLimiter, authenticate(tokens, users), twoFactorController.setup2fa);
    router.post("/2fa/enable", authRateLimiter, authenticate(tokens, users), enable2faValidation, validate, twoFactorController.enable2fa);
    router.post("/2fa/login", authRateLimiter, loginWith2faValidation, validate, twoFactorController.loginWith2fa);

    return router;
}
