import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  SupportedFarmerLocale,
  throwFarmerDomainError,
} from '../common/farmer-ux-feedback';
import type { RequestActorContext } from '../dto/core-domain.dto';
import type {
  AdminLogisticsDashboardDto,
  AssignTransporterRequestDto,
  BuyerLogisticsDashboardDto,
  CancelOrReplaceAssignmentRequestDto,
  CancelShipmentRequestDto,
  ConfirmBuyerDeliveryRequestDto,
  ConfirmPickupHandoverRequestDto,
  CreateDeliveryExceptionRequestDto,
  CreateShipmentRequestDto,
  DeliveryExceptionDto,
  FarmerLogisticsDashboardDto,
  MarkReadyForPickupRequestDto,
  OfflineStatusSyncBatchRequestDto,
  OrderQuantityReconciliationDto,
  RegisterTransporterWithOtpDto,
  RequestTransporterOtpDto,
  RequestTransporterOtpResponseDto,
  ResolveDeliveryExceptionRequestDto,
  SchedulePickupRequestDto,
  ShipmentDetailDto,
  ShipmentListResponseDto,
  ShipmentProofMediaDto,
  SubmitDeliveryProofRequestDto,
  TransportChargeDto,
  TransporterAcceptPickupRequestDto,
  TransporterLogisticsDashboardDto,
  TransporterProfileDto,
  TransporterRegistrationSessionResponseDto,
  TransporterVehicleDto,
  UpdateShipmentTransitStatusRequestDto,
  UpdateTransportChargeRequestDto,
  UpdateTransporterProfileDto,
  UploadShipmentProofMediaRequestDto,
  UpsertTransporterVehicleDto,
  VerifiedTransporterDirectoryItemDto,
  VerifyTransporterDto,
} from '../dto/logistics-fulfilment.dto';
import { CoreDomainService } from '../services/core-domain.service';
import { LogisticsFulfilmentService } from '../services/logistics-fulfilment.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1')
export class LogisticsFulfilmentController {
  constructor(
    @Inject(LogisticsFulfilmentService)
    private readonly logisticsService: LogisticsFulfilmentService,
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService
  ) {}

  private async extractActorContext(
    tenantIdHeader?: string,
    userIdHeader?: string,
    localeHeader?: string,
    authorizationHeader?: string
  ): Promise<RequestActorContext> {
    if (authorizationHeader && authorizationHeader.trim().length > 0) {
      return this.domainService.verifySessionBearerToken(
        authorizationHeader,
        localeHeader
      );
    }

    if (
      process.env.NODE_ENV === 'test' &&
      tenantIdHeader &&
      userIdHeader &&
      UUID_REGEX.test(tenantIdHeader.trim()) &&
      UUID_REGEX.test(userIdHeader.trim())
    ) {
      const locale: SupportedFarmerLocale =
        localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
      return {
        tenantId: tenantIdHeader.trim(),
        userId: userIdHeader.trim(),
        locale,
      };
    }

    throwFarmerDomainError({
      status: HttpStatus.UNAUTHORIZED,
      errorCode: 'ERR_AUTH_REQUIRED',
      title: 'Sign-In Required',
      farmerFriendlyDetail:
        'Please sign in to access KrishiSetu logistics and delivery features.',
    });
  }

  // ==========================================================================
  // 1. TRANSPORTER AUTHENTICATION, PROFILE, VEHICLES & VERIFICATION
  // ==========================================================================
  @Post('transporter/auth/otp/request')
  @HttpCode(HttpStatus.OK)
  public async requestTransporterOtp(
    @Body() dto: RequestTransporterOtpDto
  ): Promise<RequestTransporterOtpResponseDto> {
    return this.logisticsService.requestTransporterOtp(dto);
  }

  @Post('transporter/auth/otp/register-or-login')
  @HttpCode(HttpStatus.OK)
  public async registerOrSignInTransporter(
    @Body() dto: RegisterTransporterWithOtpDto
  ): Promise<TransporterRegistrationSessionResponseDto> {
    return this.logisticsService.registerOrSignInTransporterWithOtp(dto);
  }

