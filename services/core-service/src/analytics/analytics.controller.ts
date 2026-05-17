import {
  Controller,
  Get,
  ParseEnumPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { CmsRole } from '../common/enums/cms-role.enum';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { DatePipe } from '../common/pipes/date.pipe';
import { ObjectIdPipe } from '../common/pipes/object-id.pipe';
import { ActiveMembersQueryDto } from './dto/active-members-query.dto';
import { AnalyticsPaginationQueryDto } from './dto/analytics-pagination-query.dto';
import { AnalyticsGranularity } from './enums/analytics-granularity.enum';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(CmsRole.Administrator, CmsRole.Analyst)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('volume')
  getTradingVolume(
    @Query('stock_id', ObjectIdPipe) stock_id: string,
    @Query('granularity', new ParseEnumPipe(AnalyticsGranularity))
    granularity: AnalyticsGranularity,
    @Query('from', DatePipe) from: Date,
    @Query('to', DatePipe) to: Date,
  ) {
    return this.analyticsService.getTradingVolume({
      stock_id,
      granularity,
      from,
      to,
    });
  }

  @Get('stocks/top')
  getTopTradedStocks(@Query() query: AnalyticsPaginationQueryDto) {
    return this.analyticsService.getTopTradedStocks(query);
  }

  @Get('aum')
  getAssetsUnderManagement() {
    return this.analyticsService.getAssetsUnderManagement();
  }

  @Get('members/active')
  getMostActiveMembers(@Query() query: ActiveMembersQueryDto) {
    return this.analyticsService.getMostActiveMembers(query);
  }

  @Get('sectors')
  getSectorAllocation() {
    return this.analyticsService.getSectorAllocation();
  }

  @Get('admin/summary')
  @Roles(CmsRole.Administrator)
  getAdministratorSummary() {
    return this.analyticsService.getAdministratorSummary();
  }

  @Get('admin/negative-wallets')
  @Roles(CmsRole.Administrator)
  getNegativeWalletAlerts() {
    return this.analyticsService.getNegativeWalletAlerts();
  }
}
