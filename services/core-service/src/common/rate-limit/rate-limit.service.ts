import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Redis } from 'ioredis';
import { randomUUID } from 'node:crypto';

export type RateLimitPolicy = 'default' | 'auth';

interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
}

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_start = tonumber(ARGV[2])
local max_requests = tonumber(ARGV[3])
local window_ms = tonumber(ARGV[4])
local member = ARGV[5]

redis.call('ZREMRANGEBYSCORE', key, '-inf', window_start)
local count = redis.call('ZCARD', key)

if count >= max_requests then
  return 0
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window_ms)
return 1
`;

@Injectable()
export class RateLimitService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly policies: Record<RateLimitPolicy, RateLimitOptions>;

  constructor(configService: ConfigService) {
    this.policies = {
      default: {
        windowMs: configService.getOrThrow<number>('rateLimit.windowMs'),
        maxRequests: configService.getOrThrow<number>('rateLimit.maxRequests'),
      },
      auth: {
        windowMs: configService.getOrThrow<number>('rateLimit.auth.windowMs'),
        maxRequests: configService.getOrThrow<number>(
          'rateLimit.auth.maxRequests',
        ),
      },
    };

    this.redis = new Redis({
      host: configService.getOrThrow<string>('redis.host'),
      port: configService.getOrThrow<number>('redis.port'),
    });
  }

  onModuleDestroy(): void {
    this.redis.disconnect();
  }

  async consumeIp(request: Request, policy: RateLimitPolicy): Promise<void> {
    await this.consume(`ip:${this.getIpAddress(request)}`, policy);
  }

  async consumeUserIdentifier(
    identifier: string,
    policy: RateLimitPolicy,
  ): Promise<void> {
    await this.consume(`user:${identifier.toLowerCase().trim()}`, policy);
  }

  private async consume(
    keySuffix: string,
    policy: RateLimitPolicy,
  ): Promise<void> {
    const options = this.policies[policy];
    const now = Date.now();
    const windowStart = now - options.windowMs;
    const key = `ratelimit:${policy}:${keySuffix}`;

    const allowed = await this.redis.eval(
      SLIDING_WINDOW_SCRIPT,
      1,
      key,
      String(now),
      String(windowStart),
      String(options.maxRequests),
      String(options.windowMs),
      `${now}:${randomUUID()}`,
    );

    if (allowed === 0) {
      throw new HttpException(
        'Rate limit exceeded',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private getIpAddress(request: Request): string {
    return request.ip ?? request.socket.remoteAddress ?? 'unknown';
  }
}
