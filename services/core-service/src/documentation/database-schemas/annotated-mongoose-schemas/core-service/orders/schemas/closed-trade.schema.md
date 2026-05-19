# closed-trade.schema

Source: `services/core-service/src/orders/schemas/closed-trade.schema.ts`

Annotated Mongoose schema exported for database documentation. This file is documentation only and is not compiled by TypeScript.

```ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ClosedTradeDocument = HydratedDocument<ClosedTrade>;

@Schema({ timestamps: true })
export class ClosedTrade {
  @Prop({ required: true, type: Types.ObjectId, ref: 'Member' })
  memberId!: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'Stock' })
  stockId!: Types.ObjectId;

  @Prop({ required: true, type: Types.ObjectId, ref: 'Order' })
  orderId!: Types.ObjectId;

  @Prop({ required: true, uppercase: true, trim: true })
  ticker!: string;

  @Prop({ required: true, min: 0 })
  quantity!: number;

  @Prop({ required: true, min: 0 })
  averagePurchasePrice!: number;

  @Prop({ required: true, min: 0 })
  sellPrice!: number;

  @Prop({ required: true, min: 0 })
  totalValue!: number;

  @Prop({ required: true })
  realizedProfitLoss!: number;
}

export const ClosedTradeSchema = SchemaFactory.createForClass(ClosedTrade);

ClosedTradeSchema.index({ memberId: 1, createdAt: -1 });
ClosedTradeSchema.index({ stockId: 1, createdAt: -1 });
ClosedTradeSchema.index({ orderId: 1 }, { unique: true });
```

