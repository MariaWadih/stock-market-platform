import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { RedisCacheService } from '../common/cache/redis-cache.service';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { roundMoney } from '../common/utils/money.util';
import { Stock, StockDocument } from '../stocks/schemas/stock.schema';
import {
  PortfolioPosition,
  PortfolioPositionDocument,
} from './schemas/portfolio-position.schema';
import { PortfolioEventsService } from './portfolio-events.service';

export interface PortfolioHoldingSummary {
  id: string;
  stockId: unknown;
  ticker: string;
  companyName?: string;
  sector?: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  marketValue: number;
  unrealizedProfitLoss: number;
}

export interface PortfolioSummary {
  totalMarketValue: number;
  holdings: PortfolioHoldingSummary[];
}

@Injectable()
export class PortfolioService {
  private readonly portfolioTtlSeconds: number;

  constructor(
    @InjectModel(PortfolioPosition.name)
    private readonly portfolioPositionModel: Model<PortfolioPositionDocument>,
    @InjectModel(Stock.name)
    private readonly stockModel: Model<StockDocument>,
    private readonly portfolioEventsService: PortfolioEventsService,
    private readonly cacheService: RedisCacheService,
    configService: ConfigService,
  ) {
    this.portfolioTtlSeconds = configService.getOrThrow<number>(
      'cache.portfolioTtlSeconds',
    );
  }

  async getMyPortfolio(user: AuthenticatedUser) {
    if (user.type !== 'member') {
      throw new ForbiddenException(
        'Only members can access portfolio endpoints',
      );
    }

    const memberId = new Types.ObjectId(user.sub);
    const cacheKey = this.portfolioCacheKey(memberId);
    const cached = await this.cacheService.get<PortfolioSummary>(cacheKey);

    if (cached) {
      return cached;
    }

    const summary = await this.buildPortfolioSummary(memberId);

    await this.cacheService.set(cacheKey, summary, this.portfolioTtlSeconds);

    return summary;
  }

  async publishPortfolioUpdated(memberId: Types.ObjectId): Promise<void> {
    await this.evictPortfolioSummary(memberId);

    const summary = await this.buildPortfolioSummary(memberId);

    this.portfolioEventsService.emitPortfolioUpdated({
      memberId: memberId.toString(),
      totalMarketValue: summary.totalMarketValue,
      occurredAt: new Date().toISOString(),
    });
  }

  async evictPortfolioSummariesForStock(
    stockId: Types.ObjectId,
  ): Promise<void> {
    const positions = await this.portfolioPositionModel
      .find({ stockId, quantity: { $gt: 0 } })
      .select('memberId')
      .exec();
    const memberIds = [
      ...new Set(positions.map((position) => position.memberId.toString())),
    ];

    await this.cacheService.delete(
      ...memberIds.map((memberId) => this.portfolioCacheKey(memberId)),
    );
  }

  private async buildPortfolioSummary(
    memberId: Types.ObjectId,
  ): Promise<PortfolioSummary> {
    const positions = await this.portfolioPositionModel
      .find({ memberId, quantity: { $gt: 0 } })
      .sort({ ticker: 1 });
    const stockIds = positions.map((position) => position.stockId);
    const stocks = await this.stockModel.find({ _id: { $in: stockIds } });
    const stockById = new Map(
      stocks.map((stock) => [
        stock._id.toString(),
        {
          currentPrice: stock.currentPrice,
          companyName: stock.companyName,
          sector: stock.sector,
        },
      ]),
    );

    const holdings = positions.map((position) => {
      const stock = stockById.get(position.stockId.toString());
      const currentPrice = stock?.currentPrice ?? position.averagePrice;
      const marketValue = roundMoney(position.quantity * currentPrice);
      const unrealizedProfitLoss = roundMoney(
        (currentPrice - position.averagePrice) * position.quantity,
      );

      return {
        id: position.id,
        stockId: position.stockId,
        ticker: position.ticker,
        companyName: stock?.companyName,
        sector: stock?.sector,
        quantity: position.quantity,
        averagePrice: position.averagePrice,
        currentPrice,
        marketValue,
        unrealizedProfitLoss,
      };
    });
    const totalMarketValue = roundMoney(
      holdings.reduce((sum, holding) => sum + holding.marketValue, 0),
    );

    return { totalMarketValue, holdings };
  }

  private async evictPortfolioSummary(memberId: Types.ObjectId): Promise<void> {
    await this.cacheService.delete(this.portfolioCacheKey(memberId));
  }

  private portfolioCacheKey(memberId: string | Types.ObjectId): string {
    return `portfolio:summary:${memberId.toString()}`;
  }
}
