import { Module } from '@nestjs/common';
import { PublicadorOutbox } from './publicador-outbox.service';

/** Publica en RabbitMQ los eventos que ms-academico dejó en la tabla outbox (T1223-M). */
@Module({ providers: [PublicadorOutbox] })
export class OutboxModule {}
