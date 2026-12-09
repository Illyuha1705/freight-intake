import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { DatabaseModule } from './database/database.module.js';
import { EmailIntakeModule } from './email-intake/email-intake.module.js';

@Module({
  imports: [DatabaseModule, EmailIntakeModule],
  controllers: [AppController],
})
export class AppModule {}
