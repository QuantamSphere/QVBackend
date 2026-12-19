"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const health_controller_1 = require("./health.controller");
describe('HealthController', () => {
    it('reports liveness without querying PostgreSQL', () => {
        const query = jest.fn();
        const controller = new health_controller_1.HealthController({ $queryRaw: query });
        expect(controller.live()).toEqual({ status: 'ok' });
        expect(query).not.toHaveBeenCalled();
    });
    it('reports readiness only when PostgreSQL answers', async () => {
        const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
        const controller = new health_controller_1.HealthController({ $queryRaw: query });
        await expect(controller.ready()).resolves.toEqual({ status: 'ready' });
        expect(query).toHaveBeenCalledTimes(1);
    });
    it('returns a dependency failure when PostgreSQL is unreachable', async () => {
        const query = jest.fn().mockRejectedValue(new Error('database connection detail'));
        const controller = new health_controller_1.HealthController({ $queryRaw: query });
        await expect(controller.ready()).rejects.toBeInstanceOf(common_1.ServiceUnavailableException);
    });
});
//# sourceMappingURL=health.controller.spec.js.map