import { Module } from '@nestjs/common';
import { AgriInputsMarketplaceController } from './controllers/agri-inputs-marketplace.controller';
import { BuyerMarketplaceController } from './controllers/buyer-marketplace.controller';
import { CommercialOrdersController } from './controllers/commercial-orders.controller';
import { CoreDomainController } from './controllers/core-domain.controller';
import { CropActivityController } from './controllers/crop-activity.controller';
import { FinancialManagementController } from './controllers/financial-management.controller';
import { FpoManagementController } from './controllers/fpo-management.controller';
import { HarvestProduceController } from './controllers/harvest-produce.controller';
import { LogisticsFulfilmentController } from './controllers/logistics-fulfilment.controller';
import { MarketplaceController } from './controllers/marketplace.controller';
import { OrganicCertificationController } from './controllers/organic-certification.controller';
import { PaymentWebhooksController } from './controllers/payment-webhooks.controller';
import {
  AdminDisputeController,
  DisputeResolutionController,
} from './controllers/dispute-resolution.controller';
import {
  AdminSubscriptionController,
  SubscriptionController,
} from './controllers/subscription.controller';
import { NotificationsRemindersController } from './controllers/notifications-reminders.controller';
import { WeatherClimateController } from './controllers/weather-climate.controller';
import { AgriInputsMarketplaceService } from './services/agri-inputs-marketplace.service';
import { BuyerMarketplaceService } from './services/buyer-marketplace.service';
import { CommercialOrdersService } from './services/commercial-orders.service';
import { CoreDomainService } from './services/core-domain.service';
import { CropActivityService } from './services/crop-activity.service';
import { DisputeResolutionService } from './services/dispute-resolution.service';
import { FinancialManagementService } from './services/financial-management.service';
import { FpoManagementService } from './services/fpo-management.service';
import { HarvestProduceService } from './services/harvest-produce.service';
import { LogisticsFulfilmentService } from './services/logistics-fulfilment.service';
import { MarketplaceService } from './services/marketplace.service';
import { OrganicCertificationService } from './services/organic-certification.service';
import { PaymentGatewayOperationsService } from './services/payment-gateway-operations.service';
import { SubscriptionBillingService } from './services/subscription-billing.service';
import { SubscriptionEntitlementService } from './services/subscription-entitlement.service';
import { NotificationsRemindersService } from './services/notifications-reminders.service';
import { WeatherCacheService } from './services/weather-cache.service';
import { WeatherClimateService } from './services/weather-climate.service';
import { WeatherProviderRegistry } from './services/weather-providers';
import { GeospatialValidationService } from './spatial/geospatial-validation.service';

/**
 * WU-P0-31, WU-P0-33, WU-P0-34, GC-07..GC-20 Core Domain & Persistence Module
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
    OrganicCertificationController,
    AgriInputsMarketplaceController,
    FpoManagementController,
    SubscriptionController,
    AdminSubscriptionController,
    DisputeResolutionController,
    AdminDisputeController,
    NotificationsRemindersController,
    WeatherClimateController,
  ],
  providers: [
    GeospatialValidationService,
    SubscriptionEntitlementService,
    NotificationsRemindersService,
    {
      provide: WeatherProviderRegistry,
      useFactory: () => new WeatherProviderRegistry(),
    },
    WeatherCacheService,
    WeatherClimateService,
    SubscriptionBillingService,
    CoreDomainService,
    CropActivityService,
    HarvestProduceService,
    MarketplaceService,
    BuyerMarketplaceService,
    CommercialOrdersService,
    FinancialManagementService,
    PaymentGatewayOperationsService,
    LogisticsFulfilmentService,
    OrganicCertificationService,
    AgriInputsMarketplaceService,
    FpoManagementService,
    DisputeResolutionService,
  ],
  exports: [
    GeospatialValidationService,
    SubscriptionEntitlementService,
    NotificationsRemindersService,
    WeatherProviderRegistry,
    WeatherCacheService,
    WeatherClimateService,
    SubscriptionBillingService,
    CoreDomainService,
    CropActivityService,
    HarvestProduceService,
    MarketplaceService,
    BuyerMarketplaceService,
    CommercialOrdersService,
    FinancialManagementService,
    PaymentGatewayOperationsService,
    LogisticsFulfilmentService,
    OrganicCertificationService,
    AgriInputsMarketplaceService,
    FpoManagementService,
    DisputeResolutionService,
  ],
})
export class CoreDomainModule {}


