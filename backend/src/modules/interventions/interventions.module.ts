import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { InterventionsController } from './interventions.controller';
import { InterventionsService } from './interventions.service';

@Module({ imports: [PaymentsModule], controllers: [InterventionsController], providers: [InterventionsService] })
export class InterventionsModule {}
