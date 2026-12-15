import { Module } from '@nestjs/common';
import { BuyerMarketplaceController } from './controllers/buyer-marketplace.controller';
import { CommercialOrdersController } from './controllers/commercial-orders.controller';
import { CoreDomainController } from './controllers/core-domain.controller';
import { CropActivityController } from './controllers/crop-activity.controller';
import { FinancialManagementController } from './controllers/financial-management.controller';
import { HarvestProduceController } from './controllers/harvest-produce.controller';
import { LogisticsFulfilmentController } from './controllers/logistics-fulfilment.controller';
import { MarketplaceController } from './controllers/marketplace.controller';
import { PaymentWebhooksController } from './controllers/payment-webhooks.controller';
import { BuyerMarketplaceService } from './services/buyer-marketplace.service';
import { CommercialOrdersService } from './services/commercial-orders.service';
import { CoreDomainService } from './services/core-domain.service';
import { CropActivityService } from './services/crop-activity.service';
import { FinancialManagementService } from './services/financial-management.service';
import { HarvestProduceService } from './services/harvest-produce.service';
import { LogisticsFulfilmentService } from './services/logistics-fulfilment.service';
import { MarketplaceService } from './services/marketplace.service';
import { PaymentGatewayOperationsService } from './services/payment-gateway-operations.service';
import { GeospatialValidationService } from './spatial/geospatial-validation.service';

/**
 * WU-P0-31, WU-P0-33, WU-P0-34, GC-07, GC-08, GC-09, GC-10, GC-11 & GC-12 Core Domain & Persistence Module
 */
@Module({
  controllers: [
    CoreDomainController,
    CropActivityController,
    HarvestProduceController,
    MarketplaceController,
    BuyerMarketplaceController,
    CommercialOrdersController,
    FinancialManagementController,
    PaymentWebhooksController,
    LogisticsFulfilmentController,
  ],
  providers: [
    GeospatialValidationService,
    CoreDomainService,
    CropActivityService,
    HarvestProduceService,
    MarketplaceService,
    BuyerMarketplaceService,
    CommercialOrdersService,
    FinancialManagementService,
    PaymentGatewayOperationsService,
    LogisticsFulfilmentService,
  ],
  exports: [
    GeospatialValidationService,
    CoreDomainService,
    CropActivityService,
    HarvestProduceService,
    MarketplaceService,
    BuyerMarketplaceService,
    CommercialOrdersService,
    FinancialManagementService,
    PaymentGatewayOperationsService,
    LogisticsFulfilmentService,
  ],
})
export class CoreDomainModule {}


