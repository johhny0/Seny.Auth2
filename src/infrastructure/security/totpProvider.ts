import { generateSecret, generateURI, verifySync } from "otplib";
import { toDataURL } from "qrcode";
import { TotpProvider } from "../../domain/ports";

const ISSUER = "Seny Auth";

export class OtplibTotpProvider implements TotpProvider {
    generateSecret(): string {
        return generateSecret();
    }

    buildUri(email: string, secret: string): string {
        return generateURI({ issuer: ISSUER, label: email, secret });
    }

    verify(token: string, secret: string): boolean {
        try {
            return verifySync({ token, secret }).valid;
        } catch {
            // Malformed user-supplied tokens and secrets are simply invalid.
            return false;
        }
    }

    buildQrDataUrl(uri: string): Promise<string> {
        return toDataURL(uri);
    }
}
