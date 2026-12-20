import { Module } from '@nestjs/common';
import { FeeDuesService } from './fee-dues.service.js';
import { FeeReceiptsService } from './fee-receipts.service.js';
import { FeeSetupService } from './fee-setup.service.js';
import { FeesController } from './fees.controller.js';

@Module({
  controllers: [FeesController],
  providers: [FeeSetupService, FeeDuesService, FeeReceiptsService],
})
export class FeesModule {}
