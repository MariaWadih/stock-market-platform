import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RedisCacheModule } from '../common/cache/redis-cache.module';
import { Stock, StockSchema } from '../stocks/schemas/stock.schema';
import { PortfolioController } from './portfolio.controller';
import { PortfolioEventsService } from './portfolio-events.service';
import { PortfolioService } from './portfolio.service';
import {
  PortfolioPosition,
  PortfolioPositionSchema,
} from './schemas/portfolio-position.schema';

@Module({
  imports: [
    RedisCacheModule,
    MongooseModule.forFeature([
      { name: PortfolioPosition.name, schema: PortfolioPositionSchema },
      { name: Stock.name, schema: StockSchema },
    ]),
  ],
  controllers: [PortfolioController],
  providers: [PortfolioService, PortfolioEventsService],
  exports: [PortfolioService, PortfolioEventsService],
})
export class PortfolioModule {}
