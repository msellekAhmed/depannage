import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Gearbox, Motorisation, VehicleType } from '@prisma/client';
import { IsEmail, IsEnum, IsInt, IsLatitude, IsLongitude, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';

export class VehicleDto {
  @ApiProperty({ enum: VehicleType }) @IsEnum(VehicleType) type: VehicleType;
  @ApiProperty() @IsString() @Length(1, 60) brand: string;
  @ApiProperty() @IsString() @Length(1, 60) model: string;
  @ApiPropertyOptional({ description: 'Recommandée (format SIV AA-123-AA ou FNI)' })
  @IsOptional() @IsString() @Matches(/^[A-Z0-9 -]{4,12}$/i, { message: 'Immatriculation invalide' }) plate?: string;
  @ApiProperty({ enum: Motorisation }) @IsEnum(Motorisation) motorisation: Motorisation;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1950) @Max(2100) year?: number;
  @ApiPropertyOptional({ enum: Gearbox }) @IsOptional() @IsEnum(Gearbox) gearbox?: Gearbox;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) comments?: string;
}

export class UpdateMeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 80) firstName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 80) lastName?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) homeAddress?: string;
  @ApiPropertyOptional() @IsOptional() @IsLatitude() homeLat?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() homeLng?: number;
}
