# Database Schemas

This folder contains the exported MongoDB database schema documentation and seed data for end-to-end testing.

## Contents

- `core-service-schemas.json` - collection definitions for the `stock_market_platform` MongoDB database, including fields, constraints, relationships, and indexes.
- `annotated-mongoose-schemas/core-service/` - documentation-only copies of the core service Mongoose schema files. These are saved as Markdown so they are not compiled by TypeScript.
- `seed/` - sample MongoDB collection exports with test data for the main user journeys.

## Seed Collections

The seed exports cover:

- CMS users
- members
- member status audits
- stocks
- price histories
- wallets
- wallet transactions
- wallet adjustment audits
- orders
- closed trades
- portfolio positions
- withdrawal requests
- price alerts
- negative wallet alerts

