import { Express } from "express";
import { ExpressService } from "./api/expressService";
import { AuthController } from "./api/controllers/authController";
import { TwoFactorController } from "./api/controllers/twoFactorController";
import { errorHandler } from "./api/middlewares/errorHandler";
import { createAuthRouter } from "./api/routes/authRoutes";
import { EnvConfig } from "./envConfig";
import { ttlToMs } from "./envConfig/ttl";
import { createDbClient } from "./infrastructure/db/client";
import { RefreshTokenRepositoryImpl } from "./infrastructure/repositories/refreshTokenRepository";
import { UserRepositoryImpl } from "./infrastructure/repositories/userRepository";
import { BcryptPasswordHasher } from "./infrastructure/security/passwordHasher";
import { ConsolePasswordResetSender } from "./infrastructure/security/passwordResetSender";
import { NodeOpaqueTokens } from "./infrastructure/security/opaqueToken";
import { AesGcmSecretCipher } from "./infrastructure/security/secretCipher";
import { JwtTokenIssuer } from "./infrastructure/security/tokenIssuer";
import { OtplibTotpProvider } from "./infrastructure/security/totpProvider";
import routes from "./routes";
import { LoginUser, Logout, RefreshAccessToken, RegisterUser, TokenPairIssuer } from "./services/access";
import { RequestPasswordReset, ResetPassword } from "./services/passwordReset";
import { Enable2fa, LoginWith2fa, Setup2fa } from "./services/twoFactor";
import { setupSwagger } from "./swagger";

export function createApp(config: EnvConfig): Express {
    const db = createDbClient(config.databaseUrl);
    const users = new UserRepositoryImpl(db);
    const refreshTokens = new RefreshTokenRepositoryImpl(db);
    const hasher = new BcryptPasswordHasher();
    const tokens = new JwtTokenIssuer(config.jwtSecret, config.jwtExpiresIn, config.resetTokenTtl);
    const opaqueTokens = new NodeOpaqueTokens();
    const sender = new ConsolePasswordResetSender();
    const tokenPairs = new TokenPairIssuer(tokens, refreshTokens, opaqueTokens);
    const totp = new OtplibTotpProvider();
    const cipher = new AesGcmSecretCipher(config.totpEncryptionKey);

    const controller = new AuthController(
        new RegisterUser(users, hasher),
        new LoginUser(users, hasher, tokenPairs, ttlToMs(config.refreshTokenTtl), tokens),
        new RefreshAccessToken(refreshTokens, users, tokenPairs, ttlToMs(config.refreshTokenTtl), opaqueTokens),
        new Logout(refreshTokens, opaqueTokens),
        new RequestPasswordReset(users, tokens, sender, ttlToMs(config.resetTokenTtl), opaqueTokens),
        new ResetPassword(users, hasher, tokens, refreshTokens, opaqueTokens),
    );

    const twoFactorController = new TwoFactorController(
        new Setup2fa(users, totp, cipher),
        new Enable2fa(users, totp, cipher),
        new LoginWith2fa(users, totp, cipher, tokens, tokenPairs, ttlToMs(config.refreshTokenTtl)),
    );

    const app = new ExpressService(config).configure();
    setupSwagger(app);
    app.use("/auth", createAuthRouter(controller, twoFactorController, tokens, users));
    app.use(routes);
    app.use(errorHandler);
    return app;
}

async function main() {
    const config = new EnvConfig();
    config.load();
    const app = createApp(config);

    app.listen(config.port, () => console.log(`🔥 ${config.applicationName}. Server running at: ${config.host}:${config.port}`));
}

if (require.main === module) {
    main();
}
