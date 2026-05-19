## System Architecture

The platform is organized as a service-oriented backend system with clear ownership boundaries between transactional business operations, analytics, and asynchronous notifications.

The Core Service is implemented with NestJS and owns the main business workflows: authentication, member management, CMS user management, stock catalogue operations, wallet operations, withdrawals, orders, portfolio management, price alerts, caching, rate limiting, and payment integration. This service is the authoritative writer for business data and enforces validation, authorization, role separation, and financial consistency.

Analytics is implemented as a dedicated FastAPI service. It reads from the same MongoDB database and exposes reporting endpoints using raw aggregation pipelines. Separating analytics from transactional workflows keeps aggregation-heavy reporting logic isolated from member-facing operations and allows the analytics API to evolve independently.

Notifications are handled by a dedicated NestJS Notification Service. The Core Service publishes domain events to RabbitMQ, and the Notification Service consumes those events and sends transactional emails. This decouples email delivery from critical business transactions so user-facing actions are not blocked by SMTP latency or temporary email-provider failures.

Redis is used for low-latency caching and rate limiting. Stock catalogue data, current stock prices, and portfolio summaries are cached with configurable TTLs and invalidated when the related business events occur. Authentication endpoints use Redis-backed rate limiting to protect public flows from abuse.

Stripe Checkout is used for wallet deposits. Deposit requests are first recorded as pending transactions, and wallet balances are credited only after a verified Stripe webhook confirms a successful payment. This prevents wallet credits from relying on client-side redirects.

## MongoDB Deployment and Transactions

MongoDB is expected to run as a replica set because buy and sell orders use multi-document transactions. These workflows update wallets, wallet transactions, orders, portfolio positions, and closed trades atomically, preventing partial financial state if any step fails.

## Embedded vs Referenced Documents

The platform primarily uses referenced documents because the main entities have independent lifecycles and are queried across multiple workflows.

Members, wallets, orders, portfolio positions, stocks, withdrawal requests, wallet transactions, CMS users, and audit records are stored in separate collections and linked through ObjectId references. This avoids duplicating mutable financial data such as wallet balances, stock prices, member status, and portfolio quantities.

References support independent updates to members, wallets, stocks, and CMS users. They also support financial auditability for orders, withdrawals, wallet transactions, and manual wallet adjustments, and they allow analytics pipelines to aggregate across orders, stocks, wallets, and portfolio positions.

Historical transaction records also store event-specific snapshots such as ticker, price, quantity, total value, and descriptions. These fields preserve the financial meaning of the event even if related stock or member records change later.

This design keeps current operational data normalized while preserving immutable transaction context for audit, reporting, and user history.

## Email Delivery

The platform uses Gmail SMTP through Nodemailer for transactional email delivery. This provides real email delivery through an authenticated Gmail account and app password.

SendGrid was attempted first, but registration could not be completed because phone number verification was not accepted. Mailgun and AWS SES were also reviewed, but their setup requirements could not be completed reliably within the assignment timeline.

Gmail SMTP was selected as the reliable working provider for the final implementation. The Notification Service uses it for OTP verification, wallet credit confirmation, trade execution confirmation, price alerts, CMS account provisioning, and withdrawal review updates.
