"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
let ApiExceptionFilter = class ApiExceptionFilter {
    catch(exception, host) {
        const http = host.switchToHttp();
        const request = http.getRequest();
        const response = http.getResponse();
        const statusCode = exception instanceof common_1.HttpException
            ? exception.getStatus()
            : common_1.HttpStatus.INTERNAL_SERVER_ERROR;
        const requestId = request.id ?? request.header('x-request-id') ?? 'unavailable';
        if (request.log) {
            if (statusCode >= common_1.HttpStatus.INTERNAL_SERVER_ERROR) {
                request.log.error({ requestId, statusCode }, 'Unhandled API error');
            }
            else {
                request.log.warn({ requestId, statusCode }, 'API request rejected');
            }
        }
        response.status(statusCode).json({
            statusCode,
            message: statusCode >= common_1.HttpStatus.INTERNAL_SERVER_ERROR
                ? 'Internal server error'
                : exception instanceof common_1.HttpException
                    ? exception.message
                    : 'Request failed',
            requestId,
            timestamp: new Date().toISOString(),
        });
    }
};
exports.ApiExceptionFilter = ApiExceptionFilter;
exports.ApiExceptionFilter = ApiExceptionFilter = __decorate([
    (0, common_1.Catch)()
], ApiExceptionFilter);
//# sourceMappingURL=api-exception.filter.js.map