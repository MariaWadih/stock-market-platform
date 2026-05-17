# Analytics Service

Standalone FastAPI service for stock market analytics. It reads the same MongoDB database used by the core service and uses Motor with raw MongoDB aggregation pipelines.

## Run

```bash
cd services/analytics-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 3002 --reload
```

## Environment

```env
ANALYTICS_PORT=3002
MONGODB_URI=mongodb://localhost:27017/stock_market_platform
JWT_ACCESS_SECRET=replace_with_access_secret
```

Use the CMS token returned by `POST {{coreBaseUrl}}/cms/auth/login` when calling analytics endpoints.
