import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { RateLimitService } from './rate-limit.service';

interface PublicAuthBody {
  email?: unknown;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(private readonly rateLimitService: RateLimitService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const userIdentifier = this.getUserIdentifier(request);

    await this.rateLimitService.consumeIp(request, 'auth');

    if (userIdentifier) {
      await this.rateLimitService.consumeUserIdentifier(userIdentifier, 'auth');
    }

    return true;
  }

  private getUserIdentifier(request: Request): string | undefined {
    const body = request.body as PublicAuthBody | undefined;

    return typeof body?.email === 'string' ? body.email : undefined;
  }
}
