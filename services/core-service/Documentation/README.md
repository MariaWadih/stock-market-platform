# Documentation

This folder contains the required submission documentation for the Stock Market Platform.

## Contents

- `.env.example`: environment variable template for the core service, analytics service, and notification service.
- `architecture-decisions.md`: system architecture, MongoDB transaction deployment, document modeling, and email delivery decisions.
- `database-schemas/core-service-schemas.json`: documented MongoDB collections, fields, and indexes.
- `database-schemas/seed/`: sample MongoDB collection exports for end-to-end local testing.
- `postman/Stock Market Platform.postman_collection.json`: Postman collection organized by service and domain, with saved success/error examples.

## Local Test Order

1. Start MongoDB, Redis, and RabbitMQ.
2. Start `services/core-service`.
3. Start `services/analytics-service` when testing analytics flows.
4. Start `services/notification-service` when testing notification flows.
5. Import the Postman collection.
6. Set `coreBaseUrl` to `http://localhost:3000`.
7. Set `analyticsBaseUrl` to `http://localhost:3002`.
8. Set `notificationBaseUrl` to `http://localhost:3001` when testing the notification service health endpoint.
9. Login as a member or CMS user and paste the returned access token into `memberAccessToken` or `cmsAccessToken`.

The collection is organized by service. Core service requests exercise business workflows and public authentication rate limiting. Analytics service requests call the standalone FastAPI service with the CMS token returned by the core service.

Wallet deposits are Stripe-only. Use the checkout endpoint to create a Stripe session, then use Stripe CLI or Dashboard test webhooks to send `checkout.session.completed` to `/wallet/deposit/webhook`.

## Notification Testing

The core service publishes RabbitMQ events for OTP delivery, wallet credit confirmations, trade execution confirmations, price alerts, and CMS account provisioning.

The notification service consumes those events from the `notifications` exchange and sends email through Gmail SMTP. A Gmail address with 2-Step Verification enabled and an app password are required. Set `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and `EMAIL_FROM`.
