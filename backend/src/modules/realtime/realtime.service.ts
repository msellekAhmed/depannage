import { Injectable } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';

@Injectable()
export class RealtimeService {
  constructor(private gw: RealtimeGateway) {}
  toUser(userId: string, event: string, payload: unknown) {
    this.gw.emit(`user:${userId}`, event, payload);
  }
  toProvider(providerId: string, event: string, payload: unknown) {
    this.gw.emit(`provider:${providerId}`, event, payload);
  }
  toCompany(companyId: string, event: string, payload: unknown) {
    this.gw.emit(`company:${companyId}`, event, payload);
  }
  toRequest(requestId: string, event: string, payload: unknown) {
    this.gw.emit(`request:${requestId}`, event, payload);
  }
  toAdmins(event: string, payload: unknown) {
    this.gw.emit('admin', event, payload);
  }
}
