import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';

@Module({ imports: [PaymentsModule], controllers: [ProvidersController], providers: [ProvidersService], exports: [ProvidersService] })
export class ProvidersModule {}
