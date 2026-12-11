# Deploying Scheme Sathi on AWS (Lightsail Containers + Cognito + DynamoDB)

This project is packaged as a **single production Docker container** ([Dockerfile](./Dockerfile)) running an Express server (`server/`) that:
- Serves the built React + Vite frontend (`dist/`) with gzip/brotli compression (`compression`)
- Handles **Amazon Cognito** authentication via `HttpOnly` cookies (`/api/auth/*`)
- Persists citizen profiles, 28-parameter questionnaire answers, and saved schemes in **Amazon DynamoDB** (`/api/profile`, `/api/saved-schemes`)
- Proxies **Gemini Flash-Lite** chat requests server-side (`/api/chat`) so your API key is never exposed to browsers

> **Account Policy Constraints (`329930151387`):**
> - **Region lock (SCP `p-miblsxf1`):** Only **`ap-southeast-2` (Sydney)** is enabled. Other regions (`ap-south-1`, `us-east-1`, etc.) return `AccessDeniedException`.
> - **App Runner blocked (SCP `p-4d2xy7w9`):** `apprunner:*` is explicitly denied. **Amazon Lightsail Containers (`nano` — $7/month)** is used instead, with built-in HTTPS.
> - **CloudFront:** Requires an AWS Support account-verification ticket before `CreateDistribution` works on this account.

---

## Live AWS Resources (`ap-southeast-2`)

1. **Live App URL:** `https://scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com/`
2. **Amazon Lightsail Container Service:** `scheme-sathi` (`nano`, `0.25 vCPU / 512 MB RAM`, container name `scheme-sathi`, port `8080`)
3. **Amazon DynamoDB Table:** `scheme_sathi_users` (`ACTIVE`, Partition Key: `userId` `String`)
4. **Amazon Cognito User Pool:** `ap-southeast-2_awdV7L29I` (`email` + `name` required, email verification enabled)
5. **Amazon Cognito App Client:** `13ilh28e3mgv1qf96i7odntmg8` (`scheme-sathi-app`, public client — no client secret; `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_REFRESH_TOKEN_AUTH`, `ALLOW_USER_AUTH`, `ALLOW_USER_SRP_AUTH` enabled)
6. **Scoped IAM User for Container → DynamoDB:** `scheme-sathi-lightsail-db` with inline policy `SchemeSathiDynamoDBTableOnly` allowing only `dynamodb:GetItem`, `dynamodb:PutItem`, and `dynamodb:UpdateItem` on `arn:aws:dynamodb:ap-southeast-2:329930151387:table/scheme_sathi_users`

---

## Runtime Environment Variables (Injected in Lightsail Deployment)

The container expects these runtime env vars (do **not** hardcode secrets in `Dockerfile` or git):
- `NODE_ENV=production`
- `PORT=8080`
- `AWS_REGION=ap-southeast-2`
- `COGNITO_USER_POOL_ID=ap-southeast-2_awdV7L29I`
- `COGNITO_CLIENT_ID=13ilh28e3mgv1qf96i7odntmg8`
- `DYNAMODB_TABLE_NAME=scheme_sathi_users`
- `GEMINI_MODEL=gemini-3.5-flash-lite`
- `GEMINI_API_KEY=<secret>`
- `AWS_ACCESS_KEY_ID=<secret from scheme-sathi-lightsail-db>`
- `AWS_SECRET_ACCESS_KEY=<secret from scheme-sathi-lightsail-db>`

---

## Prerequisites for an Agent / Teammate on a Fresh Machine

1. **Docker** running locally (capable of `--platform linux/amd64`).
2. **AWS CLI v2** authenticated to account `329930151387` (`aws sts get-caller-identity`).
3. **`lightsailctl` plugin** installed in `PATH` (required by `aws lightsail push-container-image`):
   ```bash
   mkdir -p "$HOME/.local/bin"
   curl -fsSL "https://s3.us-west-2.amazonaws.com/lightsailctl/latest/linux-amd64/lightsailctl" -o "$HOME/.local/bin/lightsailctl"
   chmod +x "$HOME/.local/bin/lightsailctl"
   ```

