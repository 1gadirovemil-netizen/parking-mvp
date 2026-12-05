import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomInt } from 'node:crypto';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { SmsService } from './sms.service';

export interface User {
  id: string;
  phone: string;
  name: string | null;
}

export interface VerifyResponse {
  accessToken: string;
  user: User;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly redis: Redis,
    private readonly pool: Pool,
    private readonly jwtService: JwtService,
    private readonly smsService: SmsService,
  ) {}

  async requestCode(phone: string): Promise<{ ok: true }> {
    const cooldownKey = `auth:cooldown:${phone}`;
    const cooldown = await this.redis.set(cooldownKey, '1', 'EX', 60, 'NX');
    if (cooldown !== 'OK') {
      throw new HttpException(
        'Запрашивать код можно не чаще одного раза в 60 секунд',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.redis.set(`auth:code:${phone}`, code, 'EX', 300);
    await this.redis.del(`auth:attempts:${phone}`);
    await this.smsService.sendCode(phone, code);

    return { ok: true };
  }

  async verify(phone: string, code: string): Promise<VerifyResponse> {
    const codeKey = `auth:code:${phone}`;
    const attemptsKey = `auth:attempts:${phone}`;
    const storedCode = await this.redis.get(codeKey);
    if (storedCode === null) {
      throw new BadRequestException('Неверный или просроченный код');
    }

    if (storedCode !== code) {
      const attempts = await this.redis.incr(attemptsKey);
      if (attempts === 1) {
        await this.redis.expire(attemptsKey, 300);
      }
      if (attempts >= 5) {
        await this.redis.del(codeKey);
      }

      throw new BadRequestException(
        attempts >= 5
          ? 'Превышено число попыток. Запросите новый код'
          : 'Неверный или просроченный код',
      );
    }

    await this.redis.del(codeKey, attemptsKey);
    const result = await this.pool.query<User>(
      `INSERT INTO users (phone)
       VALUES ($1)
       ON CONFLICT (phone) DO UPDATE SET phone = EXCLUDED.phone
       RETURNING id, phone, name`,
      [phone],
    );
    const user = result.rows[0];
    const accessToken = await this.jwtService.signAsync({ sub: user.id });

    return { accessToken, user };
  }

  async getUserById(id: string): Promise<User> {
    const result = await this.pool.query<User>(
      'SELECT id, phone, name FROM users WHERE id = $1',
      [id],
    );
    const user = result.rows[0];
    if (!user) {
      throw new BadRequestException('Пользователь не найден');
    }
    return user;
  }
}
