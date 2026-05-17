# Documentation

This folder contains the required submission documentation for the Stock Market Platform.

## Contents

- `.env.example`: environment variable template for the core service and notification service.
- `database-schemas/core-service-schemas.json`: documented MongoDB collections, fields, and indexes.
- `seed-data/core-service-seed-data.json`: sample data for end-to-end local testing.
- `postman/stock-market-platform.postman_collection.json`: Postman collection organized by service and domain, with saved success/error examples.

## Local Test Order

1. Start MongoDB, Redis, and RabbitMQ.
2. Start `services/core-service`.
3. Start `services/notification-service` when testing notification flows.
4. Import the Postman collection.
5. Set `coreBaseUrl` to `http://localhost:3000`.
6. Set `notificationBaseUrl` to `http://localhost:3001` when testing the notification service health endpoint.
7. Login as a member or CMS user and paste the returned access token into `memberAccessToken` or `cmsAccessToken`.

The collection is written against the core service. Public authentication endpoints exercise the Redis-backed sliding-window rate limiter.

Wallet deposits are Stripe-only. Use the checkout endpoint to create a Stripe session, then use Stripe CLI or Dashboard test webhooks to send `checkout.session.completed` to `/wallet/deposit/webhook`.

Wallet deposits are Stripe-only. Use the checkout endpoint to create a Stripe session, then use Stripe CLI or Dashboard test webhooks to send `checkout.session.completed` to `/wallet/deposit/webhook`.

## Notification Testing

The core service publishes RabbitMQ events for OTP delivery, wallet credit confirmations, trade execution confirmations, price alerts, and CMS account provisioning.

The notification service consumes those events from the `notifications` exchange and sends email through Gmail SMTP. A Gmail address with 2-Step Verification enabled and an app password are required. Set `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and `EMAIL_FROM`.
