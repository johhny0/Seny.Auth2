import morgan from "morgan";
import helmet from "helmet";
import cors from "cors";

import express, { Express } from "express";

import { EnvConfig } from "../envConfig";

export class ExpressService {

    private readonly app: Express = express();

    constructor(private readonly config: EnvConfig) { }

    configure(): Express {

        if (this.config.useCors)
            this.app.use(cors());
        if (this.config.useMorgan)
            this.app.use(morgan(this.config.morganFormat));
        if (this.config.useHelmet)
            this.app.use(helmet());

        this.app.use(express.json());
        this.app.use(express.urlencoded({ extended: true }));

        return this.app;
    }
}
