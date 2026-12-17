# CC Email Receiver

## Quickstart

### Prerequisites

- Node.js 20+
- Docker + Docker Compose
- Azure App Registration with Outlook permissions (`Mail.ReadWrite`, `offline_access`)
- Redirect URI registered in Azure: `http://localhost:3800/auth/outlook/callback`

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

Copy `.env.example` to `.env` and set at minimum:

- `OUTLOOK_CLIENT_ID`
- `OUTLOOK_CLIENT_SECRET`
- `OUTLOOK_TENANT_ID`
- `GMAIL_CLIENT_ID` (if using Gmail)
- `GMAIL_CLIENT_SECRET` (if using Gmail)
- `OAUTH_ENCRYPTION_KEY` (64 hex chars)

Generate an encryption key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Start local infrastructure

```bash
docker-compose up -d
docker-compose ps
```

Expected key ports:

- API: `3800`
- MariaDB: `3310`
- ElasticMQ: `9324`
- Mailpit UI: `8025`

### 4. Seed the database

```bash
npm run seed
```

### 5. Run the backend

```bash
npm run start:dev
```

Start the frontend in a separate terminal:

```bash
cd frontend && npm start
```

### 6. Connect an account and validate flow

1. Open frontend (`frontend` app) and connect an Outlook or Gmail account.
2. Send a test email into the connected mailbox.
3. Wait for poll cycle (default: 60s).
4. Open `Stored Emails` and confirm the message appears as `Incomplete`.
5. Open Mailpit at `http://localhost:8025` and verify a `[Queue Demo] ...` message appears.
6. Open the email and click `Complete` to mark it read and move it to archive.

### 7. Run integration test (queue -> Mailpit)

```bash
npm run test:integration -- --runInBand
```

This test enqueues an `EMAIL_RECEIVED` event into ElasticMQ and asserts it is relayed to Mailpit.

### 8. Useful health checks

```bash
curl -s http://localhost:3800/health | jq
curl -s http://localhost:8025/api/v1/messages | jq '.count, .messages[0].Subject'
```

If you do not have `jq`, remove the pipe and inspect raw JSON.

### Azure App Registration checklist

Use this checklist when configuring Azure for local OAuth.

- Supported account types:
  - Choose `Accounts in any organizational directory` if you want users from other Microsoft 365 tenants.
- Authentication platform:
  - Add a `Web` platform redirect URI: `http://localhost:3800/auth/outlook/callback`
  - Keep implicit grant options (`Access tokens` and `ID tokens`) disabled for this backend flow.
- Client type:
  - This service is a confidential client (backend holds a secret).
  - In `Authentication`, keep `Allow public client flows` set to `No`.
- Secret:
  - Create a client secret in `Certificates & secrets`.
  - Copy the secret value to `OUTLOOK_CLIENT_SECRET` in `.env`.
  - If a secret was ever shared, rotate it immediately.
- API permissions:
  - Add delegated `Mail.ReadWrite` and `offline_access`.
  - Grant admin consent in each tenant where required.
- Environment alignment:
  - `OUTLOOK_CLIENT_ID` matches the Azure app registration.
  - `OUTLOOK_TENANT_ID` matches your target authority (`common` for broad tenant sign-in, or a specific tenant ID).
  - `OUTLOOK_REDIRECT_URI` exactly matches the registered web redirect URI.

If you see `AADSTS700025` (`Client is public so neither client_secret nor client_assertion should be presented`), the app is configured as public client while this service is using confidential client flow.

### Google OAuth checklist

Use this checklist when configuring Gmail for local OAuth.

- Audience:
  - Choose `External` when users outside your own Google Workspace may sign in.
- OAuth client type:
  - Create an OAuth Client ID of type `Web application`.
- Authorized JavaScript origins:
  - Add `http://localhost:3800`.
  - Do not include path segments here.
- Authorized redirect URIs:
  - Add `http://localhost:3800/auth/google/callback`.
- Scopes:
  - Recommended for this queue workflow: `https://www.googleapis.com/auth/gmail.modify`.
  - Optional identity scopes: `openid`, `email`, `profile`.
- Local environment:
  - Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REDIRECT_URI` in `.env`.
  - Keep `GMAIL_REDIRECT_URI` exactly equal to the redirect URI registered in Google.
- Refresh tokens:
  - This implementation requests `access_type=offline` and `prompt=consent` to obtain refresh tokens.
- Security:
  - Never commit client secret JSON downloads.
  - If a secret was shared, rotate it in Google Cloud Console and update `.env`.

### Quick troubleshooting

- OAuth redirect mismatch:
  - Ensure Azure redirect URI exactly matches `OUTLOOK_REDIRECT_URI`.
- Google redirect/origin mismatch:
  - `Authorized JavaScript origins` must be origin-only (`http://localhost:3800`).
  - Put callback path only in `Authorized redirect URIs` (`http://localhost:3800/auth/google/callback`).
- No messages in Mailpit:
  - Confirm `SQS_RECEIVER_ENABLED=true` in `.env`.
  - Confirm ElasticMQ and Mailpit are up with `docker-compose ps`.
- Connected status but polling reports `No refresh token available`:
  - This means the stored token is no longer usable for refresh.
  - The service now marks these accounts as not connected after the next poll cycle.
  - Reconnect the account from the Accounts page.
