import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser } from '../../common/auth/auth-user';
import { CurrentUser } from '../../common/auth/decorators';
import { UpdateMeDto, VehicleDto } from './customers.dto';
import { CustomersService } from './customers.service';

@ApiTags('Clients') @ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private svc: CustomersService) {}

  @Get('me') me(@CurrentUser() u: AuthUser) {
    return this.svc.me(u.id);
  }
  @Patch('me') update(@CurrentUser() u: AuthUser, @Body() dto: UpdateMeDto) {
    return this.svc.update(u.id, dto);
  }
  @Get('vehicles') vehicles(@CurrentUser() u: AuthUser) {
    return this.svc.vehicles(u.id);
  }
  @Post('vehicles') add(@CurrentUser() u: AuthUser, @Body() dto: VehicleDto) {
    return this.svc.addVehicle(u.id, dto);
  }
  @Put('vehicles/:id') upd(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VehicleDto) {
    return this.svc.updateVehicle(u.id, id, dto);
  }
  @Delete('vehicles/:id') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.removeVehicle(u.id, id);
  }
}
