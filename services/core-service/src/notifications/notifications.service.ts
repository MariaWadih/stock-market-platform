import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Channel, ChannelModel, connect } from 'amqplib';
import { NotificationEvent } from '../common/types/notification-event';

@Injectable()
export class NotificationsService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private connection?: ChannelModel;
  private channel?: Channel;
  private connectingPromise?: Promise<Channel>;
  private isShuttingDown = false;
  private readonly exchange: string;

  constructor(private readonly configService: ConfigService) {
    this.exchange = this.configService.getOrThrow<string>(
      'rabbitmq.notificationsExchange',
    );
  }

  async publish(event: NotificationEvent): Promise<void> {
    const channel = await this.getChannel();
    const routingKey = event.type;
    const payload = Buffer.from(JSON.stringify(event));

    channel.publish(this.exchange, routingKey, payload, {
      contentType: 'application/json',
      persistent: true,
    });
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
  }

  private async getChannel(): Promise<Channel> {
    if (this.channel) {
      return this.channel;
    }

    if (!this.connectingPromise) {
      this.connectingPromise = this.connectChannel().finally(() => {
        this.connectingPromise = undefined;
      });
    }

    return this.connectingPromise;
  }

  private async connectChannel(): Promise<Channel> {
    const connection = await connect(
      this.configService.getOrThrow<string>('rabbitmq.url'),
    );
    const channel = await connection.createChannel();

    connection.on('error', (error) => {
      this.logger.error('RabbitMQ connection error', error);
    });
    connection.on('close', () => {
      this.logger.warn('RabbitMQ connection closed');
      this.clearConnection(connection, channel);
    });
    channel.on('error', (error) => {
      this.logger.error('RabbitMQ channel error', error);
    });
    channel.on('close', () => {
      this.logger.warn('RabbitMQ channel closed');
      this.clearConnection(connection, channel);
    });

    await channel.assertExchange(this.exchange, 'topic', {
      durable: true,
    });

    this.connection = connection;
    this.channel = channel;

    this.logger.log(`Connected to RabbitMQ exchange ${this.exchange}`);
    return channel;
  }

  private clearConnection(connection: ChannelModel, channel: Channel): void {
    if (this.isShuttingDown) {
      return;
    }

    if (this.channel === channel) {
      this.channel = undefined;
    }

    if (this.connection === connection) {
      this.connection = undefined;
    }
  }
}
