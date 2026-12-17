import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Availability, DocumentType, EquipmentType, PriceType, ProviderVehicleType, VehicleType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, Equals, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsObject,
  IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

const SIRET = /^\d{14}$/;
const IBAN_FR = /^FR\d{2}[0-9A-Z]{23}$/;

export class ProviderAccountDto {
  @ApiProperty() @IsString() @Length(1, 80) firstName: string;
  @ApiProperty() @IsString() @Length(1, 80) lastName: string;
  @ApiProperty() @IsString() phone: string;
  @ApiProperty() @IsEmail() email: string;
  @ApiProperty() @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/, { message: 'Mot de passe trop faible' }) password: string;
  @ApiProperty() @IsBoolean() @Equals(true) acceptTerms: boolean;
  @ApiProperty() @IsBoolean() @Equals(true) acceptPrivacy: boolean;
}

export class CompanyInfoDto {
  @ApiProperty() @IsString() @Length(2, 160) legalName: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) tradeName?: string;
  @ApiProperty() @Matches(SIRET, { message: 'SIRET invalide (14 chiffres)' }) siret: string;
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
  @ApiPropertyOptional({ description: 'Indépendant : SIRET' }) @IsOptional() @Matches(SIRET, { message: 'SIRET invalide' }) siret?: string;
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
  @ApiPropertyOptional({ description: 'IBAN (chiffré au repos, jamais renvoyé en clair)' })
  @IsOptional() @Matches(IBAN_FR, { message: 'IBAN français invalide' }) iban?: string;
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

export class ExtraFeeDto {
  @ApiProperty() @IsString() @Length(1, 30) code: string;
  @ApiProperty() @IsString() @Length(1, 120) label: string;
  @ApiProperty() @IsInt() @Min(0) amountCents: number;
  @ApiPropertyOptional({ description: 'Toujours facturé (sinon : frais annoncé, ajouté seulement via devis)' }) @IsOptional() @IsBoolean() always?: boolean;
}

export class TariffDto {
  @ApiProperty() @IsInt() @Min(0) basePriceCents: number;
  @ApiProperty() @IsInt() @Min(0) travelFeeCents: number;
  @ApiProperty() @IsInt() @Min(0) perKmCents: number;
  @ApiProperty() @IsInt() @Min(0) includedKm: number;
  @ApiProperty() @IsInt() @Min(0) minimumCents: number;
  @ApiProperty() @IsInt() @Min(0) @Max(20000) nightSurchargeBps: number;
  @ApiProperty() @IsInt() @Min(0) @Max(20000) weekendSurchargeBps: number;
  @ApiProperty({ enum: PriceType }) @IsEnum(PriceType) priceType: PriceType;
  @ApiPropertyOptional({ type: [ExtraFeeDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ExtraFeeDto) extraFees?: ExtraFeeDto[];
}

export class ServiceAreaDto {
  @ApiProperty() @IsString() @Length(1, 80) name: string;
  @ApiProperty() @IsLatitude() centerLat: number;
  @ApiProperty() @IsLongitude() centerLng: number;
  @ApiProperty() @IsNumber() @Min(1) @Max(200) radiusKm: number;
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

export class RejectOfferDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) reason?: string;
}
