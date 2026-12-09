# Freight Quote Intake

A NestJS backend for turning freight quote emails into actionable shipment requests. See [the business workflow](BUSINESS_WORKFLOW.md) for the full demo scope and expected outcomes. The current milestone reads emails over IMAP, stores the raw email in PostgreSQL, and runs the classification step with a mock LLM client.

## Run the GreenMail demo

From the repository root, start Nest, GreenMail, and PostgreSQL with Docker Compose.

```sh
docker compose up --build
```

Compose configures the local mailbox `quotes@example.test` and sets the mock intent to `quote_request`. After startup, send one message from a second terminal.

```sh
printf '%s\r\n' \
  'From: customer@example.test' \
  'To: quotes@example.test' \
  'Subject: Air freight quote' \
  '' \
  'Please quote air freight from JFK to FRA.' \
  | curl --fail --silent --show-error --url smtp://127.0.0.1:3025 \
      --mail-from customer@example.test --mail-rcpt quotes@example.test \
      --upload-file -
```

Look for `mail_intake_result` with the database `emailId`, IMAP `uid`, and `intent: 'quote_request'` in the app logs. The worker checks the inbox again 30 seconds after each cycle ends. The health endpoint is at `http://localhost:3000/health`. Stop the demo with `docker compose down`.

The database stores the original message as `bytea` before parsing. To see the stored mail and its processing result, run the following from the repository root.

```sh
docker compose exec postgres psql -U freight -d freight_intake \
  -c 'SELECT id, uid, uid_validity, octet_length(source) AS bytes, processed_at, result FROM inbound_emails ORDER BY id;'
```

## Run Nest locally

Use Node.js 24 and npm.

```sh
npm ci
cp .env.example .env
```

Use a dedicated test mailbox that can receive external mail, with IMAP access over TLS. Set `IMAP_HOST`, `IMAP_USER`, and `IMAP_PASSWORD` in `.env`. Set `DATABASE_URL` to a PostgreSQL database for this project. Nest creates the `inbound_emails` table when intake starts. Use the IMAP password or app password supplied by your mail provider. Set `MOCK_EMAIL_INTENT` to `ignore_unrelated` or `quote_request`. The mock returns that value for every email.

```sh
npm run start:dev
```

Send a message to the test mailbox and look for a `mail_intake_result` entry with the configured intent. To see the other outcome, change `MOCK_EMAIL_INTENT`, restart the app, and send a new message. The first poll runs at startup. Subsequent polls start 30 seconds after the previous poll finishes. On the first run, existing messages in the inbox are eligible for import. The importer skips UIDs already stored for the same mailbox and `UIDVALIDITY`. After the import, the worker reads pending rows from PostgreSQL, including rows saved by previous runs.

The reader accepts messages up to 1 MiB and passes up to 32,000 characters of subject and text to the classifier. The logs record skipped input and failed attempts separately. A failed processing attempt leaves the original row pending for a later poll. Messages over 1 MiB are recorded with their UID and a skip result.

The app runs the health endpoint by itself when `IMAP_HOST` is blank. Check it with `curl --fail --silent http://localhost:3000/health`.
