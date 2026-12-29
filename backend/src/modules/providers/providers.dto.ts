import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Availability, DocumentType, EquipmentType, ProviderVehicleType, VehicleType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, Equals, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsObject,
  IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

/** Identifiant d'entreprise : SIRET (France, contrôlé à l'inscription) ou numéro local (BCE, ICE, NIF…). */
const SIRET = /^[A-Za-z0-9][A-Za-z0-9 .\/-]{3,29}$/;

export class ProviderAccountDto {
  @ApiProperty() @IsString() @Length(1, 80) firstName: string;
  @ApiProperty() @IsString() @Length(1, 80) lastName: string;
  @ApiProperty() @IsString() phone: string;
  @ApiProperty() @IsEmail() email: string;
  @ApiPropertyOptional({ description: 'Ville (le pays est celui choisi dans l’application)' }) @IsOptional() @IsString() @Length(1, 120) city?: string;
  @ApiProperty() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/, { message: 'Mot de passe trop faible' }) password: string;
  @ApiProperty() @IsBoolean() @Equals(true) acceptTerms: boolean;
  @ApiProperty() @IsBoolean() @Equals(true) acceptPrivacy: boolean;
}

export class CompanyInfoDto {
  @ApiProperty() @IsString() @Length(2, 160) legalName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) tradeName?: string;
  @ApiProperty() @Matches(SIRET, { message: 'Numéro d’entreprise invalide' }) siret: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) vatNumber?: string;
  @ApiProperty() @IsString() @Length(5, 300) headOfficeAddress: string;
  @ApiProperty() @IsString() @Length(2, 160) legalRepresentative: string;
  @ApiProperty() @IsEmail() billingEmail: string;
  @ApiProperty() @IsString() @Length(5, 300) billingAddress: string;
}

export class RegisterProviderDto {
  @ApiProperty({ enum: ['INDEPENDENT', 'COMPANY'] }) @IsIn(['INDEPENDENT', 'COMPANY']) accountType: 'INDEPENDENT' | 'COMPANY';
  @ApiPropertyOptional({ type: ProviderAccountDto, description: 'Omis si l’appelant est déjà authentifié' })
  @IsOptional() @ValidateNested() @Type(() => ProviderAccountDto) account?: ProviderAccountDto;
  @ApiPropertyOptional({ description: 'Indépendant : SIRET' }) @IsOptional() @Matches(SIRET, { message: 'Numéro d’entreprise invalide' }) siret?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) legalStatus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) address?: string;
  @ApiPropertyOptional({ type: CompanyInfoDto }) @IsOptional() @ValidateNested() @Type(() => CompanyInfoDto) company?: CompanyInfoDto;
  @ApiPropertyOptional({ description: 'Entreprise : le représentant intervient-il lui-même ?' }) @IsOptional() @IsBoolean() ownerIsTechnician?: boolean;
}

export class UpdateProviderDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) legalStatus?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(SIRET) siret?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) bio?: string;
  @ApiPropertyOptional({ description: 'Horaires { "1": [["08:00","20:00"]] } — 1 = lundi … 7 = dimanche' }) @IsOptional() @IsObject() schedule?: Record<string, string[][]>;
}

export class UploadDocumentDto {
  @ApiProperty({ enum: DocumentType }) @IsEnum(DocumentType) type: DocumentType;
  @ApiPropertyOptional() @IsOptional() @IsDateString() expiresAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() issuedAt?: string;
  @ApiPropertyOptional({ description: 'Document rattaché à un véhicule d’intervention' }) @IsOptional() @IsUUID() providerVehicleId?: string;
  @ApiPropertyOptional({ description: 'Document de l’entreprise (responsable uniquement)' }) @IsOptional() @IsBoolean() @Type(() => Boolean) forCompany?: boolean;
}

export class SetServicesDto {
  @ApiProperty({ type: [String] }) @IsArray() @IsUUID('4', { each: true }) @ArrayMaxSize(50) serviceIds: string[];
}

export class ProviderVehicleDto {
  @ApiProperty({ enum: ProviderVehicleType }) @IsEnum(ProviderVehicleType) type: ProviderVehicleType;
  @ApiProperty() @IsString() @Length(4, 12) plate: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) brand?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) model?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(40000) maxTowWeightKg?: number;
  @ApiProperty({ enum: VehicleType, isArray: true }) @IsArray() @IsEnum(VehicleType, { each: true }) supportedVehicleTypes: VehicleType[];
  @ApiProperty({ enum: EquipmentType, isArray: true }) @IsArray() @IsEnum(EquipmentType, { each: true }) equipment: EquipmentType[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
}

export class ServiceAreaDto {
  @ApiProperty() @IsString() @Length(1, 80) name: string;
  @ApiProperty() @IsLatitude() centerLat: number;
  @ApiProperty() @IsLongitude() centerLng: number;
  @ApiProperty({ description: 'Jusqu’à 300 km (une région entière)' }) @IsNumber() @Min(1) @Max(300) radiusKm: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowsHighway?: boolean;
}

export class AvailabilityDto {
  @ApiProperty({ enum: ['EN_LIGNE', 'HORS_LIGNE'] }) @IsIn(['EN_LIGNE', 'HORS_LIGNE']) status: Extract<Availability, 'EN_LIGNE' | 'HORS_LIGNE'>;
  @ApiPropertyOptional() @IsOptional() @IsLatitude() lat?: number;
  @ApiPropertyOptional() @IsOptional() @IsLongitude() lng?: number;
  @ApiPropertyOptional({ description: 'Véhicule d’intervention utilisé pour cette session' }) @IsOptional() @IsUUID() vehicleId?: string;
}

export class LocationDto {
  @ApiProperty() @IsLatitude() lat: number;
  @ApiProperty() @IsLongitude() lng: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() heading?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() speed?: number;
}

export class LiveLocationDto {
  @ApiPropertyOptional({ description: 'Recevoir les demandes autour de ma position GPS en direct' }) @IsOptional() @IsBoolean() enabled?: boolean;
  @ApiPropertyOptional({ description: 'Distance maximale jusqu’à la panne (km)', minimum: 2, maximum: 150 }) @IsOptional() @IsInt() @Min(2) @Max(150) radiusKm?: number;
}

export class AcceptOfferDto {
  @ApiPropertyOptional({ description: 'Prix TTC annoncé au client, en centimes, réglé sur place. Par défaut : prix recommandé.' })
  @IsOptional() @IsInt() @Min(100) @Max(1_000_000) priceCents?: number;
}

export class RejectOfferDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
