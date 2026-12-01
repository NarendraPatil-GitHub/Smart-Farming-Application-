import { Module } from '@nestjs/common';
import { CoreDomainController } from './controllers/core-domain.controller';
import { CropActivityController } from './controllers/crop-activity.controller';
import { HarvestProduceController } from './controllers/harvest-produce.controller';
import { CoreDomainService } from './services/core-domain.service';
import { CropActivityService } from './services/crop-activity.service';
import { HarvestProduceService } from './services/harvest-produce.service';
import { GeospatialValidationService } from './spatial/geospatial-validation.service';

/**
 * WU-P0-31, WU-P0-33 & WU-P0-34 Core Domain & Persistence Module
 * Provides:
 * - `GeospatialValidationService` (Level C deterministic WGS84 spheroidal geodesic & topology engine)
 * - `CoreDomainService` (PostgreSQL RLS persistence for Tenant, User, Membership, Farm, Parcel, Plot, Relationships)
 * - `CropActivityService` (PostgreSQL RLS persistence for Crop Cycles, 13 Farm Activity types & photo storage via FILE_OBJECT_STORAGE)
 * - `HarvestProduceService` (PostgreSQL RLS persistence for Harvest Records, Produce Lots, Quantity Reconciliation, Quality & Storage)
 * - `CoreDomainController`, `CropActivityController` & `HarvestProduceController` (`/api/v1/**`)
 */
@Module({
  controllers: [
    CoreDomainController,
    CropActivityController,
    HarvestProduceController,
  ],
  providers: [
    GeospatialValidationService,
    CoreDomainService,
    CropActivityService,
    HarvestProduceService,
  ],
  exports: [
    GeospatialValidationService,
    CoreDomainService,
    CropActivityService,
    HarvestProduceService,
  ],
})
export class CoreDomainModule {}


