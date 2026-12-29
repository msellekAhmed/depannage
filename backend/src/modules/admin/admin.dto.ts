import { ApiPropertyOptional } from '@nestjs/swagger';
import { BreakdownCategory, DocumentStatus, DocumentType, EquipmentType, LocationType, Motorisation, PriceType, RequestStatus, VehicleType, VerificationStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { PageQuery } from '../../common/http/pagination';

export class DashboardQuery {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) city?: string;
  @ApiPropertyOptional({ example: '75' }) @IsOptional() @Matches(/^\d{2,3}$|^2[AB]$/) department?: string;
  @ApiPropertyOptional({ enum: BreakdownCategory }) @IsOptional() @IsEnum(BreakdownCategory) category?: BreakdownCategory;
  @ApiPropertyOptional({ enum: RequestStatus }) @IsOptional() @IsEnum(RequestStatus) status?: RequestStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() providerId?: string;
}

export class ProvidersQuery extends PageQuery {
  @IsOptional() @IsEnum(VerificationStatus) status?: VerificationStatus;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class RequestsQuery extends PageQuery {
  @IsOptional() @IsEnum(RequestStatus) status?: RequestStatus;
  @IsOptional() @IsIn(['true', 'false']) unassigned?: string;
  @IsOptional() @IsString() @MaxLength(60) q?: string;
}

export class VerificationDecisionDto {
  @IsIn(['start_review', 'approve', 'reject', 'request_complement', 'suspend', 'reactivate']) action: 'start_review' | 'approve' | 'reject' | 'request_complement' | 'suspend' | 'reactivate';
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

export class DocumentReviewDto {
  @IsIn(['VALID', 'REJECTED']) status: Extract<DocumentStatus, 'VALID' | 'REJECTED'>;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() @MaxLength(500) rejectionReason?: string;
}

export class ServiceDto {
  @IsString() @Matches(/^[A-Z_]{3,40}$/) code: string;
  @IsString() @Length(2, 120) name: string;
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsArray() @IsEnum(BreakdownCategory, { each: true }) categories: BreakdownCategory[];
  @IsBoolean() requiresDestination: boolean;
  @IsArray() @IsEnum(EquipmentType, { each: true }) requiredEquipment: EquipmentType[];
  @IsArray() @IsEnum(DocumentType, { each: true }) requiredDocuments: DocumentType[];
  @IsArray() @IsEnum(VehicleType, { each: true }) compatibleVehicleTypes: VehicleType[];
  @IsArray() @IsEnum(Motorisation, { each: true }) incompatibleMotorisations: Motorisation[];
  @IsEnum(PriceType) defaultPriceType: PriceType;
  @IsInt() @Min(0) @Max(10000) vatRateBps: number;
  @IsBoolean() active: boolean;
  @IsInt() sortOrder: number;
}

export class PricingRuleDto {
  @IsUUID() serviceId: string;
  @IsOptional() @IsUUID() zoneId?: string;
  @IsInt() @Min(0) refBasePriceCents: number;
  @IsInt() @Min(0) refTravelFeeCents: number;
  @IsInt() @Min(0) refPerKmCents: number;
  @IsInt() @Min(0) refIncludedKm: number;
  @IsOptional() @IsInt() @Min(0) maxTotalCents?: number;
  @IsInt() @Min(0) maxNightSurchargeBps: number;
  @IsInt() @Min(0) maxWeekendSurchargeBps: number;
  @IsOptional() @IsInt() @Min(0) regulatedPriceCents?: number;
  @IsArray() @IsEnum(LocationType, { each: true }) regulatedLocationTypes: LocationType[];
  @IsInt() @Min(0) @Max(23) nightStartHour: number;
  @IsInt() @Min(0) @Max(23) nightEndHour: number;
  @IsOptional() @IsDateString() effectiveFrom?: string;
  @IsBoolean() active: boolean;
}

export class ZoneDto {
  @IsString() @Length(2, 80) name: string;
  @IsArray() @Matches(/^\d{2,3}$|^2[AB]$/, { each: true }) departments: string[];
  @IsBoolean() active: boolean;
}

export class AdminCancelDto {
  @IsString() @Length(3, 500) reason: string;
}

export class AdminStatusDto {
  @IsIn(['FAILED', 'DISPUTED', 'COMPLETED', 'CANCELLED']) status: RequestStatus;
  @IsString() @Length(3, 500) reason: string;
}

export class SettingsDto {
  @IsObject() values: Record<string, unknown>;
}

export class AuditQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(60) entityType?: string;
  @IsOptional() @IsString() @MaxLength(60) entityId?: string;
  @IsOptional() @IsUUID() actorId?: string;
}

export class StaffDto {
  @IsIn(['ADMIN', 'SUPPORT']) role: 'ADMIN' | 'SUPPORT';
  @Type(() => Boolean) @IsBoolean() grant: boolean;
}

/** Pays desservi (création ou mise à jour). */
export class CountryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 80) name?: string;
  @ApiPropertyOptional({ example: '+212' }) @IsOptional() @Matches(/^\+[1-9]\d{0,3}$/) phonePrefix?: string;
  @ApiPropertyOptional({ example: 'MAD' }) @IsOptional() @Matches(/^[A-Z]{3}$/) currency?: string;
  @ApiPropertyOptional({ description: 'Barème France (euros) × facteur = montants en devise locale' }) @IsOptional() @IsNumber() @Min(0.01) @Max(100000) priceFactor?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() highwayRegulated?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(2, 60) businessIdLabel?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() active?: boolean;
  @ApiPropertyOptional({ description: 'Service pleinement ouvert : pas d’avertissement à l’inscription' }) @IsOptional() @IsBoolean() launched?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() sortOrder?: number;
}
