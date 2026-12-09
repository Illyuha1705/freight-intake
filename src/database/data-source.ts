import { DataSource } from 'typeorm';
import { databaseOptions } from './database-options.js';

const url = process.env.DATABASE_URL?.trim();
if (!url) {
  throw new Error('DATABASE_URL is required for migrations and seeds');
}

export default new DataSource(databaseOptions(url));
