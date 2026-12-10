import { NextFunction, Request, RequestHandler, Response } from "express";
import {
    Enable2faRequest,
    LoginRequest,
    LoginWith2faRequest,
    LogoutRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequestRequest,
    RefreshRequest,
    RegisterRequest,
} from "../dtos/authDto";
import { Enable2fa } from "../../services/enable2fa";
import { LoginUser } from "../../services/loginUser";
import { LoginWith2fa } from "../../services/loginWith2fa";
import { Logout } from "../../services/logout";
import { RefreshAccessToken } from "../../services/refreshAccessToken";
import { RegisterUser } from "../../services/registerUser";
import { RequestPasswordReset } from "../../services/requestPasswordReset";
import { ResetPassword } from "../../services/resetPassword";
import { Setup2fa } from "../../services/setup2fa";

export class AuthController {

    constructor(
        private readonly registerUser: RegisterUser,
        private readonly loginUser: LoginUser,
        private readonly refreshAccessToken: RefreshAccessToken,
        private readonly logoutUseCase: Logout,
        private readonly requestPasswordResetUseCase: RequestPasswordReset,
        private readonly resetPassword: ResetPassword,
        private readonly setup2faUseCase: Setup2fa,
        private readonly enable2faUseCase: Enable2fa,
        private readonly loginWith2faUseCase: LoginWith2fa,
    ) { }

    readonly register = this.route(
        (req) => this.registerUser.execute(req.body as RegisterRequest),
        201,
    );

    readonly login = this.route(
        (req) => this.loginUser.execute(req.body as LoginRequest),
        200,
    );

    readonly refresh = this.route(
        (req) => this.refreshAccessToken.execute((req.body as RefreshRequest).refreshToken),
        200,
    );

    readonly logout = this.route(
        (req) => this.logoutUseCase.execute((req.body as LogoutRequest).refreshToken),
        204,
        false,
    );

    readonly requestPasswordReset = this.route(
        (req) => this.requestPasswordResetUseCase.execute((req.body as PasswordResetRequestRequest).email),
        202,
        false,
    );

    readonly resetPasswordConfirm = this.route(
        (req) => this.resetPassword.execute(req.body as PasswordResetConfirmRequest),
        200,
        false,
    );

    readonly me = this.route(
        async (req) => ({ id: req.user!.id, email: req.user!.email }),
        200,
    );

    readonly setup2fa = this.route(
        (req) => this.setup2faUseCase.execute(req.user!.id),
        200,
    );

    readonly enable2fa = this.route(
        (req) => this.enable2faUseCase.execute(req.user!.id, (req.body as Enable2faRequest).code),
        200,
        false,
    );

    readonly loginWith2fa = this.route(
        (req) => {
            const { mfaToken, code } = req.body as LoginWith2faRequest;
            return this.loginWith2faUseCase.execute(mfaToken, code);
        },
        200,
    );

    private route<T>(
        action: (req: Request) => Promise<T>,
        status: number,
        withBody: boolean = true,
    ): RequestHandler {
        return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
            try {
                const result = await action(req);
                if (withBody) {
                    res.status(status).json(result);
                } else {
                    res.status(status).end();
                }
            } catch (error) {
                next(error);
            }
        };
    }
}