---

## Redeploying Code Updates to Lightsail (Preserves Existing Secrets)

Run this exact sequence to rebuild, push, and redeploy **without overwriting** existing `GEMINI_API_KEY` or DynamoDB credentials stored in the active Lightsail deployment:

```bash
set -e
export PATH="$HOME/.local/bin:$PATH"
R=ap-southeast-2

# 1. Build linux/amd64 container image
docker build --platform linux/amd64 -t scheme-sathi:latest .

# 2. Push image to Lightsail and capture the new tag (e.g. :scheme-sathi.latest.3)
PUSH_OUT=$(aws lightsail push-container-image \
  --service-name scheme-sathi \
  --label latest \
  --image scheme-sathi:latest \
  --region "$R")
IMAGE_REF=$(echo "$PUSH_OUT" | grep -oE ':scheme-sathi\.latest\.[0-9]+' | tail -n 1)

# 3. Clone current deployment config, swap ONLY the image tag, and ensure 5s healthCheck
DEPLOY_FILE="/tmp/lightsail_redeploy_$$.json"
aws lightsail get-container-services --service-name scheme-sathi --region "$R" --output json \
  | python3 -c "
import json, sys
dep = json.load(sys.stdin)['containerServices'][0]['currentDeployment']
dep['containers']['scheme-sathi']['image'] = '$IMAGE_REF'
ep = dep['publicEndpoint']
ep['healthCheck'] = {
  'healthyThreshold': 2,
  'unhealthyThreshold': 3,
  'timeoutSeconds': 3,
  'intervalSeconds': 5,
  'path': '/health',
  'successCodes': '200',
}
print(json.dumps({
  'containers': {
    'scheme-sathi': {
      'image': dep['containers']['scheme-sathi']['image'],
      'ports': dep['containers']['scheme-sathi']['ports'],
      'environment': dep['containers']['scheme-sathi']['environment'],
    }
  },
  'publicEndpoint': ep,
}))
" > "$DEPLOY_FILE"

# 4. Trigger rolling zero-downtime deployment and delete temp file
aws lightsail create-container-service-deployment \
  --service-name scheme-sathi \
  --region "$R" \
  --cli-input-json "file://$DEPLOY_FILE"
rm -f "$DEPLOY_FILE"
```

### Verify After Deployment (`~2-3 min`)

```bash
URL="https://scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com"
curl -fsS "$URL/health"
curl -fsS "$URL/api/chat/status"
```

Expected `/health`:
`{"ok":true,"services":{"cognito":true,"dynamodb":true,"gemini":true}}`

---

## Updating Env Vars / Rotating Secrets

- **To update `GEMINI_API_KEY` or `GEMINI_MODEL`:** Use the same `get-container-services` script above and update `dep['containers']['scheme-sathi']['environment']['GEMINI_API_KEY']` before calling `create-container-service-deployment` (or edit directly in **AWS Console → Lightsail → Containers → `scheme-sathi` → Deployments → Modify your deployment**).
- **To rotate DynamoDB keys:** Create a new access key for `scheme-sathi-lightsail-db`, deploy the updated `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` to Lightsail, then delete the old access key.

---

## Optional: CloudFront CDN (Always Free up to 1 TB/mo)

Once AWS Support verifies the account for CloudFront (`Your account must be verified before you can add new CloudFront resources`), create a distribution pointing to `scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com` (`https-only`, `TLSv1.2`):
- **`/assets/*`, `/*.jpg`, `/*.png`, `/*.svg`:** `Managed-CachingOptimized` (`658327ea-f89d-4fab-a63d-7e88639e58f6`), `Compress: true`
- **`/api/*`:** `Managed-CachingDisabled` (`4135ea2d-6df8-44a3-9df3-4b5a84be39ad`) + `Managed-AllViewerExceptHostHeader` (`b689b0a8-53d0-40ab-baf2-68738e2966ac`), `Compress: false` (keeps SSE streaming unbuffered)
- **Default (`*`):** `Managed-CachingDisabled` + `Managed-AllViewerExceptHostHeader`, `Compress: true`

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
