import { Express } from 'express';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import swaggerDocument from './swagger.json';


const options: swaggerJsdoc.Options = {
    definition: swaggerDocument,
    apis: ['./src/routes.ts'],
};

const swaggerSpec = swaggerJsdoc(options);

export async function setupSwagger(app: Express) {
    app.use('/swagger', (_, res) => res.json(swaggerDocument));
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

export { swaggerSpec }
