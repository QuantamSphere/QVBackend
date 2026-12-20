"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const core_1 = require("@nestjs/core");
const swagger_1 = require("@nestjs/swagger");
const nestjs_pino_1 = require("nestjs-pino");
const api_exception_filter_1 = require("./platform/api-exception.filter");
const app_module_1 = require("./platform/app.module");
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { bufferLogs: true });
    app.useLogger(app.get(nestjs_pino_1.Logger));
    app.enableShutdownHooks();
    app.setGlobalPrefix('api/v1');
    app.enableCors({
        origin: process.env.WEB_ORIGIN ?? 'http://localhost:3000',
        credentials: true,
    });
    app.useGlobalPipes(new common_1.ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
    }));
    app.useGlobalFilters(new api_exception_filter_1.ApiExceptionFilter());
    const swaggerConfig = new swagger_1.DocumentBuilder()
        .setTitle('QuantamSphereHRportal HR API')
        .setDescription('Versioned HR API. Employee operations require server-verified sessions.')
        .setVersion('1.0.0')
        .build();
    swagger_1.SwaggerModule.setup('api/docs', app, swagger_1.SwaggerModule.createDocument(app, swaggerConfig));
    await app.listen(Number(process.env.PORT ?? 3001), '0.0.0.0');
}
void bootstrap();
//# sourceMappingURL=main.js.map