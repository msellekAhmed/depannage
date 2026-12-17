import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { ProvidersModule } from '../providers/providers.module';
import { CompaniesController } from './companies.controller';
import { CompaniesService } from './companies.service';

@Module({ imports: [PaymentsModule, ProvidersModule], controllers: [CompaniesController], providers: [CompaniesService] })
export class CompaniesModule {}
