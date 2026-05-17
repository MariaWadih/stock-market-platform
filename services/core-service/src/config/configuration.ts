export default () => ({
  port: parseInt(process.env.CORE_PORT ?? '3000', 10),
  database: {
    uri:
      process.env.MONGODB_URI ??
      'mongodb://localhost:27017/stock_market_platform',
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  },
  cache: {
    stockCatalogueTtlSeconds: parseInt(
      process.env.STOCK_CATALOGUE_CACHE_TTL_SECONDS ?? '60',
      10,
    ),
    stockPriceTtlSeconds: parseInt(
      process.env.STOCK_PRICE_CACHE_TTL_SECONDS ?? '30',
      10,
    ),
    portfolioTtlSeconds: parseInt(
      process.env.PORTFOLIO_CACHE_TTL_SECONDS ?? '30',
      10,
    ),
  },
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS ?? '60000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS ?? '120', 10),
    auth: {
      windowMs: parseInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS ?? '60000', 10),
      maxRequests: parseInt(
        process.env.AUTH_RATE_LIMIT_MAX_REQUESTS ?? '10',
        10,
      ),
    },
  },
  rabbitmq: {
    url: process.env.RABBITMQ_URL ?? 'amqp://localhost:5672',
    notificationsExchange:
      process.env.RABBITMQ_NOTIFICATIONS_EXCHANGE ?? 'notifications',
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  },
  cms: {
    adminEmail: process.env.CMS_ADMIN_EMAIL,
    adminPassword: process.env.CMS_ADMIN_PASSWORD,
    adminFullName: process.env.CMS_ADMIN_FULL_NAME,
  },
  auth: {
    otpTtlMinutes: parseInt(process.env.OTP_TTL_MINUTES ?? '10', 10),
  },
  withdrawals: {
    holdingPeriodHours: parseInt(
      process.env.WITHDRAWAL_HOLDING_PERIOD_HOURS ?? '48',
      10,
    ),
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    successUrl:
      process.env.STRIPE_SUCCESS_URL ??
      'http://localhost:3000/wallet/deposit/success',
    cancelUrl:
      process.env.STRIPE_CANCEL_URL ??
      'http://localhost:3000/wallet/deposit/cancel',
  },
});