  @Get('transporter/profile')
  public async getMyTransporterProfile(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<TransporterProfileDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getMyTransporterProfile(actor);
  }

  @Patch('transporter/profile')
  public async updateMyTransporterProfile(
    @Body() dto: UpdateTransporterProfileDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<TransporterProfileDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.updateMyTransporterProfile(actor, dto);
  }

  @Post('transporter/vehicles')
  public async upsertTransporterVehicle(
    @Body() dto: UpsertTransporterVehicleDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<TransporterVehicleDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.upsertTransporterVehicle(actor, dto);
  }

  @Get('logistics/transporters/verified')
  public async listVerifiedTransporters(
    @Query('region') region?: string,
    @Query('vehicleType') vehicleType?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<{ readonly items: readonly VerifiedTransporterDirectoryItemDto[] }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    const items = await this.logisticsService.listVerifiedTransporters(actor, {
      region,
      vehicleType,
    });
    return { items };
  }

  @Post('admin/logistics/transporters/:transporterProfileId/verify')
  @HttpCode(HttpStatus.OK)
  public async verifyTransporterAsAdmin(
    @Param('transporterProfileId') transporterProfileId: string,
    @Body() dto: VerifyTransporterDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<TransporterProfileDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.verifyTransporterAsAdmin(
      actor,
      transporterProfileId,
      dto
    );
  }

  // ==========================================================================
  // 2. SHIPMENTS, ASSIGNMENTS, PICKUP, TRACKING, DELIVERY & POD MEDIA
  // ==========================================================================
  @Post('logistics/shipments')
  public async createShipment(
    @Body() dto: CreateShipmentRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.createShipment(actor, dto);
  }

  @Get('logistics/shipments')
  public async listShipments(
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('includeArchived') includeArchived?: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentListResponseDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.listShipments(actor, {
      orderId,
      status,
      includeArchived: includeArchived === 'true',
    });
  }

  @Get('logistics/shipments/:shipmentId')
  public async getShipmentDetail(
    @Param('shipmentId') shipmentId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getShipmentDetail(actor, shipmentId);
  }

