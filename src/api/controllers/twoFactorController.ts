import { Enable2faRequest, LoginWith2faRequest } from "../dtos/authDto";
import { Enable2fa, LoginWith2fa, Setup2fa } from "../../services/twoFactor";
import { route } from "./routeHandler";

export class TwoFactorController {

    constructor(
        private readonly setup2faUseCase: Setup2fa,
        private readonly enable2faUseCase: Enable2fa,
        private readonly loginWith2faUseCase: LoginWith2fa,
    ) { }

    readonly setup2fa = route(
        (req) => this.setup2faUseCase.execute(req.user!.id),
        200,
    );

    readonly enable2fa = route(
        (req) => this.enable2faUseCase.execute(req.user!.id, (req.body as Enable2faRequest).code),
        200,
        false,
    );

    readonly loginWith2fa = route(
        (req) => {
            const { mfaToken, code } = req.body as LoginWith2faRequest;
            return this.loginWith2faUseCase.execute(mfaToken, code);
        },
        200,
    );
}
