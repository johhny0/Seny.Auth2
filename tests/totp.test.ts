import { generateSync } from "otplib";
import { describe, expect, it } from "vitest";
import { AesGcmSecretCipher } from "../src/infrastructure/security/secretCipher";
import { OtplibTotpProvider } from "../src/infrastructure/security/totpProvider";

const HEX_KEY = "0123456789abcdef".repeat(4);

describe("TOTP adapters", () => {
    it("round-trips secrets and rejects malformed keys and tampering", () => {
        const cipher = new AesGcmSecretCipher(HEX_KEY);
        const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
        const encrypted = cipher.encrypt(secret);

        expect(encrypted).not.toBe(secret);
        expect(encrypted.split(".")).toHaveLength(3);
        expect(cipher.decrypt(encrypted)).toBe(secret);
        expect(cipher.encrypt(secret)).not.toBe(encrypted);

        const [iv, tag, ciphertext] = encrypted.split(".");
        const tampered = `${iv}.${tag}.${ciphertext[0] === "A" ? "B" : "A"}${ciphertext.slice(1)}`;
        expect(() => cipher.decrypt(tampered)).toThrow();

        const base64Cipher = new AesGcmSecretCipher(Buffer.from(HEX_KEY, "hex").toString("base64"));
        expect(base64Cipher.decrypt(base64Cipher.encrypt(secret))).toBe(secret);
        expect(() => new AesGcmSecretCipher("too-short")).toThrow(/32 bytes/);
    });

    it("builds an authenticator URI and QR data URL", async () => {
        const provider = new OtplibTotpProvider();
        const secret = provider.generateSecret();
        const uri = provider.buildUri("user@example.com", secret);

        expect(uri).toMatch(/^otpauth:\/\/totp\//);
        expect(uri).toContain("Seny%20Auth");
        await expect(provider.buildQrDataUrl(uri)).resolves.toMatch(/^data:image\/png;base64,/);
    });

    it("verifies a token generated from the secret", () => {
        const provider = new OtplibTotpProvider();
        const secret = provider.generateSecret();
        const token = generateSync({ secret });

        expect(provider.verify(token, secret)).toBe(true);
        expect(provider.verify("not-a-token", secret)).toBe(false);
    });
});
