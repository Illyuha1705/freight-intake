# Repository instructions

## Database

- Write PostgreSQL queries that read or change rows in native SQL. This includes repositories, seeds, and data backfills in migrations. Execute them with `DataSource.query()` or `QueryRunner.query()` and pass values as bound parameters (`$1`, `$2`, etc.).
- Use TypeORM entities to describe the schema and QueryRunner schema methods to create, alter, and drop tables, columns, and constraints in migrations.
