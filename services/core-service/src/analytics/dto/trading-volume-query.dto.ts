import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsMongoId } from 'class-validator';

export enum AnalyticsGranularity {
  Day = 'day',
  Month = 'month',
}

export class TradingVolumeQueryDto {
  @IsMongoId()
  stock_id!: string;

  @IsEnum(AnalyticsGranularity)
  granularity!: AnalyticsGranularity;

  @Type(() => Date)
  @IsDate()
  from!: Date;

  @Type(() => Date)
  @IsDate()
  to!: Date;
}
