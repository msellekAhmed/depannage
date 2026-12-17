import { Global, Module } from '@nestjs/common';
import { EligibilityService } from '../providers/eligibility.service';
import { MatchingService } from './matching.service';

@Global()
@Module({ providers: [MatchingService, EligibilityService], exports: [MatchingService, EligibilityService] })
export class MatchingModule {}
