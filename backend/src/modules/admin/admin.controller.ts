import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsDateString } from 'class-validator';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, RequireMfa, Roles } from '../../common/auth/decorators';
import { PaymentsService } from '../payments/payments.service';
import {
  AdminCancelDto, AdminStatusDto, AuditQuery, CommissionRuleDto, DashboardQuery, DocumentReviewDto, FinanceQuery, PricingRuleDto, ProvidersQuery, RefundDto, RequestsQuery,
  ServiceDto, SettingsDto, StaffDto, VerificationDecisionDto, ZoneDto,
} from './admin.dto';
import { AdminService } from './admin.service';

class EndRuleDto {
  @IsDateString() effectiveTo: string;
}

/**
 * Back-office. ADMIN : tous droits. SUPPORT : consultation + assistance, sans accès aux paramètres sensibles
 * (commissions, tarifs, remboursements, coordonnées bancaires) — §3.5.
 */
@ApiTags('Administration') @ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(private svc: AdminService, private payments: PaymentsService) {}

  @Roles('ADMIN', 'SUPPORT') @Get('dashboard') dashboard(@Query() q: DashboardQuery) {
    return this.svc.dashboard(q);
  }

  @Roles('ADMIN', 'SUPPORT') @Get('providers') providers(@Query() q: ProvidersQuery) {
    return this.svc.providers(q);
  }
  @Roles('ADMIN', 'SUPPORT') @Get('providers/:id') provider(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.provider(id);
  }
  @Roles('ADMIN') @Post('providers/:id/decision') @ApiOperation({ summary: 'Valider / refuser / demander un complément / suspendre / réactiver' })
  decideProvider(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerificationDecisionDto) {
    return this.svc.decideProvider(u, id, dto);
  }
  @Roles('ADMIN') @Post('providers/:id/approve') approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.decideProvider(u, id, { action: 'approve' });
  }
  @Roles('ADMIN') @Post('providers/:id/suspend') suspend(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminCancelDto) {
    return this.svc.decideProvider(u, id, { action: 'suspend', reason: dto.reason });
  }
  @Roles('ADMIN', 'SUPPORT') @Get('companies') companies(@Query() q: ProvidersQuery) {
    return this.svc.companies(q);
  }
  @Roles('ADMIN', 'SUPPORT') @Get('companies/:id') company(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.company(id);
  }
  @Roles('ADMIN') @Post('companies/:id/decision') decideCompany(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerificationDecisionDto) {
    return this.svc.decideCompany(u, id, dto);
  }
  @Roles('ADMIN') @Patch('documents/:id') reviewDoc(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DocumentReviewDto) {
    return this.svc.reviewDocument(u, id, dto);
  }

  @Roles('ADMIN', 'SUPPORT') @Get('requests') requests(@Query() q: RequestsQuery) {
    return this.svc.requests(q);
  }
  @Roles('ADMIN', 'SUPPORT') @Get('interventions') interventions(@Query() q: RequestsQuery) {
    return this.svc.requests(q, true);
  }
  @Roles('ADMIN', 'SUPPORT') @Get('requests/:id') request(@Param('id', ParseUUIDPipe) id: string) {
    return this.svc.request(id);
  }
  @Roles('ADMIN') @Post('requests/:id/cancel') cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminCancelDto) {
    return this.svc.cancelRequest(u, id, dto.reason);
  }
  @Roles('ADMIN') @Post('requests/:id/status') status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminStatusDto) {
    return this.svc.forceStatus(u, id, dto.status, dto.reason);
  }

  @Roles('ADMIN', 'SUPPORT') @Get('services') services() {
    return this.svc.services();
  }
  @Roles('ADMIN') @Post('services') createService(@CurrentUser() u: AuthUser, @Body() dto: ServiceDto) {
    return this.svc.createService(u, dto);
  }
  @Roles('ADMIN') @Patch('services/:id') @ApiOperation({ summary: 'Modifier / activer / désactiver une prestation sans intervention technique' })
  updateService(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: Partial<ServiceDto>) {
    return this.svc.updateService(u, id, dto);
  }

  @Roles('ADMIN') @Get('pricing-rules') pricingRules() {
    return this.svc.pricingRules();
  }
  @Roles('ADMIN') @RequireMfa() @Post('pricing-rules') createPricing(@CurrentUser() u: AuthUser, @Body() dto: PricingRuleDto) {
    return this.svc.createPricingRule(u, dto);
  }
  @Roles('ADMIN') @RequireMfa() @Patch('pricing-rules/:id') updatePricing(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: Partial<PricingRuleDto>) {
    return this.svc.updatePricingRule(u, id, dto);
  }
  @Roles('ADMIN') @Get('zones') zones() {
    return this.svc.zones();
  }
  @Roles('ADMIN') @RequireMfa() @Post('zones') createZone(@CurrentUser() u: AuthUser, @Body() dto: ZoneDto) {
    return this.svc.createZone(u, dto);
  }

  @Roles('ADMIN') @Get('commission-rules') commissionRules() {
    return this.svc.commissionRules();
  }
  @Roles('ADMIN') @RequireMfa() @Post('commission-rules') createCommission(@CurrentUser() u: AuthUser, @Body() dto: CommissionRuleDto) {
    return this.svc.createCommissionRule(u, dto);
  }
  @Roles('ADMIN') @RequireMfa() @Patch('commission-rules/:id') endCommission(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EndRuleDto) {
    return this.svc.endCommissionRule(u, id, dto.effectiveTo);
  }

  @Roles('ADMIN') @Get('payments') paymentsList(@Query() q: FinanceQuery) {
    return this.svc.payments(q);
  }
  @Roles('ADMIN') @RequireMfa() @Post('payments/:id/refunds') @ApiOperation({ summary: 'Rembourser (total/partiel) avec régularisation des commissions et reversements' })
  refund(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundDto) {
    return this.payments.refund(u, id, dto.amountCents, dto.reason);
  }
  @Roles('ADMIN') @Get('refunds') refunds(@Query() q: FinanceQuery) {
    return this.svc.refunds(q);
  }
  @Roles('ADMIN') @Get('payouts') payouts(@Query() q: FinanceQuery) {
    return this.svc.payouts(q);
  }
  @Roles('ADMIN') @Get('commissions') commissions(@Query() q: FinanceQuery) {
    return this.svc.commissions(q);
  }
  @Roles('ADMIN') @Get('reconciliation') reconciliation(@Query('from') from?: string, @Query('to') to?: string) {
    return this.svc.reconciliation(from, to);
  }
  @Roles('ADMIN') @Get('webhook-events') webhooks() {
    return this.svc.webhookEvents();
  }

  @Roles('ADMIN') @Get('settings') settings() {
    return this.svc.settingsAll();
  }
  @Roles('ADMIN') @RequireMfa() @Patch('settings') updateSettings(@CurrentUser() u: AuthUser, @Body() dto: SettingsDto) {
    return this.svc.updateSettings(u, dto.values);
  }

  @Roles('ADMIN') @Get('audit-logs') audit(@Query() q: AuditQuery) {
    return this.svc.auditLogs(q);
  }
  @Roles('ADMIN', 'SUPPORT') @Get('users') users(@Query() q: ProvidersQuery) {
    return this.svc.users(q);
  }
  @Roles('ADMIN') @RequireMfa() @Post('users/:id/staff') staff(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffDto) {
    return this.svc.setStaffRole(u, id, dto.role, dto.grant);
  }
}
