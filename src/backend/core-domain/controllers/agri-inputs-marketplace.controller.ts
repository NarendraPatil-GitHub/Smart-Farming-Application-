import {
  Body,
  Controller,
  Delete,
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
import type {
  AddSellerLicenceRequestDto,
  AdminReviewLicenceRequestDto,
  AdminReviewOrganicEligibilityRequestDto,
  AdminReviewProductRequestDto,
  AdminReviewSellerRequestDto,
  AgriInputComplaintStatus,
  CheckoutInputOrderRequestDto,
  CounterBulkQuotationRequestDto,
  CreateBulkRfqRequestDto,
  CreateProductComplaintRequestDto,
  RecordOrganicApplicationFromOrderRequestDto,
  SubmitBulkQuotationRequestDto,
  UpdateProductLifecycleRequestDto,
  UploadAgriInputDocumentRequestDto,
  UpsertAgriInputCategoryRequestDto,
  UpsertAgriInputProductRequestDto,
  UpsertComplianceRuleRequestDto,
  UpsertSellerProfileRequestDto,
} from '../dto/agri-inputs.dto';
import type { RequestActorContext } from '../dto/core-domain.dto';
import { AgriInputsMarketplaceService } from '../services/agri-inputs-marketplace.service';
import { CoreDomainService } from '../services/core-domain.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Controller('api/v1/agri-inputs')
export class AgriInputsMarketplaceController {
  constructor(
    @Inject(AgriInputsMarketplaceService)
    private readonly inputsService: AgriInputsMarketplaceService,
    @Inject(CoreDomainService)
    private readonly domainService: CoreDomainService
  ) {}

  private resolveLocale(localeHeader?: string): SupportedFarmerLocale {
    return localeHeader === 'hi' || localeHeader === 'mr' ? localeHeader : 'en';
  }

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
      return {
        tenantId: tenantIdHeader.trim(),
        userId: userIdHeader.trim(),
        locale: this.resolveLocale(localeHeader),
      };
    }

    throwFarmerDomainError({
      status: HttpStatus.UNAUTHORIZED,
      errorCode: 'ERR_AUTH_REQUIRED',
      title: 'Sign-In Required',
      farmerFriendlyDetail: 'Please sign in to access the Agricultural Inputs Marketplace.',
    });
  }

  private async extractOptionalActor(
    tenantIdHeader?: string,
    userIdHeader?: string,
    localeHeader?: string,
    authorizationHeader?: string
  ): Promise<RequestActorContext | undefined> {
    try {
      return await this.extractActorContext(
        tenantIdHeader,
        userIdHeader,
        localeHeader,
        authorizationHeader
      );
    } catch {
      return undefined;
    }
  }

  // 1. CATEGORIES & COMPLIANCE RULES
  @Get('categories')
  public async listCategories(@Query('includeInactive') includeInactive?: string) {
    return this.inputsService.listCategories(includeInactive === 'true');
  }

  @Post('admin/categories')
  @HttpCode(HttpStatus.OK)
  public async adminUpsertCategory(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpsertAgriInputCategoryRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminUpsertCategory(actor, body);
  }

  @Get('compliance-rules')
  public async listComplianceRules(@Query('categoryId') categoryId?: string) {
    return this.inputsService.listComplianceRules(categoryId);
  }

  @Post('admin/compliance-rules')
  @HttpCode(HttpStatus.OK)
  public async adminUpsertComplianceRule(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpsertComplianceRuleRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminUpsertComplianceRule(actor, body);
  }

  // 2. SELLER ONBOARDING, LICENCES & PRIVATE DOCUMENTS
  @Get('seller/profile')
  public async getMySellerProfile(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.getMySellerProfile(actor);
  }

  @Post('seller/profile')
  @HttpCode(HttpStatus.OK)
  public async upsertSellerProfile(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpsertSellerProfileRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.upsertSellerProfile(actor, body);
  }

  @Post('seller/licences')
  @HttpCode(HttpStatus.CREATED)
  public async addSellerLicence(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: AddSellerLicenceRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.addSellerLicence(actor, body);
  }

  @Post('seller/:sellerProfileId/submit')
  @HttpCode(HttpStatus.OK)
  public async submitSellerForVerification(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('sellerProfileId') sellerProfileId: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.submitSellerForVerification(actor, sellerProfileId);
  }

  @Post('documents')
  @HttpCode(HttpStatus.CREATED)
  public async uploadDocument(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UploadAgriInputDocumentRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.uploadDocument(actor, body);
  }

  @Get('documents/:documentId/download')
  public async downloadDocument(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('documentId') documentId: string,
    @Res() res: Response
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    const file = await this.inputsService.downloadDocument(actor, documentId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-SHA256', file.sha256Checksum);
    res.status(HttpStatus.OK).send(file.buffer);
  }

  // 3. SELLER PRODUCT CATALOGUE & LIFECYCLE
  @Get('seller/products')
  public async listMySellerProducts(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.listMySellerProducts(actor);
  }

  @Post('seller/products')
  @HttpCode(HttpStatus.CREATED)
  public async upsertProduct(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: UpsertAgriInputProductRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.upsertProduct(actor, body);
  }

  @Patch('seller/products/:productId/lifecycle')
  public async updateProductLifecycle(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('productId') productId: string,
    @Body() body: UpdateProductLifecycleRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.updateProductLifecycle(actor, productId, body);
  }

  // 4. FARMER / FPO DISCOVERY, CART & CHECKOUT
  @Get('products')
  public async discoverProducts(
    @Query('categoryCode') categoryCode?: string,
    @Query('search') search?: string,
    @Query('stateCode') stateCode?: string,
    @Query('sellerType') sellerType?: string,
    @Query('pgsStatus') pgsStatus?: string,
    @Query('npopStatus') npopStatus?: string,
    @Query('minPricePaise') minPricePaise?: string,
    @Query('maxPricePaise') maxPricePaise?: string,
    @Query('inStockOnly') inStockOnly?: string,
    @Query('limit') limit?: string
  ) {
    return this.inputsService.discoverProducts({
      categoryCode,
      search,
      stateCode,
      sellerType,
      pgsStatus,
      npopStatus,
      minPricePaise: minPricePaise ? Number(minPricePaise) : undefined,
      maxPricePaise: maxPricePaise ? Number(maxPricePaise) : undefined,
      inStockOnly: inStockOnly === 'true',
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('products/:productId')
  public async getProductDetail(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('productId') productId: string
  ) {
    const actor = await this.extractOptionalActor(tenantId, userId, locale, authorization);
    return this.inputsService.getProductDetail(productId, actor);
  }

  @Get('cart')
  public async getCart(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.getCart(actor);
  }

  @Post('cart/items')
  @HttpCode(HttpStatus.OK)
  public async upsertCartItem(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: { productId: string; quantityPacks: number; notes?: string }
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.upsertCartItem(actor, body);
  }

  @Delete('cart/items/:productId')
  public async removeCartItem(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('productId') productId: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.removeCartItem(actor, productId);
  }

  @Post('orders/checkout')
  @HttpCode(HttpStatus.CREATED)
  public async checkoutDirectOrder(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: CheckoutInputOrderRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.checkoutDirectOrder(actor, body);
  }

  @Get('orders')
  public async listInputOrders(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Query('roleScope') roleScope?: 'BUYER' | 'SELLER' | 'ALL'
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.listInputOrders(actor, roleScope ?? 'ALL');
  }

  @Patch('orders/:orderId/status')
  public async updateInputOrderStatus(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body()
    body: {
      targetStatus: 'PROCESSING' | 'READY_FOR_PICKUP' | 'DISPATCHED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED';
      reason?: string;
    }
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.updateInputOrderStatus(actor, orderId, body);
  }

  // 5. FPO / FARMER GROUP BULK PROCUREMENT
  @Get('bulk-rfqs')
  public async listBulkRfqs(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.listBulkRfqs(actor);
  }

  @Post('bulk-rfqs')
  @HttpCode(HttpStatus.CREATED)
  public async createBulkRfq(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: CreateBulkRfqRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.createBulkRfq(actor, body);
  }

  @Post('bulk-rfqs/:bulkRfqId/quotations')
  @HttpCode(HttpStatus.CREATED)
  public async submitBulkQuotation(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('bulkRfqId') bulkRfqId: string,
    @Body() body: SubmitBulkQuotationRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.submitBulkQuotation(actor, bulkRfqId, body);
  }

  @Post('bulk-quotations/:quotationId/counter')
  @HttpCode(HttpStatus.OK)
  public async counterBulkQuotation(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string,
    @Body() body: CounterBulkQuotationRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.counterBulkQuotation(actor, quotationId, body);
  }

  @Post('bulk-quotations/:quotationId/accept')
  @HttpCode(HttpStatus.CREATED)
  public async acceptBulkQuotation(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('quotationId') quotationId: string
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.acceptBulkQuotation(actor, quotationId);
  }

  // 6. GC-14 ORGANIC INPUT APPLICATION INTEGRATION (EXPLICIT FARMER CONFIRMATION ONLY)
  @Post('orders/:orderId/record-organic-application')
  @HttpCode(HttpStatus.CREATED)
  public async recordOrganicApplicationFromOrder(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('orderId') orderId: string,
    @Body() body: RecordOrganicApplicationFromOrderRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.recordOrganicApplicationFromOrder(actor, orderId, body);
  }

  // 7. SUPPLIER QUALITY & PRODUCT COMPLAINTS
  @Get('complaints')
  public async listMyComplaints(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.listMyComplaints(actor);
  }

  @Post('complaints')
  @HttpCode(HttpStatus.CREATED)
  public async createProductComplaint(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: CreateProductComplaintRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.createProductComplaint(actor, body);
  }

  @Post('complaints/:complaintId/supplier-response')
  @HttpCode(HttpStatus.OK)
  public async respondToComplaint(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('complaintId') complaintId: string,
    @Body() body: { supplierResponseNotes: string }
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.respondToComplaint(actor, complaintId, body.supplierResponseNotes ?? '');
  }

  // 8. ADMIN GOVERNANCE ENDPOINTS
  @Get('admin/overview')
  public async getAdminGovernanceOverview(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.getAdminGovernanceOverview(actor);
  }

  @Patch('admin/sellers/:sellerProfileId/review')
  public async adminReviewSeller(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('sellerProfileId') sellerProfileId: string,
    @Body() body: AdminReviewSellerRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminReviewSeller(actor, sellerProfileId, body);
  }

  @Patch('admin/licences/:licenceId/review')
  public async adminReviewLicence(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('licenceId') licenceId: string,
    @Body() body: AdminReviewLicenceRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminReviewLicence(actor, licenceId, body);
  }

  @Patch('admin/products/:productId/review')
  public async adminReviewProduct(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('productId') productId: string,
    @Body() body: AdminReviewProductRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminReviewProduct(actor, productId, body);
  }

  @Patch('admin/products/:productId/organic-eligibility')
  public async adminReviewOrganicEligibility(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('productId') productId: string,
    @Body() body: AdminReviewOrganicEligibilityRequestDto
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminReviewOrganicEligibility(actor, productId, body);
  }

  @Patch('admin/complaints/:complaintId')
  public async adminUpdateComplaint(
    @Headers('x-krishisetu-tenant-id') tenantId: string | undefined,
    @Headers('x-krishisetu-user-id') userId: string | undefined,
    @Headers('x-krishisetu-locale') locale: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Param('complaintId') complaintId: string,
    @Body()
    body: {
      investigationStatus: AgriInputComplaintStatus;
      adminInvestigationNotes?: string;
      confirmedCounterfeitByAuthority?: boolean;
    }
  ) {
    const actor = await this.extractActorContext(tenantId, userId, locale, authorization);
    return this.inputsService.adminUpdateComplaint(actor, complaintId, body);
  }
}
