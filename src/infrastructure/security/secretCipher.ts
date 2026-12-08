import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { SecretCipher } from "../../domain/ports";

const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_ERROR = "TOTP encryption key must be 32 bytes in hex (64 chars) or base64 (44 chars ending in '=')";

export class AesGcmSecretCipher implements SecretCipher {
    private readonly key: Buffer;

    constructor(key: string) {
        this.key = AesGcmSecretCipher.decodeKey(key);
    }

    private static decodeKey(key: string): Buffer {
        let decoded: Buffer;
        if (/^[0-9a-fA-F]{64}$/.test(key)) {
            decoded = Buffer.from(key, "hex");
        } else if (/^[A-Za-z0-9+/]{43}=$/.test(key)) {
            decoded = Buffer.from(key, "base64");
        } else {
            throw new Error(KEY_ERROR);
        }
        if (decoded.length !== KEY_BYTES) throw new Error(KEY_ERROR);
        return decoded;
    }

    encrypt(plain: string): string {
        const iv = randomBytes(IV_BYTES);
        const cipher = createCipheriv("aes-256-gcm", this.key, iv);
        const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
        return [
            iv.toString("base64"),
            cipher.getAuthTag().toString("base64"),
            ciphertext.toString("base64"),
        ].join(".");
    }

    decrypt(payload: string): string {
        const parts = payload.split(".");
        if (parts.length !== 3 || parts.some(part => part.length === 0)) {
            throw new Error("Invalid encrypted secret format");
        }
        const [ivBase64, tagBase64, ciphertextBase64] = parts;
        const iv = Buffer.from(ivBase64, "base64");
        const tag = Buffer.from(tagBase64, "base64");
        if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) {
            throw new Error("Invalid encrypted secret format");
        }
        const decipher = createDecipheriv("aes-256-gcm", this.key, iv);
        decipher.setAuthTag(tag);
        return Buffer.concat([
            decipher.update(Buffer.from(ciphertextBase64, "base64")),
            decipher.final(),
        ]).toString("utf8");
    }
}
