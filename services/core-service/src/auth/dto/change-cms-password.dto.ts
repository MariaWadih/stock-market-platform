import { IsString, MinLength } from 'class-validator';

export class ChangeCmsPasswordDto {
  @IsString()
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}
