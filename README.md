# Stock Market Platform

Backend assignment implementation using a NestJS core service, standalone FastAPI analytics service, and optional notification worker:

- `services/core-service`: main API on port `3000`
- `services/analytics-service`: analytics API on port `3002`
- `services/notification-service`: notification worker/API on port `3001`

Local infrastructure expected:

- MongoDB on `localhost:27017`
- Redis on `localhost:6379`
- RabbitMQ on `localhost:5672`
- Gmail account with an app password for transactional email delivery

Copy `.env.example` to each service `.env` file as needed before starting the services. The shared example includes the core service, analytics service, notification service, MongoDB, Redis, RabbitMQ, JWT, Gmail, Stripe, cache, and rate-limit settings.

## Run Locally

Install dependencies for each service:

```bash
cd services/core-service
npm install

cd ../analytics-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt

cd ../notification-service
npm install
```

Start the core service:

```bash
cd services/core-service
npm run start:dev
```

Start the notification service:

```bash
cd services/notification-service
npm run start:dev
```

Start the analytics service:

```bash
cd services/analytics-service
uvicorn app.main:app --host 0.0.0.0 --port 3002 --reload
```

## Services

The core service owns authentication, members, CMS users, stocks, wallet, orders, portfolio, price alerts, Stripe integration, and event publishing.

The analytics service owns `/analytics/*` endpoints, validates the same CMS JWT tokens as the core service, and reads MongoDB directly with Motor aggregation pipelines.

The notification service consumes RabbitMQ notification events and sends transactional emails.

Notification emails are sent through Gmail SMTP for OTP delivery, wallet credits, trade execution confirmations, price alerts, and CMS account provisioning. Set `GMAIL_USER`, `GMAIL_APP_PASSWORD`, and `EMAIL_FROM` before running the notification service.

Wallet deposits use Stripe Checkout. Members create a checkout session through `/wallet/deposit/checkout`, and balances are credited only after the signed Stripe webhook confirms a paid checkout session.

The core service applies Redis-backed sliding-window rate limiting to public authentication endpoints.
