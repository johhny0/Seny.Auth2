import { EnvConfig } from "./envConfig";
import { ExpressService } from "./api/expressService";
import routes from "./routes";
import { setupSwagger } from "./swagger";

async function main() {
    const config = new EnvConfig();
    config.load();

    const app = new ExpressService(config).configure();

    setupSwagger(app);

    app.use(routes);

    app.listen(config.port, () => console.log(`🔥 ${config.applicationName}. Server running at: ${config.host}:${config.port}`));
}

main();
