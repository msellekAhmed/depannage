import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { QuotesService } from './quotes.service';

@ApiTags('Devis') @ApiBearerAuth()
@Controller('quotes')
export class QuotesController {
  constructor(private svc: QuotesService) {}

  @Post(':id/approve') @HttpCode(200) @ApiOperation({ summary: 'Le client accepte le nouveau devis' })
  approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.respond(u, id, true);
  }

  @Post(':id/reject') @HttpCode(200) @ApiOperation({ summary: 'Le client refuse le nouveau devis' })
  reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.respond(u, id, false);
  }
}
