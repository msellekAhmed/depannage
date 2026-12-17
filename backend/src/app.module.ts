import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CommonModule } from './common/common.module';
import { JwtAuthGuard } from './common/auth/jwt-auth.guard';
import { RolesGuard } from './common/auth/roles.guard';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogModule } from './modules/catalog/catalog.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { CustomersModule } from './modules/customers/customers.module';
import { GeoModule } from './modules/geo/geo.module';
import { HealthController } from './modules/health.controller';
import { InterventionsModule } from './modules/interventions/interventions.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { LifecycleModule } from './modules/lifecycle/lifecycle.module';
import { MatchingModule } from './modules/matching/matching.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { ProvidersModule } from './modules/providers/providers.module';
import { QuotesModule } from './modules/quotes/quotes.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { RequestsModule } from './modules/requests/requests.module';
import { SupportModule } from './modules/support/support.module';

const isTest = process.env.NODE_ENV === 'test';

@Module({
  imports: [
    // Protection contre les abus API (§24) — limite globale, affinée par endpoint
    ThrottlerModule.forRoot({ throttlers: [{ name: 'default', ttl: 60_000, limit: 240 }], skipIf: () => isTest }),
    ...(isTest && process.env.ENABLE_SCHEDULER !== 'true' ? [] : [ScheduleModule.forRoot()]),
    CommonModule, AuthModule, RealtimeModule, NotificationsModule, GeoModule, CatalogModule, PricingModule, LifecycleModule,
    QuotesModule, MatchingModule, CustomersModule, ProvidersModule, CompaniesModule, RequestsModule, InterventionsModule,
    PaymentsModule, InvoicesModule, SupportModule, AdminModule, JobsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