  @Post('logistics/shipments/:shipmentId/assign')
  @HttpCode(HttpStatus.OK)
  public async assignTransporter(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: AssignTransporterRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.assignTransporter(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/assignment/cancel-or-replace')
  @HttpCode(HttpStatus.OK)
  public async cancelOrReplaceAssignment(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: CancelOrReplaceAssignmentRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.cancelOrReplaceAssignment(
      actor,
      shipmentId,
      dto
    );
  }

  @Post('logistics/shipments/:shipmentId/cancel')
  @HttpCode(HttpStatus.OK)
  public async cancelShipment(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: CancelShipmentRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.cancelShipment(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/schedule-pickup')
  @HttpCode(HttpStatus.OK)
  public async schedulePickup(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: SchedulePickupRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.schedulePickup(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/ready-for-pickup')
  @HttpCode(HttpStatus.OK)
  public async markReadyForPickup(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: MarkReadyForPickupRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.markReadyForPickup(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/transporter-accept')
  @HttpCode(HttpStatus.OK)
  public async transporterAcceptPickup(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: TransporterAcceptPickupRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.transporterAcceptPickup(
      actor,
      shipmentId,
      dto
    );
  }

  @Post('logistics/shipments/:shipmentId/confirm-pickup')
  @HttpCode(HttpStatus.OK)
  public async confirmPickupHandover(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: ConfirmPickupHandoverRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.confirmPickupHandover(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/transit-status')
  @HttpCode(HttpStatus.OK)
  public async updateTransitStatus(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: UpdateShipmentTransitStatusRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.updateShipmentTransitStatus(
      actor,
      shipmentId,
      dto
    );
  }

  @Post('logistics/shipments/:shipmentId/offline-sync')
  @HttpCode(HttpStatus.OK)
  public async syncOfflineStatusBatch(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: OfflineStatusSyncBatchRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<{ readonly syncedCount: number; readonly shipment: ShipmentDetailDto }> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.syncOfflineStatusBatch(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/media')
  public async uploadProofMedia(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: UploadShipmentProofMediaRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentProofMediaDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.uploadShipmentProofMedia(
      actor,
      shipmentId,
      dto
    );
  }

  @Get('logistics/shipments/:shipmentId/media/:mediaId/download')
  public async downloadProofMedia(
    @Param('shipmentId') shipmentId: string,
    @Param('mediaId') mediaId: string,
    @Res() res: Response,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<void> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    const file = await this.logisticsService.downloadShipmentProofMedia(
      actor,
      shipmentId,
      mediaId
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${file.fileName.replace(/"/g, '')}"`
    );
    res.status(HttpStatus.OK).send(file.buffer);
  }

  @Post('logistics/shipments/:shipmentId/submit-delivery')
  @HttpCode(HttpStatus.OK)
  public async submitDeliveryProof(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: SubmitDeliveryProofRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.submitDeliveryProof(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/confirm-delivery')
  @HttpCode(HttpStatus.OK)
  public async confirmBuyerDelivery(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: ConfirmBuyerDeliveryRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.confirmBuyerDelivery(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/exceptions')
  public async createDeliveryException(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: CreateDeliveryExceptionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<DeliveryExceptionDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.createDeliveryException(
      actor,
      shipmentId,
      dto
    );
  }

  @Post('admin/logistics/exceptions/:exceptionId/resolve')
  @HttpCode(HttpStatus.OK)
  public async resolveDeliveryException(
    @Param('exceptionId') exceptionId: string,
    @Body() dto: ResolveDeliveryExceptionRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<DeliveryExceptionDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.resolveDeliveryExceptionAsAdmin(
      actor,
      exceptionId,
      dto
    );
  }

  @Patch('logistics/shipments/:shipmentId/transport-charge')
  public async updateTransportCharge(
    @Param('shipmentId') shipmentId: string,
    @Body() dto: UpdateTransportChargeRequestDto,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<TransportChargeDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.updateTransportCharge(actor, shipmentId, dto);
  }

  @Post('logistics/shipments/:shipmentId/archive')
  @HttpCode(HttpStatus.OK)
  public async archiveShipmentView(
    @Param('shipmentId') shipmentId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<ShipmentDetailDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.archiveShipmentView(actor, shipmentId);
  }

  @Get('logistics/orders/:orderId/reconciliation')
  public async getOrderQuantityReconciliation(
    @Param('orderId') orderId: string,
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<OrderQuantityReconciliationDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getOrderQuantityReconciliation(actor, orderId);
  }

  // ==========================================================================
  // 3. ROLE-SCOPED LOGISTICS DASHBOARDS
  // ==========================================================================
  @Get('farmer/logistics/dashboard')
  public async getFarmerLogisticsDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<FarmerLogisticsDashboardDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getFarmerLogisticsDashboard(actor);
  }

  @Get('buyer/logistics/dashboard')
  public async getBuyerLogisticsDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<BuyerLogisticsDashboardDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getBuyerLogisticsDashboard(actor);
  }

  @Get('transporter/logistics/dashboard')
  public async getTransporterLogisticsDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<TransporterLogisticsDashboardDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getTransporterLogisticsDashboard(actor);
  }

  @Get('admin/logistics/dashboard')
  public async getAdminLogisticsDashboard(
    @Headers('x-tenant-id') tenantId?: string,
    @Headers('x-user-id') userId?: string,
    @Headers('x-locale') locale?: string,
    @Headers('authorization') authorization?: string
  ): Promise<AdminLogisticsDashboardDto> {
    const actor = await this.extractActorContext(
      tenantId,
      userId,
      locale,
      authorization
    );
    return this.logisticsService.getAdminLogisticsDashboard(actor);
  }
}
