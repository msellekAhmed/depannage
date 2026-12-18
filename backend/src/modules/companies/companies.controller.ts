import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CompanyRole } from '@prisma/client';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { ProviderVehicleDto, ServiceAreaDto } from '../providers/providers.dto';
import { CompaniesService } from './companies.service';

class UpdateCompanyDto {
  @IsOptional() @IsString() @MaxLength(160) tradeName?: string;
  @IsOptional() @IsEmail() billingEmail?: string;
  @IsOptional() @IsString() @MaxLength(300) billingAddress?: string;
  @IsOptional() @IsString() @MaxLength(20) vatNumber?: string;
}
class CreateMemberDto {
  @IsString() @Length(1, 80) firstName: string;
  @IsString() @Length(1, 80) lastName: string;
  @IsString() phone: string;
  @IsOptional() @IsEmail() email?: string;
  @IsEnum(CompanyRole) role: CompanyRole;
}
class UpdateMemberDto {
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() authorized?: boolean;
  @IsOptional() @IsEnum(CompanyRole) role?: CompanyRole;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() vehicleId?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('4', { each: true }) serviceIds?: string[];
  @IsOptional() @IsBoolean() forceOffline?: boolean;
  /** Mise en ligne par le responsable (position : dernière connue ou zone d'intervention) */
  @IsOptional() @IsBoolean() goOnline?: boolean;
}

@ApiTags('Entreprises') @ApiBearerAuth() @Roles('COMPANY_ADMIN')
@Controller('companies/me')
export class CompaniesController {
  constructor(private svc: CompaniesService) {}

  @Get() me(@CurrentUser() u: AuthUser) {
    return this.svc.me(u);
  }
  @Patch() update(@CurrentUser() u: AuthUser, @Body() dto: UpdateCompanyDto) {
    return this.svc.update(u, dto);
  }
  @Post('members') createMember(@CurrentUser() u: AuthUser, @Body() dto: CreateMemberDto) {
    return this.svc.createMember(u, dto);
  }
  /** Le responsable intervient aussi lui-même (crée son profil d'intervenant dans l'entreprise). */
  @Post('me-as-technician') ownerAsTechnician(@CurrentUser() u: AuthUser) {
    return this.svc.ownerAsTechnician(u);
  }
  @Patch('members/:providerId') updateMember(@CurrentUser() u: AuthUser, @Param('providerId', ParseUUIDPipe) id: string, @Body() dto: UpdateMemberDto) {
    return this.svc.updateMember(u, id, dto);
  }
  @Post('vehicles') addVehicle(@CurrentUser() u: AuthUser, @Body() dto: ProviderVehicleDto) {
    return this.svc.addVehicle(u, dto);
  }
  @Put('vehicles/:id') updVehicle(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProviderVehicleDto) {
    return this.svc.updateVehicle(u, id, dto);
  }
  @Post('areas') addArea(@CurrentUser() u: AuthUser, @Body() dto: ServiceAreaDto) {
    return this.svc.addArea(u, dto);
  }
  @Delete('areas/:id') rmArea(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.removeArea(u, id);
  }
  @Post('submit') @HttpCode(200) submit(@CurrentUser() u: AuthUser) {
    return this.svc.submit(u);
  }
  @Get('interventions') interventions(@CurrentUser() u: AuthUser, @Query('scope') scope?: 'active' | 'all') {
    return this.svc.interventions(u, scope);
  }
  @Get('revenue') revenue(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) {
    return this.svc.revenue(u, from ? new Date(from) : undefined, to ? new Date(to) : undefined);
  }
}
