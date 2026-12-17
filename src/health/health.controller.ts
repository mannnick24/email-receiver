import { Controller, Get } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { QueueService } from '../queue/queue.service';

@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly queueService: QueueService,
  ) {}

  @Get()
  async check(): Promise<Record<string, string | boolean>> {
    const dbOk = this.dataSource.isInitialized;
    let dbPing = false;
    try {
      await this.dataSource.query('SELECT 1');
      dbPing = true;
    } catch {
      dbPing = false;
    }

    const sqsOk = await this.queueService.isReachable();

    return {
      status: dbPing && sqsOk ? 'ok' : 'degraded',
      db: dbPing ? 'ok' : 'unreachable',
      sqs: sqsOk ? 'ok' : 'unreachable',
    };
  }
}
