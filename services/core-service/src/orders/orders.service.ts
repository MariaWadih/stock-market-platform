import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { OrderType } from '../common/enums/order-type.enum';
import { TransactionStatus } from '../common/enums/transaction-status.enum';
import { TransactionType } from '../common/enums/transaction-type.enum';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { roundMoney } from '../common/utils/money.util';
import { Member, MemberDocument } from '../members/schemas/member.schema';
import { NotificationEventType } from '../notifications/notification-event';
import { NotificationsService } from '../notifications/notifications.service';
import { PortfolioEventsService } from '../portfolio/portfolio-events.service';
import {
  PortfolioPosition,
  PortfolioPositionDocument,
} from '../portfolio/schemas/portfolio-position.schema';
import { Stock, StockDocument } from '../stocks/schemas/stock.schema';
import {
  WalletTransaction,
  WalletTransactionDocument,
} from '../wallet/schemas/wallet-transaction.schema';
import { Wallet, WalletDocument } from '../wallet/schemas/wallet.schema';
import { CreateOrderDto } from './dto/create-order.dto';
import {
  ClosedTrade,
  ClosedTradeDocument,
} from './schemas/closed-trade.schema';
import { Order, OrderDocument } from './schemas/order.schema';

@Injectable()
export class OrdersService {
  constructor(
    @InjectConnection()
    private readonly connection: Connection,
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @InjectModel(ClosedTrade.name)
    private readonly closedTradeModel: Model<ClosedTradeDocument>,
    @InjectModel(PortfolioPosition.name)
    private readonly portfolioPositionModel: Model<PortfolioPositionDocument>,
    @InjectModel(Wallet.name)
    private readonly walletModel: Model<WalletDocument>,
    @InjectModel(WalletTransaction.name)
    private readonly walletTransactionModel: Model<WalletTransactionDocument>,
    @InjectModel(Stock.name)
    private readonly stockModel: Model<StockDocument>,
    @InjectModel(Member.name)
    private readonly memberModel: Model<MemberDocument>,
    private readonly notificationsService: NotificationsService,
    private readonly portfolioEventsService: PortfolioEventsService,
  ) {}

  async buy(user: AuthenticatedUser, dto: CreateOrderDto) {
    this.assertMember(user);
    const memberId = new Types.ObjectId(user.sub);
    const session = await this.connection.startSession();
    let order: OrderDocument | undefined;
    let trade:
      | {
          side: 'buy';
          ticker: string;
          quantity: number;
          price: number;
          totalValue: number;
        }
      | undefined;

    try {
      await session.withTransaction(async () => {
        const stock = await this.stockModel
          .findOne({
            _id: dto.stockId,
            isListed: true,
          })
          .session(session);

        if (!stock) {
          throw new NotFoundException('Listed stock not found');
        }

        const totalValue = roundMoney(stock.currentPrice * dto.quantity);
        const wallet = await this.walletModel.findOneAndUpdate(
          { memberId, balance: { $gte: totalValue } },
          { $inc: { balance: -totalValue } },
          { returnDocument: 'after', session },
        );

        if (!wallet) {
          throw new BadRequestException('Insufficient wallet balance');
        }

        order = await new this.orderModel({
          memberId,
          stockId: stock._id,
          ticker: stock.ticker,
          type: OrderType.Buy,
          quantity: dto.quantity,
          price: stock.currentPrice,
          totalValue,
        }).save({ session });

        await this.applyBuyToPosition(memberId, stock, dto.quantity, session);
        await new this.walletTransactionModel({
          memberId,
          walletId: wallet._id,
          type: TransactionType.Buy,
          status: TransactionStatus.Completed,
          amount: totalValue,
          stockId: stock._id,
          orderId: order._id,
          description: `Bought ${dto.quantity} shares of ${stock.ticker}`,
        }).save({ session });

        trade = {
          side: 'buy',
          ticker: stock.ticker,
          quantity: dto.quantity,
          price: stock.currentPrice,
          totalValue,
        };
      });
    } finally {
      await session.endSession();
    }

    if (!order || !trade) {
      throw new BadRequestException('Buy order was not completed');
    }

    await this.publishTradeExecuted(memberId, {
      ...trade,
    });
    await this.publishPortfolioUpdated(memberId);

    return order;
  }

