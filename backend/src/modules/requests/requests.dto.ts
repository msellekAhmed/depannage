import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BreakdownCategory, DestinationType, LocationType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsInt, IsLatitude, IsLongitude, IsObject, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class DestinationDto {
  @ApiProperty({ enum: DestinationType }) @IsEnum(DestinationType) type: DestinationType;
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
  @ApiProperty() @IsString() @Length(3, 300) address: string;
}

export class LocationInputDto {
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
  @ApiProperty() @IsString() @Length(3, 300) address: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/) postalCode?: string;
  @ApiPropertyOptional({ description: 'Pays (ISO 3166-1 alpha-2), FR par défaut' }) @IsOptional() @Matches(/^[A-Za-z]{2}$/) countryCode?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) complement?: string;
  @ApiProperty({ enum: LocationType }) @IsEnum(LocationType) locationType: LocationType;
  @ApiProperty({ description: 'Le véhicule est-il accessible au dépanneur ?' }) @IsBoolean() vehicleAccessible: boolean;
}

/** Étapes 1→6 : obtenir les prestations compatibles, disponibles et leur prix (étapes 5 et 7). */
export class RequestOptionsDto {
  @ApiProperty({ type: LocationInputDto }) @ValidateNested() @Type(() => LocationInputDto) location: LocationInputDto;
  @ApiProperty() @IsUUID() vehicleId: string;
  @ApiProperty({ enum: BreakdownCategory }) @IsEnum(BreakdownCategory) category: BreakdownCategory;
  @ApiPropertyOptional() @IsOptional() @IsObject() answers?: Record<string, unknown>;
  @ApiPropertyOptional({ type: DestinationDto }) @IsOptional() @ValidateNested() @Type(() => DestinationDto) destination?: DestinationDto;
}

/** Carte des dépanneurs couvrant le lieu de la panne pour une prestation donnée. */
export class ProvidersMapDto extends RequestOptionsDto {
  @ApiProperty() @IsUUID() serviceId: string;
}

export class SelectProviderDto {
  @ApiProperty({ description: 'Dépanneur choisi sur la carte' }) @IsUUID() providerId: string;
}

/** Étape 8 : confirmation. Le prix est recalculé côté serveur et comparé au prix affiché. */
export class CreateRequestDto extends RequestOptionsDto {
  @ApiProperty() @IsUUID() serviceId: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) accessNotes?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() dangerReported?: boolean;
  @ApiPropertyOptional({ type: [String], description: 'Jusqu’à 5 photos préalablement téléversées' })
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsUUID('4', { each: true }) photoIds?: string[];
  @ApiPropertyOptional({ description: 'Dépanneur choisi par le client sur la carte (sinon attribution automatique)' }) @IsOptional() @IsUUID() providerId?: string;
  @ApiPropertyOptional({ description: 'Haut de la fourchette d’estimation affichée au client (centimes) — protège contre une estimation périmée' }) @IsOptional() @IsInt() @Min(0) displayedEstimateMaxCents?: number;
}

export class CancelRequestDto {
  @ApiProperty() @IsString() @Length(2, 500) reason: string;
}

export class ListRequestsQuery {
  @ApiPropertyOptional({ enum: ['active', 'completed', 'cancelled', 'all'] }) @IsOptional() @IsString() scope?: 'active' | 'completed' | 'cancelled' | 'all';
}
