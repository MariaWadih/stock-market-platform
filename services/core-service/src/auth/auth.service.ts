import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomInt } from 'crypto';
import { Model } from 'mongoose';
import type { SignOptions } from 'jsonwebtoken';
import { CmsUser, CmsUserDocument } from '../cms-users/schemas/cms-user.schema';
import { MemberStatus } from '../common/enums/member-status.enum';
import { OtpPurpose } from '../common/enums/otp-purpose.enum';
import { AuthenticatedUser } from '../common/types/authenticated-user';
import { Member, MemberDocument } from '../members/schemas/member.schema';
import { NotificationEventType } from '../notifications/notification-event';
import { NotificationsService } from '../notifications/notifications.service';
import { AuthResponseDto } from './dto/auth-response.dto';
import { ChangeCmsPasswordDto } from './dto/change-cms-password.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterMemberDto } from './dto/register-member.dto';
import { SetPasswordDto } from './dto/set-password.dto';
import { VerifyOtpDto } from './dto/verify-otp.dto';
import { Otp, OtpDocument } from './schemas/otp.schema';

const MINIMUM_MEMBER_AGE = 18;
const PASSWORD_SALT_ROUNDS = 12;

interface RefreshTokenPayload extends AuthenticatedUser {
  tokenUse: 'refresh';
}

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(Member.name)
    private readonly memberModel: Model<MemberDocument>,
    @InjectModel(CmsUser.name)
    private readonly cmsUserModel: Model<CmsUserDocument>,
    @InjectModel(Otp.name)
    private readonly otpModel: Model<OtpDocument>,
    private readonly jwtService: JwtService,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
  ) {}

  async registerMember(dto: RegisterMemberDto): Promise<{ message: string }> {
    this.assertAdult(dto.dateOfBirth);

    const email = dto.email.toLowerCase();
    const existingMember = await this.memberModel.exists({
      $or: [{ email }, { nationalId: dto.nationalId }],
    });

    if (existingMember) {
      throw new ConflictException(
        'A member with this email or national ID exists',
      );
    }

    const referredByCode = dto.referralCode?.trim().toUpperCase();
    if (referredByCode) {
      const referrerExists = await this.memberModel.exists({
        referralCode: referredByCode,
      });

      if (!referrerExists) {
        throw new BadRequestException('Invalid referral code');
      }
    }

    await this.memberModel.create({
      fullName: dto.fullName,
      email,
      nationalId: dto.nationalId,
      dateOfBirth: dto.dateOfBirth,
      referralCode: await this.generateUniqueReferralCode(),
      referredByCode,
    });

    await this.createOtp(email);

    return {
      message:
        'Registration started. Verify the OTP sent to your email within 10 minutes.',
    };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<{ message: string }> {
    const email = dto.email.toLowerCase();
    const otp = await this.otpModel
      .findOne({
        email,
        purpose: OtpPurpose.MemberRegistration,
        consumedAt: { $exists: false },
      })
      .sort({ createdAt: -1 });

    if (!otp) {
      throw new BadRequestException('Invalid or expired OTP');
    }

    if (otp.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('OTP has expired');
    }

    const isValid = await bcrypt.compare(dto.code, otp.codeHash);
    if (!isValid) {
      throw new BadRequestException('Invalid OTP');
    }

    await this.otpModel.updateOne(
      { _id: otp._id },
      { $set: { consumedAt: new Date() } },
    );
    await this.memberModel.updateOne(
      { email },
      { $set: { isEmailVerified: true } },
    );

    return { message: 'Email verified. You can now set your password.' };
  }

  async setPassword(dto: SetPasswordDto): Promise<{ message: string }> {
    const email = dto.email.toLowerCase();
    const member = await this.memberModel.findOne({ email });

    if (!member) {
      throw new BadRequestException('Member not found');
    }

    if (!member.isEmailVerified) {
      throw new BadRequestException(
        'Email must be verified before setting a password',
      );
    }

    const passwordHash = await bcrypt.hash(dto.password, PASSWORD_SALT_ROUNDS);
    await this.memberModel.updateOne(
      { _id: member._id },
      { $set: { passwordHash } },
    );

    return { message: 'Password set successfully' };
  }

  async loginMember(dto: LoginDto): Promise<AuthResponseDto> {
    const member = await this.memberModel.findOne({
      email: dto.email.toLowerCase(),
    });

    if (!member?.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!member.isEmailVerified) {
      throw new UnauthorizedException('Email is not verified');
    }

    if (member.status === MemberStatus.Suspended) {
      throw new UnauthorizedException('Member account is suspended');
    }

    const isValid = await bcrypt.compare(dto.password, member.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.signMember(member);
  }

  async loginCmsUser(dto: LoginDto): Promise<AuthResponseDto> {
    const cmsUser = await this.cmsUserModel.findOne({
      email: dto.email.toLowerCase(),
      isActive: true,
    });

    if (!cmsUser) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isValid = await bcrypt.compare(dto.password, cmsUser.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return this.signCmsUser(cmsUser);
  }

  async refresh(dto: RefreshTokenDto): Promise<AuthResponseDto> {
    const payload = await this.jwtService
      .verifyAsync<RefreshTokenPayload>(dto.refreshToken, {
        secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
      })
      .catch(() => {
        throw new UnauthorizedException('Invalid refresh token');
      });

    if (
      payload.tokenUse !== 'refresh' ||
      !payload.sub ||
      !payload.email ||
      !payload.type
    ) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (payload.type === 'member') {
      const member = await this.memberModel.findById(payload.sub);

      if (
        !member?.refreshTokenHash ||
        member.status === MemberStatus.Suspended
      ) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      const isValid = await bcrypt.compare(
        dto.refreshToken,
        member.refreshTokenHash,
      );
      if (!isValid) {
        throw new UnauthorizedException('Invalid refresh token');
      }

      return this.signMember(member);
    }

    const cmsUser = await this.cmsUserModel.findById(payload.sub);

    if (!cmsUser?.refreshTokenHash || !cmsUser.isActive) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const isValid = await bcrypt.compare(
      dto.refreshToken,
      cmsUser.refreshTokenHash,
    );
    if (!isValid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    return this.signCmsUser(cmsUser);
  }

  async changeCmsPassword(
    user: AuthenticatedUser,
    dto: ChangeCmsPasswordDto,
  ): Promise<AuthResponseDto> {
    if (user.type !== 'cms') {
      throw new UnauthorizedException('Only CMS users can change CMS password');
    }

    const cmsUser = await this.cmsUserModel.findById(user.sub);

    if (!cmsUser?.isActive) {
      throw new UnauthorizedException('Invalid CMS user');
    }

    const isValid = await bcrypt.compare(
      dto.currentPassword,
      cmsUser.passwordHash,
    );
    if (!isValid) {
      throw new UnauthorizedException('Invalid current password');
    }

    cmsUser.passwordHash = await bcrypt.hash(
      dto.newPassword,
      PASSWORD_SALT_ROUNDS,
    );
    cmsUser.mustChangePassword = false;
    await cmsUser.save();

    return this.signCmsUser(cmsUser);
  }

  private async createOtp(email: string): Promise<void> {
    const code = randomInt(100000, 999999).toString();
    const codeHash = await bcrypt.hash(code, PASSWORD_SALT_ROUNDS);
    const otpTtlMinutes =
      this.configService.getOrThrow<number>('auth.otpTtlMinutes');
    const expiresAt = new Date(Date.now() + otpTtlMinutes * 60 * 1000);

    await this.otpModel.create({
      email,
      purpose: OtpPurpose.MemberRegistration,
      codeHash,
      expiresAt,
    });

    await this.notificationsService.publish({
      type: NotificationEventType.OtpCreated,
      occurredAt: new Date().toISOString(),
      payload: {
        email,
        code,
        expiresInMinutes: otpTtlMinutes,
      },
    });
  }

  private assertAdult(dateOfBirth: Date): void {
    const today = new Date();
    const minimumBirthDate = new Date(
      today.getFullYear() - MINIMUM_MEMBER_AGE,
      today.getMonth(),
      today.getDate(),
    );

    if (dateOfBirth > minimumBirthDate) {
      throw new BadRequestException('Member must be at least 18 years old');
    }
  }

  private async signMember(member: MemberDocument): Promise<AuthResponseDto> {
    const payload: AuthenticatedUser = {
      sub: member.id,
      email: member.email,
      type: 'member',
    };
    const accessToken = await this.signAccessToken(payload);
    const refreshToken = await this.signRefreshToken(payload);

    await this.memberModel.updateOne(
      { _id: member._id },
      {
        $set: {
          refreshTokenHash: await bcrypt.hash(
            refreshToken,
            PASSWORD_SALT_ROUNDS,
          ),
        },
      },
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: member.id,
        email: member.email,
        fullName: member.fullName,
        type: 'member',
        shouldPromptWalletFunding: !member.hasFundedWallet,
      },
    };
  }

  private async signCmsUser(
    cmsUser: CmsUserDocument,
  ): Promise<AuthResponseDto> {
    const payload: AuthenticatedUser = {
      sub: cmsUser.id,
      email: cmsUser.email,
      type: 'cms',
      role: cmsUser.role,
      mustChangePassword: cmsUser.mustChangePassword,
    };
    const accessToken = await this.signAccessToken(payload);
    const refreshToken = await this.signRefreshToken(payload);

    await this.cmsUserModel.updateOne(
      { _id: cmsUser._id },
      {
        $set: {
          refreshTokenHash: await bcrypt.hash(
            refreshToken,
            PASSWORD_SALT_ROUNDS,
          ),
        },
      },
    );

    return {
      accessToken,
      refreshToken,
      user: {
        id: cmsUser.id,
        email: cmsUser.email,
        fullName: cmsUser.fullName,
        type: 'cms',
        role: cmsUser.role,
        mustChangePassword: cmsUser.mustChangePassword,
      },
    };
  }

  private signAccessToken(payload: AuthenticatedUser): Promise<string> {
    return this.jwtService.signAsync(payload);
  }

  private signRefreshToken(payload: AuthenticatedUser): Promise<string> {
    const expiresIn = this.configService.getOrThrow<string>(
      'jwt.refreshExpiresIn',
    ) as SignOptions['expiresIn'];

    return this.jwtService.signAsync(
      {
        ...payload,
        tokenUse: 'refresh',
      } satisfies RefreshTokenPayload,
      {
        secret: this.configService.getOrThrow<string>('jwt.refreshSecret'),
        expiresIn,
      },
    );
  }

  private async generateUniqueReferralCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = randomBytes(5).toString('hex').toUpperCase();
      const existingMember = await this.memberModel.exists({
        referralCode: code,
      });

      if (!existingMember) {
        return code;
      }
    }

    throw new ConflictException('Could not generate a unique referral code');
  }
}
