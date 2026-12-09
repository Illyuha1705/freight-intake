import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { EmailIntakeModule } from './email-intake/email-intake.module.js';

@Module({
  imports: [EmailIntakeModule],
  controllers: [AppController],
})
export class AppModule {}
