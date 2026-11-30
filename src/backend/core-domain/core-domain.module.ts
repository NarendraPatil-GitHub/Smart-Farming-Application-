import { Module } from '@nestjs/common';
import { CoreDomainController } from './controllers/core-domain.controller';
import { CoreDomainService } from './services/core-domain.service';
import { GeospatialValidationService } from './spatial/geospatial-validation.service';

/**
 * WU-P0-31 Core Domain & Persistence Module
 * Provides:
 * - `GeospatialValidationService` (Level C deterministic WGS84 spheroidal geodesic & topology engine)
 * - `CoreDomainService` (PostgreSQL RLS persistence for Tenant, User, Membership, Farm, Parcel, Plot, Relationships)
 * - `CoreDomainController` (`/api/v1/workspaces/bootstrap`, `/api/v1/members`, `/api/v1/farms`, `/api/v1/parcels`, `/api/v1/plots`)
 */
@Module({
  controllers: [CoreDomainController],
  providers: [GeospatialValidationService, CoreDomainService],
  exports: [GeospatialValidationService, CoreDomainService],
})
export class CoreDomainModule {}
