import { Express } from "express";
import { ExpressService } from "./api/expressService";
import { AuthController } from "./api/controllers/authController";
import { errorHandler } from "./api/middlewares/errorHandler";
import { createAuthRouter } from "./api/routes/authRoutes";
import { EnvConfig } from "./envConfig";
import { ttlToMs } from "./envConfig/ttl";
import { createDbClient } from "./infrastructure/db/client";
import { RefreshTokenRepositoryImpl } from "./infrastructure/repositories/refreshTokenRepository";
import { UserRepositoryImpl } from "./infrastructure/repositories/userRepository";
import { BcryptPasswordHasher } from "./infrastructure/security/passwordHasher";
import { ConsolePasswordResetSender } from "./infrastructure/security/passwordResetSender";
import { JwtTokenIssuer } from "./infrastructure/security/tokenIssuer";
import routes from "./routes";
import { LoginUser } from "./services/loginUser";
import { Logout } from "./services/logout";
import { RefreshAccessToken } from "./services/refreshAccessToken";
import { RegisterUser } from "./services/registerUser";
import { RequestPasswordReset } from "./services/requestPasswordReset";
import { ResetPassword } from "./services/resetPassword";
import { TokenPairIssuer } from "./services/tokenPair";
import { setupSwagger } from "./swagger";

export function createApp(config: EnvConfig): Express {
    const db = createDbClient(config.databaseUrl);
    const users = new UserRepositoryImpl(db);
    const refreshTokens = new RefreshTokenRepositoryImpl(db);
    const hasher = new BcryptPasswordHasher();
    const tokens = new JwtTokenIssuer(config.jwtSecret, config.jwtExpiresIn, config.resetTokenTtl);
    const sender = new ConsolePasswordResetSender();
    const tokenPairs = new TokenPairIssuer(tokens, refreshTokens);

    const controller = new AuthController(
        new RegisterUser(users, hasher),
        new LoginUser(users, hasher, tokenPairs, ttlToMs(config.refreshTokenTtl)),
        new RefreshAccessToken(refreshTokens, users, tokenPairs, ttlToMs(config.refreshTokenTtl)),
        new Logout(refreshTokens),
        new RequestPasswordReset(users, tokens, sender, ttlToMs(config.resetTokenTtl)),
        new ResetPassword(users, hasher, tokens, refreshTokens),
    );

    const app = new ExpressService(config).configure();
    setupSwagger(app);
    app.use("/auth", createAuthRouter(controller, tokens, users));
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