- Outlook: `The mailbox is either inactive, soft-deleted, or is hosted on-premise`:
  - Most common cause: `OUTLOOK_TENANT_ID` does not match the tenant the account belongs to.
  - Also caused by a missing `Mail.ReadWrite` permission in the Azure app registration — verify it has not been removed from API Permissions and that admin consent is still granted.
  - On-premise Exchange mailboxes are not supported via Graph API.
- Gmail: `Gmail OAuth token missing required scope`:
  - `https://www.googleapis.com/auth/gmail.modify` is not on the OAuth consent screen.
  - Add the scope in Google Cloud Console → APIs & Services → OAuth consent screen → Data Access, then disconnect and reconnect the account.
- Same emails re-fetched every poll cycle:
  - For Gmail this is prevented by the `-label:archiveFolder` exclusion in the poll query and by the DB dedup filter.
  - For Outlook, completed emails are moved out of the poll folder on completion, excluding them from subsequent folder-scoped queries.
- Queue publish works but consume is slow:
  - Lower `SQS_WAIT_TIME_SECONDS` for local testing (for example `1`).
- API cannot start:
  - Check port conflicts (`3800`, `3310`, `9324`, `8025`).

## Architecture

```mermaid
flowchart LR
  subgraph MS["Microsoft 365 / Outlook"]
    MSBox[(Mailbox)]
    Graph[Microsoft Graph API]
  end

  subgraph Google["Google / Gmail"]
    GBox[(Mailbox)]
    GmailAPI[Gmail REST API]
  end

  subgraph Receiver[cc-email-receiver]
    Poller["EmailPollingService\ninterval poll"]
    Factory["EmailProviderFactory"]
    OutlookP["OutlookEmailProvider"]
    GmailP["GmailEmailProvider"]
    Dedup["DB dedup filter\nskip stored IDs"]
    DB[("stored_emails\nMariaDB")]
    Hydrator["fetchEmail\nhydrate body + attachments"]
    Publisher["QueueService publish"]
    Consumer["QueueReceiverService\nlong-poll SQS"]
    Relay["MailpitRelayService\nSMTP relay"]
  end

  subgraph Infra[Local Demo Infra]
    SQS[("ElasticMQ\nemail-received")]
    Mailpit[("Mailpit SMTP + UI")]
  end

  MSBox --> Graph
  GBox --> GmailAPI
  Poller --> Factory
  Factory --> OutlookP
  Factory --> GmailP
  OutlookP --> Graph
  GmailP --> GmailAPI
  OutlookP --> Poller
  GmailP --> Poller
  Poller --> Dedup
  Dedup --> DB
  Dedup --> Hydrator
  Hydrator --> Publisher
  Publisher --> SQS
  Consumer --> SQS
  Consumer --> Relay
  Relay --> Mailpit

  classDef svc fill:#e7f0ff,stroke:#4a6fa5,stroke-width:1px;
  classDef infra fill:#eef8ea,stroke:#5a8a4a,stroke-width:1px;
  class Poller,Factory,OutlookP,GmailP,Dedup,Hydrator,Publisher,Consumer,Relay svc;
  class DB,SQS,Mailpit infra;
```

### Poll Activity Diagram

```mermaid
flowchart TD
  A([Poll timer fires]) --> B[Load enabled accounts]
  B --> C{Has valid token?\nGmail: scope check included}
  C -->|No| D[Log skip and continue]
  C -->|Yes| E["Fetch unread messages\nOutlook: folder-scoped filter\nGmail: is:unread -label:archiveFolder"]
  E --> F{Messages found?}
  F -->|No| G[Account complete]
  F -->|Yes| H["Batch-query stored_emails\nfor matching message IDs"]
  H --> I{New messages\nafter dedup?}
  I -->|No| G
  I -->|Yes| J[For each new message]
  J --> K[Store header in stored_emails\ncompletedAt=null]
  K --> L[Fetch full message payload]
  L --> M[Publish EMAIL_RECEIVED to ElasticMQ\nwith pollCycleId]
  M --> N[Log message queued]
  N --> O{More messages?}
  O -->|Yes| J
  O -->|No| G
  D --> P{More accounts?}
  G --> P
  P -->|Yes| C
  P -->|No| Q([Poll cycle finished])

  M --> R[QueueReceiverService long-polls ElasticMQ]
  R --> S[Relay message to Mailpit SMTP]
  S --> T([Inspect in Mailpit UI])
  T --> U([Agent opens Stored Emails and clicks Complete])
  U --> V([Mark read + move to archive folder])
```

### Demo Flow

1. Poller fetches unread messages from provider (Outlook or Gmail).
2. Service stores headers in `stored_emails` with `completedAt = null` and publishes an `EMAIL_RECEIVED` event to ElasticMQ.
3. Queue receiver consumes events and relays them to Mailpit over SMTP.
4. Agent reviews messages in `Stored Emails` and clicks `Complete` to mark read and move to archive.

### Local Dependencies

- ElasticMQ: `http://localhost:9324`
- Mailpit SMTP: `localhost:1025`
- Mailpit UI: `http://localhost:8025`
- Frontend Mailpit link URL: `frontend/src/environments/environment.ts` (`mailpitUrl`)
