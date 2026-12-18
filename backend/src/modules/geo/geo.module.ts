import { Global, Module } from '@nestjs/common';
import { GeoController } from './geo.controller';
import { CountriesService } from './countries.service';
import { GeocodingService } from './geocoding.service';
import { RoutingService } from './routing.service';

@Global()
@Module({ controllers: [GeoController], providers: [RoutingService, GeocodingService, CountriesService], exports: [RoutingService, GeocodingService, CountriesService] })
export class GeoModule {}
