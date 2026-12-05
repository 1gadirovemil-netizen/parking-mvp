import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendCode(phone: string, code: string): Promise<void> {
    const mode = this.configService.getOrThrow<string>('SMS_MODE');
    if (mode !== 'console') {
      throw new Error(`Unsupported SMS_MODE: ${mode}`);
    }

    this.logger.log(`SMS code for ${phone}: ${code}`);
  }
}
