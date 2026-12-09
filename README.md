# Air Freight Quote Intake

A NestJS backend for turning an air freight quote request email into a shipment summary a freight coordinator can act on. See [the business workflow](BUSINESS_WORKFLOW.md) for the demo scope, decision rules, and sample emails.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run start:dev
```

Check the health endpoint from a second terminal.

```sh
curl --fail --silent http://localhost:3000/health
```

Expected response is `{"status":"ok"}`. To run the compiled application, use `npm run build` followed by `npm run start:prod`.

The current milestone provides the health endpoint and the workflow specification. Quote intake is the next implementation milestone.
