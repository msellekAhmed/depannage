import { Global, Module } from '@nestjs/common';
import { MessagesService } from './messages.service';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';
import { ReviewsService } from './reviews.service';

@Global()
@Module({ controllers: [RequestsController], providers: [RequestsService, MessagesService, ReviewsService], exports: [RequestsService] })
export class RequestsModule {}
