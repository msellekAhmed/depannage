import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';
import { Request } from 'express';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Public } from '../../common/auth/decorators';
import { PaymentsService } from './payments.service';

class CheckoutDto {
  @IsUUID() requestId: string;
}
class SimulateDto {
  @IsIn(['succeeded', 'failed']) outcome: 'succeeded' | 'failed';
}

@ApiTags('Paiements')
@Controller('payments')
export class PaymentsController {
  constructor(private svc: PaymentsService) {}

  @ApiBearerAuth() @Post('checkout') @HttpCode(200)
  @ApiOperation({ summary: 'Initialiser le paiement de l’intervention (ou des frais d’annulation)' })
  checkout(@CurrentUser() u: AuthUser, @Body() dto: CheckoutDto) {
    return this.svc.checkout(u, dto.requestId);
  }

  @ApiBearerAuth() @Get(':id') get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(u, id);
  }

  @Public() @Post('webhook') @HttpCode(200)
  @ApiOperation({ summary: 'Notification serveur du prestataire (signature vérifiée, traitement idempotent)' })
  webhook(@Req() req: Request & { rawBody?: Buffer }, @Headers('stripe-signature') stripeSig?: string, @Headers('x-fake-signature') fakeSig?: string) {
    return this.svc.handleWebhook(req.rawBody, stripeSig ?? fakeSig);
  }

  @ApiExcludeEndpoint() @ApiBearerAuth() @Post(':id/dev-simulate') @HttpCode(200)
  simulate(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SimulateDto) {
    return this.svc.simulate(id, dto.outcome);
  }
}
