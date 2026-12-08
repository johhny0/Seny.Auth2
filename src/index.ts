import { EnvConfig } from "./envConfig";
import { ExpressService } from "./api/expressService";
import routes from "./routes";
import { setupSwagger } from "./swagger";

async function main() {
    const config = new EnvConfig();
    config.load();

    const expressService = new ExpressService()
    const app = expressService.config(config);

    setupSwagger(app);

    app.use(routes);

    app.listen(config.port, () => console.log(`🔥 ${config.applicationName}. Server running at: ${config.host}:${config.port}`));
}

main();