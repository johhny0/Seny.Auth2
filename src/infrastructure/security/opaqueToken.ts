import { createHash, randomBytes } from "node:crypto";
import { OpaqueTokens } from "../../domain/ports";

export function generateOpaqueToken(): string {
    return randomBytes(32).toString("base64url");
}

export function hashOpaqueToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
}

export class NodeOpaqueTokens implements OpaqueTokens {
    generate(): string {
        return generateOpaqueToken();
    }

    hash(token: string): string {
        return hashOpaqueToken(token);
    }
}
