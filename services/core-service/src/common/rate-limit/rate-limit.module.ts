import { Module } from '@nestjs/common';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { RateLimitService } from './rate-limit.service';

@Module({
  providers: [AuthRateLimitGuard, RateLimitService],
  exports: [AuthRateLimitGuard, RateLimitService],
})
export class RateLimitModule {}
