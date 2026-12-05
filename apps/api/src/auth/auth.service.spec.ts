import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { AuthService } from './auth.service';
import { SmsService } from './sms.service';

describe('AuthService', () => {
  let authService: AuthService;
  const redis = {
    del: jest.fn(),
    expire: jest.fn(),
    get: jest.fn(),
    incr: jest.fn(),
    set: jest.fn(),
  };
  const pool = { query: jest.fn() };
  const jwtService = { signAsync: jest.fn() };
  const smsService = { sendCode: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: Redis, useValue: redis },
        { provide: Pool, useValue: pool },
        { provide: JwtService, useValue: jwtService },
        { provide: SmsService, useValue: smsService },
      ],
    }).compile();

    authService = module.get(AuthService);
  });

  it('verifies a code, creates the user and returns a token', async () => {
    const user = { id: 'user-id', phone: '+79991234567', name: null };
    redis.get.mockResolvedValue('123456');
    pool.query.mockResolvedValue({ rows: [user] });
    jwtService.signAsync.mockResolvedValue('signed-token');

    await expect(
      authService.verify('+79991234567', '123456'),
    ).resolves.toEqual({ accessToken: 'signed-token', user });
    expect(redis.del).toHaveBeenCalledWith(
      'auth:code:+79991234567',
      'auth:attempts:+79991234567',
    );
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT (phone)'),
      ['+79991234567'],
    );
    expect(jwtService.signAsync).toHaveBeenCalledWith({ sub: 'user-id' });
  });

  it('rejects an incorrect code', async () => {
    redis.get.mockResolvedValue('123456');
    redis.incr.mockResolvedValue(1);

    await expect(
      authService.verify('+79991234567', '000000'),
    ).rejects.toThrow('Неверный или просроченный код');
    expect(redis.expire).toHaveBeenCalledWith(
      'auth:attempts:+79991234567',
      300,
    );
    expect(pool.query).not.toHaveBeenCalled();
  });

  it('deletes the code after five incorrect attempts', async () => {
    redis.get.mockResolvedValue('123456');
    redis.incr.mockResolvedValue(5);

    await expect(
      authService.verify('+79991234567', '000000'),
    ).rejects.toThrow('Превышено число попыток');
    expect(redis.del).toHaveBeenCalledWith('auth:code:+79991234567');
  });

  it('rejects a code request during the cooldown', async () => {
    redis.set.mockResolvedValue(null);

    await expect(
      authService.requestCode('+79991234567'),
    ).rejects.toThrow('Запрашивать код можно не чаще одного раза в 60 секунд');
    expect(redis.set).toHaveBeenCalledWith(
      'auth:cooldown:+79991234567',
      '1',
      'EX',
      60,
      'NX',
    );
    expect(smsService.sendCode).not.toHaveBeenCalled();
  });
});
