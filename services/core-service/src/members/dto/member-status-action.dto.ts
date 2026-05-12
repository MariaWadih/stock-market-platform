import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class MemberStatusActionDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(5)
  reason!: string;
}
