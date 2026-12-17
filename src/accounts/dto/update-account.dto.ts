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

export class UpdateAccountDto {
  @IsOptional()
  @IsInt()
  @IsPositive()
  orgId?: number;

  @IsOptional()
  @IsEmail()
  emailAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  displayName?: string;

  @IsOptional()
  @IsInt()
  @IsPositive()
  providerId?: number;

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

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
}
