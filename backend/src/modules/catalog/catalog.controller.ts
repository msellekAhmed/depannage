import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/decorators';
import { CatalogService } from './catalog.service';

@ApiTags('Catalogue')
@Controller('catalog')
export class CatalogController {
  constructor(private svc: CatalogService) {}
  @Public() @Get('categories') categories() {
    return this.svc.categories();
  }
  @Public() @Get('services') services() {
    return this.svc.services();
  }
  @Public() @Get('preset-messages') presets() {
    return this.svc.presetMessages();
  }
}
