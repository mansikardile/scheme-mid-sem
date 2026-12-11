# Deploying Scheme Sathi on AWS (Lightsail Containers + Cognito + DynamoDB)

This project is packaged as a **single production Docker container** ([Dockerfile](./Dockerfile)) running an Express server (`server/`) that:
- Serves the built React + Vite frontend (`dist/`) with gzip/brotli compression (`compression`)
- Handles **Amazon Cognito** authentication via `HttpOnly` cookies (`/api/auth/*`)
- Persists citizen profiles, 28-parameter questionnaire answers, and saved schemes in **Amazon DynamoDB** (`/api/profile`, `/api/saved-schemes`)
- Proxies **Gemini Flash-Lite** chat requests server-side (`/api/chat`) so your API key is never exposed to browsers

> **Account Policy Note:** On this AWS account (`329930151387`), Organization Service Control Policies restrict deployments to **`ap-southeast-2` (Sydney)** and disallow AWS App Runner (`apprunner:*`). **Amazon Lightsail Containers (`nano` — $7/month)** is configured instead, with built-in HTTPS.

---

## Live AWS Resources (`ap-southeast-2`)

1. **Live App URL:** `https://scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com/`
2. **Amazon Lightsail Container Service:** `scheme-sathi` (`nano`, `0.25 vCPU / 512 MB RAM`)
3. **Amazon DynamoDB Table:** `scheme_sathi_users` (`ACTIVE`, Partition Key: `userId` `String`)
4. **Amazon Cognito User Pool:** `ap-southeast-2_awdV7L29I` (`email` + `name` required, email verification enabled)
5. **Amazon Cognito App Client:** `13ilh28e3mgv1qf96i7odntmg8` (`scheme-sathi-app`, public client, `ALLOW_USER_PASSWORD_AUTH` + `ALLOW_REFRESH_TOKEN_AUTH` enabled)
6. **Scoped IAM User:** `scheme-sathi-lightsail-db` with inline policy `SchemeSathiDynamoDBTableOnly` (`dynamodb:GetItem`, `PutItem`, `UpdateItem` on `scheme_sathi_users` only)

---

## Redeploying Code Updates to Lightsail

```bash
export PATH="$HOME/.local/bin:$PATH"

# 1. Build linux/amd64 container image
docker build --platform linux/amd64 -t scheme-sathi:latest .

# 2. Push image to Lightsail (note the returned tag, e.g. :scheme-sathi.latest.3)
aws lightsail push-container-image \
  --service-name scheme-sathi \
  --label latest \
  --image scheme-sathi:latest \
  --region ap-southeast-2
```

Then update the Lightsail container deployment to use the new `:scheme-sathi.latest.<N>` image tag via the Lightsail console (keeping existing environment variables intact) or `aws lightsail create-container-service-deployment` with `healthCheck.intervalSeconds = 5` (`healthyThreshold: 2`, `timeoutSeconds: 3`) for faster ~10s health-check activation.

### Optional: CloudFront CDN (Always Free up to 1 TB/mo)
If you want to reduce India → Sydney latency on static assets using CloudFront, first open a quick verification ticket in **AWS Support** to enable CloudFront on this account (`Your account must be verified before you can add new CloudFront resources`), then point a CloudFront distribution at `scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com` (`CachingOptimized` on `/assets/*`, `CachingDisabled` + `AllViewerExceptHostHeader` on `/api/*` and default).

---

## Local Development

```bash
cp .env.example .env
# Fill in COGNITO_*, DYNAMODB_TABLE_NAME, AWS_REGION=ap-southeast-2, AWS credentials, and GEMINI_API_KEY

# Terminal 1: Backend API (port 8080)
npm run dev:server

# Terminal 2: Vite Frontend (port 5173, proxies /api -> 8080)
npm run dev
```

Or test the full production container locally:

```bash
docker compose up --build
# Open http://localhost:8080
```
