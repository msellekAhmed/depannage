import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Response } from 'express';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { QuotesService } from '../quotes/quotes.service';
import { MessagesService } from './messages.service';
import { CancelRequestDto, CreateRequestDto, ListRequestsQuery, ProvidersMapDto, RequestOptionsDto, SelectProviderDto } from './requests.dto';
import { RequestsService } from './requests.service';
import { ReviewsService } from './reviews.service';

class MessageDto {
  @IsOptional() @IsString() @MaxLength(40) presetCode?: string;
  @IsOptional() @IsString() @MaxLength(1000) body?: string;
}
class ReviewDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(5) punctuality: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(5) professionalism: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(5) quality: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(5) communication: number;
  @IsOptional() @IsString() @MaxLength(1000) comment?: string;
}

@ApiTags('Demandes') @ApiBearerAuth()
@Controller()
export class RequestsController {
  constructor(private svc: RequestsService, private messages: MessagesService, private reviews: ReviewsService, private quotes: QuotesService) {}

  @Post('requests/options') @HttpCode(200)
  @ApiOperation({ summary: 'Prestations compatibles, disponibles et prix TTC avant confirmation' })
  options(@CurrentUser() u: AuthUser, @Body() dto: RequestOptionsDto) {
    return this.svc.options(u, dto);
  }

  @Post('requests/providers-map') @HttpCode(200)
  @ApiOperation({ summary: 'Carte des dépanneurs couvrant le lieu : disponibilité et prix approximatif' })
  providersMap(@CurrentUser() u: AuthUser, @Body() dto: ProvidersMapDto) {
    return this.svc.providersMap(u, dto);
  }

  @Post('requests/photos') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Téléverser une photo de panne (max. 5 par demande)' })
  photo(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.svc.uploadPhoto(u, file);
  }

  @Post('requests') @ApiOperation({ summary: 'Confirmer la demande — proposée au dépanneur choisi (providerId) ou attribution automatique' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateRequestDto) {
    return this.svc.create(u, dto);
  }

  @Get('requests') list(@CurrentUser() u: AuthUser, @Query() q: ListRequestsQuery) {
    return this.svc.list(u, q.scope);
  }

  @Get('requests/:id') detail(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.detail(u, id);
  }

  @Get('requests/:id/events') events(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.events(u, id);
  }

  @Get('requests/:id/offers') offers(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.offers(u, id);
  }

  @Get('requests/:id/providers-map') @ApiOperation({ summary: 'Carte des dépanneurs pour choisir un autre dépanneur' })
  requestMap(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.requestProvidersMap(u, id);
  }

  @Post('requests/:id/select-provider') @HttpCode(200) @ApiOperation({ summary: 'Choisir un dépanneur sur la carte (demande en attente de choix)' })
  select(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SelectProviderDto) {
    return this.svc.selectProvider(u, id, dto.providerId);
  }

  @Post('requests/:id/auto-dispatch') @HttpCode(200) @ApiOperation({ summary: 'Laisser la plateforme choisir le dépanneur' })
  auto(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.autoDispatch(u, id);
  }

  @Get('requests/:id/quotes') async listQuotes(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.svc.assertAccess(u, id);
    return this.quotes.list(id);
  }

  @Post('requests/:id/cancel') @HttpCode(200)
  @ApiOperation({ summary: 'Annuler (gratuit tant que l’intervention n’a pas commencé)' })
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelRequestDto) {
    return this.svc.cancel(u, id, dto);
  }

  @Get('requests/:id/messages') msgs(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.list(u, id);
  }
  @Post('requests/:id/messages') send(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MessageDto) {
    return this.messages.send(u, id, dto);
  }
  @Get('requests/:id/contact') @ApiOperation({ summary: 'Numéro pour appeler l’autre partie (pendant la mission)' })
  contact(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.contact(u, id);
  }

  @Post('requests/:id/review') review(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto) {
    return this.reviews.create(u, id, dto);
  }

  @Get('files/:id') async file(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { file, data } = await this.svc.file(u, id);
    res.setHeader('content-type', file.mimeType);
    res.setHeader('cache-control', 'private, max-age=300');
    res.setHeader('x-content-type-options', 'nosniff');
    res.send(data);
  }
}
