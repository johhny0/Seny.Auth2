import {
    LoginRequest,
    LogoutRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequestRequest,
    RefreshRequest,
    RegisterRequest,
} from "../dtos/authDto";
import { LoginUser, Logout, RefreshAccessToken, RegisterUser } from "../../services/access";
import { RequestPasswordReset, ResetPassword } from "../../services/passwordReset";
import { route } from "./routeHandler";

export class AuthController {

    constructor(
        private readonly registerUser: RegisterUser,
        private readonly loginUser: LoginUser,
        private readonly refreshAccessToken: RefreshAccessToken,
        private readonly logoutUseCase: Logout,
        private readonly requestPasswordResetUseCase: RequestPasswordReset,
        private readonly resetPassword: ResetPassword,
    ) { }

    readonly register = route(
        (req) => this.registerUser.execute(req.body as RegisterRequest),
        201,
    );

    readonly login = route(
        (req) => this.loginUser.execute(req.body as LoginRequest),
        200,
    );

    readonly refresh = route(
        (req) => this.refreshAccessToken.execute((req.body as RefreshRequest).refreshToken),
        200,
    );

    readonly logout = route(
        (req) => this.logoutUseCase.execute((req.body as LogoutRequest).refreshToken),
        204,
        false,
    );

    readonly requestPasswordReset = route(
        (req) => this.requestPasswordResetUseCase.execute((req.body as PasswordResetRequestRequest).email),
        202,
        false,
    );

    readonly resetPasswordConfirm = route(
        (req) => this.resetPassword.execute(req.body as PasswordResetConfirmRequest),
        200,
        false,
    );

    readonly me = route(
        async (req) => ({ id: req.user!.id, email: req.user!.email }),
        200,
    );
}
