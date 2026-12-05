import { Controller, Get } from '@nestjs/common';
import { Pool } from 'pg';

@Controller('health')
export class HealthController {
  constructor(private readonly pool: Pool) {}

  @Get('db')
  async checkDatabase(): Promise<{ db: 'ok' }> {
    await this.pool.query('SELECT 1');
    return { db: 'ok' };
  }
}
