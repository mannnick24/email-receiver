import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateAccountDto {
  @IsInt()
  @IsPositive()
  orgId!: number;

  @IsEmail()
  emailAddress!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  displayName?: string;

  @IsInt()
  @IsPositive()
  providerId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  pollFolder?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  archiveFolder?: string;

  @IsOptional()
  @IsInt()
  @Min(10)
  pollIntervalSeconds?: number;
}
