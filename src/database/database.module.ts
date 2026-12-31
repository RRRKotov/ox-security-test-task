import { Logger, Module, OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { APP_CONFIG, AppConfig, loadConfig } from '../config';
import { applySchema } from './schema';

@Module({
  providers: [
    { provide: APP_CONFIG, useFactory: loadConfig },
    {
      provide: Pool,
      inject: [APP_CONFIG],
      useFactory: async (config: AppConfig): Promise<Pool> => {
        const pool = new Pool({ connectionString: config.databaseUrl, max: 5 });
        // Without a listener, a dropped idle connection crashes the process.
        pool.on('error', (error) => new Logger('Database').error(error.message));
        await applySchema(pool);
        return pool;
      },
    },
  ],
  exports: [APP_CONFIG, Pool],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(private readonly pool: Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
