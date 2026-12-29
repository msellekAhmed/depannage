import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsLatitude, IsLongitude, IsOptional, IsString, Length, Matches } from 'class-validator';
import { currentCountry } from '../../common/context/request-context';
import { Public } from '../../common/auth/decorators';
import { CountriesService } from './countries.service';
import { GeocodingService } from './geocoding.service';

class ReverseQuery {
  @Type(() => Number) @IsLatitude() lat: number;
  @Type(() => Number) @IsLongitude() lng: number;
}
class SearchQuery {
  @IsString() @Length(2, 200) q: string;
  /** Pays (ISO 3166-1 alpha-2) ; par défaut celui choisi dans l'application (en-tête X-Country) */
  @IsOptional() @Matches(/^[A-Za-z]{2}$/) country?: string;
  @IsOptional() @Type(() => Number) @IsLatitude() lat?: number;
  @IsOptional() @Type(() => Number) @IsLongitude() lng?: number;
}

@ApiTags('Géolocalisation')
@Controller('geo')
export class GeoController {
  constructor(private geo: GeocodingService, private countries: CountriesService) {}
  @Public() @Get('reverse') reverse(@Query() q: ReverseQuery) {
    return this.geo.reverse(q.lat, q.lng);
  }
  @Public() @Get('search') search(@Query() q: SearchQuery) {
    return this.geo.search(q.q, { country: q.country ?? currentCountry(), near: q.lat != null && q.lng != null ? { lat: q.lat, lng: q.lng } : undefined });
  }
  /**
   * Pays proposés : indicatif, devise, libellé de l'identifiant d'entreprise. Les pays pleinement ouverts
   * (launched) viennent en tête ; dans les autres, l'inscription est possible avec un avertissement.
   */
  @Public() @Get('countries') async list() {
    const rows = [...(await this.countries.active())].sort((a, b) => Number(b.launched) - Number(a.launched));
    return rows.map((c) => ({ code: c.code, name: c.name, phonePrefix: c.phonePrefix, currency: c.currency, businessIdLabel: c.businessIdLabel, launched: c.launched }));
  }
}
