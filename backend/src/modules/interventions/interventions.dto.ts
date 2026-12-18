import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PriceType, QuoteItemKind } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsUUID, Length, MaxLength, Min, ValidateNested } from 'class-validator';

export const INCIDENT_TYPES = ['CUSTOMER_ABSENT', 'VEHICLE_NOT_FOUND', 'ACCESS_IMPOSSIBLE', 'DIFFERENT_BREAKDOWN', 'INTERVENTION_IMPOSSIBLE', 'DANGEROUS_SITUATION'] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];

export class NoteDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class QuoteLineDto {
  @ApiProperty({ enum: ['SERVICE', 'PARTS', 'EXTRA', 'DISTANCE', 'TRAVEL'] }) @IsIn(['SERVICE', 'PARTS', 'EXTRA', 'DISTANCE', 'TRAVEL']) kind: QuoteItemKind;
  @ApiProperty() @IsString() @Length(2, 160) label: string;
  @ApiProperty() @IsNumber() @Min(0.01) quantity: number;
  @ApiProperty({ description: 'Prix unitaire TTC en centimes (réglé sur place)' }) @IsInt() @Min(0) unitPriceCents: number;
}

export class ProposeQuoteDto {
  @ApiProperty({ description: 'Justification obligatoire (REG-023)' }) @IsString() @Length(5, 1000) reason: string;
  @ApiPropertyOptional({ enum: PriceType }) @IsOptional() @IsEnum(PriceType) priceType?: PriceType;
  @ApiProperty({ type: [QuoteLineDto] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => QuoteLineDto) items: QuoteLineDto[];
}

export class IncidentDto {
  @ApiProperty({ enum: INCIDENT_TYPES }) @IsIn(INCIDENT_TYPES as unknown as string[]) type: IncidentType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class TrackingDto {
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() heading?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() speed?: number;
}

export class ProofDto {
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('4', { each: true }) photoIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsLatitude() lat?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() lng?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class CompleteDto extends NoteDto {
  @ApiPropertyOptional({ type: ProofDto, description: 'Obligatoire pour un remorquage : preuve de livraison' })
  @IsOptional() @ValidateNested() @Type(() => ProofDto) delivery?: ProofDto;
  @ApiPropertyOptional({ description: 'Montant TTC réglé en espèces par le client (centimes). Par défaut : prix convenu. Jamais supérieur au prix convenu.' })
  @IsOptional() @IsInt() @Min(0) finalPriceCents?: number;
}
