import { ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports liveness without querying PostgreSQL', () => {
    const query = jest.fn();
    const controller = new HealthController({ $queryRaw: query } as unknown as PrismaService);

    expect(controller.live()).toEqual({ status: 'ok' });
    expect(query).not.toHaveBeenCalled();
  });

  it('reports readiness only when PostgreSQL answers', async () => {
    const query = jest.fn().mockResolvedValue([{ '?column?': 1 }]);
    const controller = new HealthController({ $queryRaw: query } as unknown as PrismaService);

    await expect(controller.ready()).resolves.toEqual({ status: 'ready' });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('returns a dependency failure when PostgreSQL is unreachable', async () => {
    const query = jest.fn().mockRejectedValue(new Error('database connection detail'));
    const controller = new HealthController({ $queryRaw: query } as unknown as PrismaService);

    await expect(controller.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});