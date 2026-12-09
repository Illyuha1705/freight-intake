# Repository instructions

## Database

- Write PostgreSQL queries that read or change rows in native SQL. This includes repositories, seeds, and data backfills in migrations. Execute them with `DataSource.query()` or `QueryRunner.query()` and pass values as bound parameters (`$1`, `$2`, etc.).
- Use TypeORM entities to describe the schema and QueryRunner schema methods to create, alter, and drop tables, columns, and constraints in migrations.

## Prompt examples and test fixtures

- Write prompt examples independently of test fixtures. When they cover the same behavior, use different email wording, routes, weights, dimensions, and other concrete inputs.
- Use the test fixtures to check that the model applies the rule to new inputs.

## LLM responses

- Use JSON Schema to describe the expected model output. Return the decoded response from the LLM client with its fields as received.
- Keep raw output available to log or store before processing. Normalize values, check business rules, and prepare downstream data in the services that consume the response.
