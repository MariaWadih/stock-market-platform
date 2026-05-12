import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AuthRateLimitGuard } from '../common/rate-limit/auth-rate-limit.guard';
import type { AuthenticatedUser } from '../common/types/authenticated-user';
import { AuthService } from './auth.service';
import { ChangeCmsPasswordDto } from './dto/change-cms-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterMemberDto } from './dto/register-member.dto';
import { SetPasswordDto } from './dto/set-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';

@Controller()
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('auth/register')
  @UseGuards(AuthRateLimitGuard)
  registerMember(@Body() dto: RegisterMemberDto) {
    return this.authService.registerMember(dto);
  }

  @Post('auth/verify-otp')
  @UseGuards(AuthRateLimitGuard)
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  @Post('auth/set-password')
  @UseGuards(AuthRateLimitGuard)
  setPassword(@Body() dto: SetPasswordDto) {
    return this.authService.setPassword(dto);
  }

  @Post('auth/login')
  @UseGuards(AuthRateLimitGuard)
  loginMember(@Body() dto: LoginDto) {
    return this.authService.loginMember(dto);
  }

  @Post('cms/auth/login')
  @UseGuards(AuthRateLimitGuard)
  loginCmsUser(@Body() dto: LoginDto) {
    return this.authService.loginCmsUser(dto);
  }

  @Post('auth/refresh')
  @UseGuards(AuthRateLimitGuard)
  refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refresh(dto);
  }

  @Post('cms/auth/change-password')
  @UseGuards(JwtAuthGuard)
  changeCmsPassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangeCmsPasswordDto,
  ) {
    return this.authService.changeCmsPassword(user, dto);
  }
}
