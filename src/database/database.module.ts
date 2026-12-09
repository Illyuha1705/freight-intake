import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './database-options.js';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => {
        const url = process.env.DATABASE_URL?.trim();
        return {
          ...databaseOptions(url),
          manualInitialization: !url,
          retryAttempts: 1,
        };
      },
    }),
  ],
})
export class DatabaseModule {}
