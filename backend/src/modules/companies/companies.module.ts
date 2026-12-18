import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { CompaniesController } from './companies.controller';
import { CompaniesService } from './companies.service';

@Module({ imports: [ProvidersModule], controllers: [CompaniesController], providers: [CompaniesService] })
export class CompaniesModule {}
