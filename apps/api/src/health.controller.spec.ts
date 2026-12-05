import { Test, TestingModule } from '@nestjs/testing';
import { Pool } from 'pg';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  let healthController: HealthController;
  const pool = {
    query: jest.fn().mockResolvedValue({ rows: [{ '?column?': 1 }] }),
  };

  beforeEach(async () => {
    pool.query.mockClear();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: Pool, useValue: pool }],
    }).compile();

    healthController = app.get<HealthController>(HealthController);
  });

  it('checks the database and returns its health status', async () => {
    await expect(healthController.checkDatabase()).resolves.toEqual({
      db: 'ok',
    });
    expect(pool.query).toHaveBeenCalledWith('SELECT 1');
  });
});
