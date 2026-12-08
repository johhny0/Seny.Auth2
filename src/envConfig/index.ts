import dotenv from "dotenv";
import { MorganEnum } from "../api/morganEnum";

export class EnvConfig {
    useMorgan: boolean = true;
    useHelmet: boolean = true;
    useCors: boolean = true;
    port: number = 3002;
    host: string = "http://localhost";
    applicationName: string = "Auth";
    morganFormat: string = MorganEnum.Dev;

    databaseUrl: string = "";
    jwtSecret: string = "";
    jwtExpiresIn: string = "15m";
    accessTokenTtl: string = "15m";
    refreshTokenTtl: string = "7d";
    resetTokenTtl: string = "15m";
    totpEncryptionKey: string = "";

    load(): void {
        // dotenv is loaded here instead of at import time so this class has no side effects.
        dotenv.config();

        this.useMorgan = EnvConfig.readBoolean("API_USE_MORGAN", true);
        this.useHelmet = EnvConfig.readBoolean("API_USE_HELMET", true);
        this.useCors = EnvConfig.readBoolean("API_USE_CORS", true);
        this.port = EnvConfig.readNumber("API_PORT", 3002);
        this.host = EnvConfig.readString("API_HOST", "http://localhost");
        this.applicationName = EnvConfig.readString("APPLICATION_NAME", "Auth");
        this.morganFormat = EnvConfig.readString("API_MORGAN_FORMAT", MorganEnum.Dev);

        this.databaseUrl = EnvConfig.readString("DATABASE_URL", "");
        this.jwtSecret = EnvConfig.readString("JWT_SECRET", process.env.API_SECRET ?? "");
        this.accessTokenTtl = EnvConfig.readString("ACCESS_TOKEN_TTL", "15m");
        this.jwtExpiresIn = EnvConfig.readString("JWT_EXPIRES_IN", this.accessTokenTtl);
        this.refreshTokenTtl = EnvConfig.readString("REFRESH_TOKEN_TTL", "7d");
        this.resetTokenTtl = EnvConfig.readString("RESET_TOKEN_TTL", "15m");
        this.totpEncryptionKey = EnvConfig.readString("TOTP_ENCRYPTION_KEY", "");
    }

    private static readBoolean(name: string, fallback: boolean): boolean {
        const value = process.env[name];
        if (value === undefined || value.trim() === "") return fallback;
        return value.trim().toLowerCase() === "true";
    }

    private static readNumber(name: string, fallback: number): number {
        const value = process.env[name];
        if (!value) return fallback;
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : fallback;
    }

    private static readString(name: string, fallback: string): string {
        const value = process.env[name];
        return value === undefined || value.trim() === "" ? fallback : value.trim();
    }
}
