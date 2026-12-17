import { Global, Module } from '@nestjs/common';
import { GeoController } from './geo.controller';
import { GeocodingService } from './geocoding.service';
import { RoutingService } from './routing.service';

@Global()
@Module({ controllers: [GeoController], providers: [RoutingService, GeocodingService], exports: [RoutingService, GeocodingService] })
export class GeoModule {}
