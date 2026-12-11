# Deploying Scheme Sathi on AWS (Lightsail Containers + Cognito + DynamoDB)

This project is packaged as a **single production Docker container** ([Dockerfile](./Dockerfile)) running an Express server (`server/`) that:
- Serves the built React + Vite frontend (`dist/`)
- Handles **Amazon Cognito** authentication via `HttpOnly` cookies (`/api/auth/*`)
- Persists citizen profiles, 28-parameter questionnaire answers, and saved schemes in **Amazon DynamoDB** (`/api/profile`, `/api/saved-schemes`)
- Proxies **Gemini Flash-Lite** chat requests server-side (`/api/chat`) so your API key is never exposed to browsers

> **Account Policy Note:** On this AWS account (`329930151387`), Organization Service Control Policies restrict deployments to **`ap-southeast-2` (Sydney)** and disallow AWS App Runner (`apprunner:*`). **Amazon Lightsail Containers (`nano` — $7/month)** is configured as the drop-in container service instead, with built-in HTTPS.

---

## Already Provisioned on AWS (`ap-southeast-2`)

1. **Amazon DynamoDB Table:** `scheme_sathi_users` (`ACTIVE`, Partition Key: `userId` `String`)
2. **Amazon Cognito User Pool:** `ap-southeast-2_awdV7L29I` (`email` + `name` required, email verification enabled)
3. **Amazon Cognito App Client:** `13ilh28e3mgv1qf96i7odntmg8` (`scheme-sathi-app`, public client, `ALLOW_USER_PASSWORD_AUTH` + `ALLOW_REFRESH_TOKEN_AUTH` enabled)
4. **Scoped IAM User:** `scheme-sathi-lightsail-db` with inline policy `SchemeSathiDynamoDBTableOnly` allowing only `dynamodb:GetItem`, `dynamodb:PutItem`, and `dynamodb:UpdateItem` on `scheme_sathi_users`
5. **Amazon Lightsail Container Service:** `scheme-sathi` (`nano`, `0.25 vCPU / 512 MB RAM`, state `READY`)
   - Live HTTPS endpoint: `https://scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com/`

---

## Remaining Steps to Finish Deployment

### 1. Build & Push the Container Image to Lightsail

Make sure the AWS CLI and `lightsailctl` are installed and you are logged in (`~/.local/bin` in `PATH`):

```bash
export PATH="$HOME/.local/bin:$PATH"

# Build linux/amd64 container image
docker build --platform linux/amd64 -t scheme-sathi:latest .

# Push image to Lightsail (note the returned image tag, e.g. :scheme-sathi.latest.1)
aws lightsail push-container-image \
  --service-name scheme-sathi \
  --label latest \
  --image scheme-sathi:latest \
  --region ap-southeast-2
```

> **Tip if push times out on slow connections:** Alternatively, push `scheme-sathi:latest` to an **Amazon ECR** repository in `ap-southeast-2` (Docker push handles chunked retries well), enable private ECR pull access on the Lightsail service, and reference the ECR image URI in the deployment.

### 2. Create Scoped Access Key & Deploy Container

Generate an access key for `scheme-sathi-lightsail-db` (without committing it anywhere), write a temporary deployment JSON, deploy, and delete the temp file:

```bash
# 1. Create access key for the scoped DynamoDB IAM user
aws iam create-access-key --user-name scheme-sathi-lightsail-db

# 2. Check the pushed image name (e.g. :scheme-sathi.latest.1)
aws lightsail get-container-images --service-name scheme-sathi --region ap-southeast-2
```

Create `/tmp/deploy.json` (replace `<IMAGE_REF>`, `<AK>`, `<SK>`, and optionally add `"GEMINI_API_KEY": "..."`):

```json
{
  "containers": {
    "scheme-sathi": {
      "image": "<IMAGE_REF>",
      "ports": { "8080": "HTTP" },
      "environment": {
        "NODE_ENV": "production",
        "PORT": "8080",
        "AWS_REGION": "ap-southeast-2",
        "COGNITO_USER_POOL_ID": "ap-southeast-2_awdV7L29I",
        "COGNITO_CLIENT_ID": "13ilh28e3mgv1qf96i7odntmg8",
        "DYNAMODB_TABLE_NAME": "scheme_sathi_users",
        "GEMINI_MODEL": "gemini-3.5-flash-lite",
        "GEMINI_API_KEY": "<YOUR_GEMINI_API_KEY>",
        "AWS_ACCESS_KEY_ID": "<AK>",
        "AWS_SECRET_ACCESS_KEY": "<SK>"
      }
    }
  },
  "publicEndpoint": {
    "containerName": "scheme-sathi",
    "containerPort": 8080,
    "healthCheck": {
      "healthyThreshold": 2,
      "unhealthyThreshold": 3,
      "timeoutSeconds": 5,
      "intervalSeconds": 30,
      "path": "/health",
      "successCodes": "200"
    }
  }
}
```

Deploy and remove the temporary JSON file:

```bash
aws lightsail create-container-service-deployment \
  --service-name scheme-sathi \
  --region ap-southeast-2 \
  --cli-input-json file:///tmp/deploy.json

rm -f /tmp/deploy.json
```

### 3. Verify Live Endpoints

Once the deployment reaches `ACTIVE`:

```bash
curl -fsS https://scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com/health
curl -fsS https://scheme-sathi.9tspf1vpsezay.ap-southeast-2.cs.amazonlightsail.com/api/chat/status
```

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
