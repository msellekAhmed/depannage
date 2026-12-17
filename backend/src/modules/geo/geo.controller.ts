import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsLatitude, IsLongitude, IsString, Length } from 'class-validator';
import { Public } from '../../common/auth/decorators';
import { GeocodingService } from './geocoding.service';

class ReverseQuery {
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
}
class SearchQuery {
  @IsString() @Length(3, 200) q: string;
}

@ApiTags('Géolocalisation')
@Controller('geo')
export class GeoController {
  constructor(private geo: GeocodingService) {}
  @Public() @Get('reverse') reverse(@Query() q: ReverseQuery) {
    return this.geo.reverse(q.lat, q.lng);
  }
  @Public() @Get('search') search(@Query() q: SearchQuery) {
    return this.geo.search(q.q);
  }
}
