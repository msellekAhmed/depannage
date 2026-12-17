import { Module } from '@nestjs/common';
import { AppConfig } from '../../config/app-config';
import { InvoicesModule } from '../invoices/invoices.module';
import { FakeGateway } from './fake.gateway';
import { PAYMENT_GATEWAY } from './gateway';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { StripeGateway } from './stripe.gateway';

@Module({
  imports: [InvoicesModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    {
      provide: PAYMENT_GATEWAY,
      inject: [AppConfig],
      useFactory: (cfg: AppConfig) => (cfg.stripeSecretKey ? new StripeGateway(cfg.stripeSecretKey, cfg.stripeWebhookSecret) : new FakeGateway(cfg.fakeWebhookSecret)),
    },
  ],
  exports: [PaymentsService, PAYMENT_GATEWAY],
})
export class PaymentsModule {}
