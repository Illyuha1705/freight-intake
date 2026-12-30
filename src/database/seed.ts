import dataSource from './data-source.js';
import { seedDemoEmail } from './seeds/demo-email.seed.js';

await dataSource.initialize();
const queryRunner = dataSource.createQueryRunner();
try {
  await queryRunner.startTransaction();
  await seedDemoEmail(queryRunner, process.argv.includes('--thread') ? 'thread' : 'default');
  await queryRunner.commitTransaction();
} catch (error) {
  if (queryRunner.isTransactionActive) {
    await queryRunner.rollbackTransaction();
  }
  throw error;
} finally {
  await queryRunner.release();
  await dataSource.destroy();
}
