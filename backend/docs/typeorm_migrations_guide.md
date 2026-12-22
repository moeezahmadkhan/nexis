# TypeORM Migration Guide for NestJS + Postgres

This guide helps you manage database schema changes using TypeORM migrations in a NestJS backend with PostgreSQL.

---

## 🔧 Setup

### 1. Add `data-source.ts` at the project root:

```ts
// data-source.ts
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';

dotenv.config();

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  synchronize: false,
  logging: false,
  entities: [__dirname + '/src/**/entities/*.{ts,js}'],
  migrations: [__dirname + '/src/migrations/*.{ts,js}'],
});
```

> ✅ Make sure `.env` contains:
>
> ```env
> DATABASE_URL=postgres://user:password@localhost:5432/your_db
> ```

---

## 📦 package.json Scripts

Add the following to `package.json`:

```json
"scripts": {
  "migration:create": "ts-node ./node_modules/typeorm/cli.js migration:create src/migrations/manual",
  "migration:generate": "ts-node ./node_modules/typeorm/cli.js migration:generate -d src/data-source.ts src/migrations/InitialSchema",
  "migration:run": "ts-node ./node_modules/typeorm/cli.js migration:run -d src/data-source.ts",
  "migration:revert": "ts-node ./node_modules/typeorm/cli.js migration:revert -d src/data-source.ts"
}
```

---

## 🧪 Creating Migrations

### Auto-generate from entity changes:

```bash
npm run migration:generate
```

- Automatically creates a migration file with detected schema diffs.
- File is timestamped, e.g., `src/migrations/20240804125900-migration.ts`

### Create an empty migration manually:

```bash
npm run migration:create
```

- Write SQL or queryBuilder logic yourself inside `up()` and `down()`.

---

## 🚀 Applying Migrations

### Run all pending migrations:

```bash
npm run migration:run
```

### Rollback last migration:

```bash
npm run migration:revert
```

---

## ✅ Best Practices

- Do **not** use `synchronize: true` in production.
- Always **commit** migration files.
- Keep each migration focused (e.g., "add users table", "rename column").
- Run `generate` when changing entities.
- Run `revert` if a migration breaks and you need to roll back.

---

## 🛠 Example Migration File

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsersTable1691234567890 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
        email VARCHAR NOT NULL UNIQUE
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE users;`);
  }
}
```

---

For questions, review the [TypeORM migration docs](https://typeorm.io/migrations).