  async sell(user: AuthenticatedUser, dto: CreateOrderDto) {
    this.assertMember(user);
    const memberId = new Types.ObjectId(user.sub);
    const session = await this.connection.startSession();
    let order: OrderDocument | undefined;
    let trade:
      | {
          side: 'sell';
          ticker: string;
          quantity: number;
          price: number;
          totalValue: number;
          realizedProfitLoss: number;
        }
      | undefined;

    try {
      await session.withTransaction(async () => {
        const stock = await this.stockModel
          .findById(dto.stockId)
          .session(session);

        if (!stock) {
          throw new NotFoundException('Stock not found');
        }

        const position = await this.portfolioPositionModel
          .findOne({
            memberId,
            stockId: stock._id,
            quantity: { $gte: dto.quantity },
          })
          .session(session);

        if (!position) {
          throw new BadRequestException('Insufficient shares for sell order');
        }

        const totalValue = roundMoney(stock.currentPrice * dto.quantity);
        const realizedProfitLoss = roundMoney(
          (stock.currentPrice - position.averagePrice) * dto.quantity,
        );
        const averagePurchasePrice = position.averagePrice;
        const wallet = await this.walletModel.findOneAndUpdate(
          { memberId },
          {
            $inc: { balance: totalValue },
            $setOnInsert: { memberId },
          },
          { upsert: true, returnDocument: 'after', session },
        );

        if (!wallet) {
          throw new NotFoundException('Wallet not found');
        }

        order = await new this.orderModel({
          memberId,
          stockId: stock._id,
          ticker: stock.ticker,
          type: OrderType.Sell,
          quantity: dto.quantity,
          price: stock.currentPrice,
          totalValue,
          realizedProfitLoss,
        }).save({ session });

        await this.applySellToPosition(position, dto.quantity, session);
        await new this.closedTradeModel({
          memberId,
          stockId: stock._id,
          orderId: order._id,
          ticker: stock.ticker,
          quantity: dto.quantity,
          averagePurchasePrice,
          sellPrice: stock.currentPrice,
          totalValue,
          realizedProfitLoss,
        }).save({ session });
        await new this.walletTransactionModel({
          memberId,
          walletId: wallet._id,
          type: TransactionType.Sell,
          status: TransactionStatus.Completed,
          amount: totalValue,
          stockId: stock._id,
          orderId: order._id,
          description: `Sold ${dto.quantity} shares of ${stock.ticker}`,
        }).save({ session });

        trade = {
          side: 'sell',
          ticker: stock.ticker,
          quantity: dto.quantity,
          price: stock.currentPrice,
          totalValue,
          realizedProfitLoss,
        };
      });
    } finally {
      await session.endSession();
    }

    if (!order || !trade) {
      throw new BadRequestException('Sell order was not completed');
    }

    await this.publishTradeExecuted(memberId, {
      ...trade,
    });
    await this.publishPortfolioUpdated(memberId);

    return order;
  }

  async listMyOrders(user: AuthenticatedUser) {
    this.assertMember(user);

    return this.orderModel
      .find({ memberId: new Types.ObjectId(user.sub) })
      .sort({ createdAt: -1 });
  }

  async listMyClosedTrades(user: AuthenticatedUser) {
    this.assertMember(user);

    return this.closedTradeModel
      .find({ memberId: new Types.ObjectId(user.sub) })
      .sort({ createdAt: -1 });
  }

  private async applyBuyToPosition(
    memberId: Types.ObjectId,
    stock: StockDocument,
    quantity: number,
    session: ClientSession,
  ): Promise<void> {
    const position = await this.portfolioPositionModel
      .findOne({
        memberId,
        stockId: stock._id,
      })
      .session(session);

    if (!position) {
      await new this.portfolioPositionModel({
        memberId,
        stockId: stock._id,
        ticker: stock.ticker,
        quantity,
        averagePrice: stock.currentPrice,
      }).save({ session });
      return;
    }

    const totalCost =
      position.averagePrice * position.quantity + stock.currentPrice * quantity;
    const newQuantity = position.quantity + quantity;
    position.quantity = newQuantity;
    position.averagePrice = roundMoney(totalCost / newQuantity);
    position.ticker = stock.ticker;
    await position.save({ session });
  }

  private async applySellToPosition(
    position: PortfolioPositionDocument,
    quantity: number,
    session: ClientSession,
  ): Promise<void> {
    const remainingQuantity = position.quantity - quantity;

    if (remainingQuantity <= 0) {
      const result = await this.portfolioPositionModel.deleteOne(
        { _id: position._id, quantity: { $gte: quantity } },
        { session },
      );

      if (result.deletedCount === 0) {
        throw new BadRequestException('Insufficient shares for sell order');
      }

      return;
    }

    const result = await this.portfolioPositionModel.updateOne(
      { _id: position._id, quantity: { $gte: quantity } },
      { $inc: { quantity: -quantity } },
      { session, runValidators: true },
    );

    if (result.modifiedCount === 0) {
      throw new BadRequestException('Insufficient shares for sell order');
    }
  }

  private assertMember(user: AuthenticatedUser): void {
    if (user.type !== 'member') {
      throw new ForbiddenException('Only members can place orders');
    }
  }

  private async publishTradeExecuted(
    memberId: Types.ObjectId,
    trade: {
      side: 'buy' | 'sell';
      ticker: string;
      quantity: number;
      price: number;
      totalValue: number;
      realizedProfitLoss?: number;
    },
  ): Promise<void> {
    const member = await this.memberModel
      .findById(memberId)
      .select('email fullName')
      .orFail(() => new NotFoundException('Member not found'))
      .exec();

    await this.notificationsService.publish({
      type: NotificationEventType.TradeExecuted,
      occurredAt: new Date().toISOString(),
      payload: {
        email: member.email,
        fullName: member.fullName,
        ...trade,
      },
    });
  }

  private async publishPortfolioUpdated(
    memberId: Types.ObjectId,
  ): Promise<void> {
    const positions = await this.portfolioPositionModel
      .find({ memberId, quantity: { $gt: 0 } })
      .select('stockId quantity')
      .exec();

    if (positions.length === 0) {
      this.portfolioEventsService.emitPortfolioUpdated({
        memberId: memberId.toString(),
        totalMarketValue: 0,
        occurredAt: new Date().toISOString(),
      });
      return;
    }

    const stocks = await this.stockModel
      .find({ _id: { $in: positions.map((position) => position.stockId) } })
      .select('currentPrice')
      .exec();
    const priceByStockId = new Map(
      stocks.map((stock) => [stock._id.toString(), stock.currentPrice]),
    );
    const totalMarketValue = roundMoney(
      positions.reduce((total, position) => {
        const currentPrice = priceByStockId.get(position.stockId.toString());

        return total + position.quantity * (currentPrice ?? 0);
      }, 0),
    );

    this.portfolioEventsService.emitPortfolioUpdated({
      memberId: memberId.toString(),
      totalMarketValue,
      occurredAt: new Date().toISOString(),
    });
  }
}
