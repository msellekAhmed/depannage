import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser, Roles } from '../../common/auth/decorators';
import { CompleteDto, IncidentDto, NoteDto, ProofDto, ProposeQuoteDto, TrackingDto } from './interventions.dto';
import { InterventionsService } from './interventions.service';

class StartDto {
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
  @IsOptional() @ValidateNested() @Type(() => ProofDto) pickup?: ProofDto;
}

@ApiTags('Interventions') @ApiBearerAuth()
@Controller('interventions')
export class InterventionsController {
  constructor(private svc: InterventionsService) {}

  @Roles('PROVIDER', 'ADMIN') @Post(':id/departure') @HttpCode(200) @ApiOperation({ summary: 'Départ vers le client (ACCEPTED → EN_ROUTE)' })
  depart(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.depart(u, id);
  }
  @Roles('PROVIDER', 'ADMIN') @Post(':id/arrival') @HttpCode(200)
  arrival(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.arrive(u, id);
  }
  @Roles('PROVIDER', 'ADMIN') @Post(':id/diagnosis') @HttpCode(200)
  diagnosis(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) {
    return this.svc.diagnosis(u, id, dto.note);
  }
  @Roles('PROVIDER') @Post(':id/quotes') @ApiOperation({ summary: 'Proposer un nouveau devis (accord client obligatoire)' })
  quote(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProposeQuoteDto) {
    return this.svc.proposeQuote(u, id, dto);
  }
  @Roles('PROVIDER', 'ADMIN') @Post(':id/start') @HttpCode(200) @ApiOperation({ summary: 'Démarrer l’intervention autorisée par le dernier devis accepté' })
  start(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StartDto) {
    return this.svc.start(u, id, dto);
  }
  @Roles('PROVIDER', 'ADMIN') @Post(':id/complete') @HttpCode(200) @ApiOperation({ summary: 'Clôturer : le client règle le prix convenu en espèces au dépanneur' })
  complete(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteDto) {
    return this.svc.complete(u, id, dto);
  }
  @Roles('PROVIDER') @Post(':id/incidents') @ApiOperation({ summary: 'Signaler : client absent, véhicule introuvable, accès impossible, panne différente, impossibilité, danger' })
  incident(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: IncidentDto) {
    return this.svc.incident(u, id, dto);
  }
  @Roles('PROVIDER') @Post(':id/location') @HttpCode(200) @ApiOperation({ summary: 'Position GPS pendant la mission' })
  location(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TrackingDto) {
    return this.svc.track(u, id, dto);
  }
  @Roles('PROVIDER') @Post('proof-photos') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file'))
  proof(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.svc.uploadProofPhoto(u, file);
  }
  @Post(':requestId/confirm') @HttpCode(200) @ApiOperation({ summary: 'Le client valide la clôture' })
  confirm(@CurrentUser() u: AuthUser, @Param('requestId', ParseUUIDPipe) id: string) {
    return this.svc.customerConfirm(u, id);
  }
}
