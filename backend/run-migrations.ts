// src/run-migrations.ts
import 'reflect-metadata';
import { AppDataSource } from './src/data-source';

async function main() {
  console.log('🔧 NODE_ENV:', process.env.NODE_ENV);
  console.log('🔧 CWD:', process.cwd());
  console.log('🔧 DATABASE_URL set:', !!process.env.DATABASE_URL);

  console.log('🔎 Migration config:', AppDataSource.options.migrations);

  await AppDataSource.initialize();
  console.log('📦 DataSource initialized');

  // DB sanity
  const ctx = await AppDataSource.query(
    `select current_database() as db, current_schema() as schema, current_user as usr`,
  );
  console.log('🧭 DB context:', ctx[0]);

  // What TypeORM thinks it has loaded
  console.log(
    '📚 Resolved migration classes:',
    AppDataSource.migrations.map((m) => m.name),
  );

  // If no files were resolved, fail fast with a clear message
  if (!AppDataSource.migrations.length) {
    console.error(
      '❌ No migration files were resolved. Check your build output and globs.',
    );
    process.exit(2);
  }

  const hasPending = await AppDataSource.showMigrations();
  console.log('⏳ Has pending migrations:', hasPending);

  const executed = await AppDataSource.runMigrations({ transaction: 'all' });
  console.log('✅ Executed migrations:', executed.map((m) => m.name));

  // Show what’s now recorded in the migrations table
  const rows = await AppDataSource.query('select * from "migrations" order by "timestamp"');
  console.log('🗂️ migrations table now has:', rows.length, 'rows');
  for (const r of rows) console.log('   •', r.name, r.timestamp);

  await AppDataSource.destroy();
  console.log('🏁 Migration run complete');
}

main().catch((err) => {
  console.error('❌ Migration failed', err);
  process.exit(1);
});
