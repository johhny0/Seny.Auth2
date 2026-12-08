import { NextFunction, Request, RequestHandler, Response } from "express";
import {
    LoginRequest,
    LogoutRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequestRequest,
    RefreshRequest,
    RegisterRequest,
} from "../dtos/authDto";
import { LoginUser } from "../../services/loginUser";
import { Logout } from "../../services/logout";
import { RefreshAccessToken } from "../../services/refreshAccessToken";
import { RegisterUser } from "../../services/registerUser";
import { RequestPasswordReset } from "../../services/requestPasswordReset";
import { ResetPassword } from "../../services/resetPassword";

export class AuthController {

    constructor(
        private readonly registerUser: RegisterUser,
        private readonly loginUser: LoginUser,
        private readonly refreshAccessToken: RefreshAccessToken,
        private readonly logoutUseCase: Logout,
        private readonly requestPasswordResetUseCase: RequestPasswordReset,
        private readonly resetPassword: ResetPassword,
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
