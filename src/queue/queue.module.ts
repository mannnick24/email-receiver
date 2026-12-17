import { Module } from '@nestjs/common';
import { MailpitRelayService } from './mailpit-relay.service';
import { QueueReceiverService } from './queue-receiver.service';
import { QueueService } from './queue.service';

@Module({
  providers: [QueueService, MailpitRelayService, QueueReceiverService],
  exports: [QueueService],
})
export class QueueModule {}
