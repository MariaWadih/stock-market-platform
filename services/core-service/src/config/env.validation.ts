import { plainToInstance, Type } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

class CoreEnvironmentVariables {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  CORE_PORT = 3000;

  @IsString()
  @IsNotEmpty()
  MONGODB_URI!: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST = 'localhost';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT = 6379;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  STOCK_CATALOGUE_CACHE_TTL_SECONDS = 60;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  STOCK_PRICE_CACHE_TTL_SECONDS = 30;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  PORTFOLIO_CACHE_TTL_SECONDS = 30;

  @Type(() => Number)
  @IsInt()
  @Min(1000)
  RATE_LIMIT_WINDOW_MS = 60000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_MAX_REQUESTS = 120;

  @Type(() => Number)
  @IsInt()
  @Min(1000)
  AUTH_RATE_LIMIT_WINDOW_MS = 60000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_MAX_REQUESTS = 10;

  @IsString()
  @IsNotEmpty()
  RABBITMQ_URL!: string;

  @IsString()
  @IsNotEmpty()
  RABBITMQ_NOTIFICATIONS_EXCHANGE = 'notifications';

  @IsString()
  @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  JWT_ACCESS_EXPIRES_IN = '15m';

  @IsEmail()
  @IsOptional()
  CMS_ADMIN_EMAIL?: string;

  @IsString()
  @MinLength(8)
  @IsOptional()
  CMS_ADMIN_PASSWORD?: string;

  @IsString()
  @IsOptional()
  CMS_ADMIN_FULL_NAME?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  OTP_TTL_MINUTES = 10;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  WITHDRAWAL_HOLDING_PERIOD_HOURS = 48;

  @IsString()
  @IsOptional()
  STRIPE_SECRET_KEY?: string;

  @IsString()
  @IsOptional()
  STRIPE_WEBHOOK_SECRET?: string;

  @IsString()
  @IsOptional()
  STRIPE_SUCCESS_URL = 'http://localhost:3000/wallet/deposit/success';

  @IsString()
  @IsOptional()
  STRIPE_CANCEL_URL = 'http://localhost:3000/wallet/deposit/cancel';
}

export function validateEnvironment(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const validatedConfig = plainToInstance(CoreEnvironmentVariables, config, {
    enableImplicitConversion: true,
    exposeDefaultValues: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(errors.toString());
  }

  return validatedConfig as unknown as Record<string, unknown>;
}
