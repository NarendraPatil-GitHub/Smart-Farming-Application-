import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  extensionsFilters: ['postgis'],
  dbCredentials: {
    user: process.env.SQL_ADMIN_USER,
    password: process.env.SQL_ADMIN_PASSWORD,
    database: process.env.SQL_DB_NAME || 'postgres',
    host: process.env.SQL_HOST || 'localhost',
    ssl: false,
  },
});
