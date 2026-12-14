import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import {
  ActiveFarmerSession,
  AdminLogisticsDashboardDto,
  BuyerLogisticsDashboardDto,
  DeliveryExceptionType,
  enqueuePendingOfflineLogisticsUpdate,
  FarmerApiClientError,
  FarmerLogisticsDashboardDto,
  KrishiSetuApiClient,
  loadPendingOfflineLogisticsUpdates,
  LogisticsMode,
  PendingOfflineLogisticsUpdate,
  ProofMediaStage,
  QualityInspectionOutcome,
  removePendingOfflineLogisticsUpdates,
  ShipmentDetailDto,
  ShipmentStatus,
  ShipmentSummaryDto,
  TransporterLogisticsDashboardDto,
  TransporterVehicleType,
  TransportPaymentResponsibility,
  VehicleCapacityUnit,
  VerifiedTransporterDirectoryItemDto,
} from '../api/krishisetu-api.client';

export interface LogisticsFulfilmentHubProps {
  readonly role: 'FARMER' | 'BUYER' | 'TRANSPORTER';
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly t: FarmerTranslations;
  readonly isOnline?: boolean;
}

function formatInrFromPaise(paise: number): string {
  const rupees = (paise || 0) / 100;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getStatusBadgeClasses(status: ShipmentStatus): string {
  switch (status) {
    case 'COMPLETED':
    case 'DELIVERED':
      return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'DELIVERY_PENDING_CONFIRMATION':
    case 'READY_FOR_PICKUP':
      return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'IN_TRANSIT':
    case 'ARRIVED_AT_DESTINATION':
    case 'PICKED_UP':
      return 'bg-sky-100 text-sky-900 border-sky-200';
    case 'DISPUTED':
    case 'DELIVERY_FAILED':
    case 'RETURN_INITIATED':
    case 'RETURNED':
    case 'CANCELLED':
      return 'bg-red-100 text-red-900 border-red-200';
    default:
      return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

export function LogisticsFulfilmentHub(props: LogisticsFulfilmentHubProps) {
  const { role, session, apiClient, t, isOnline = true } = props;

  const [loading, setLoading] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [notice, setNotice] = useState<{
    readonly type: 'success' | 'error' | 'info';
    readonly text: string;
  } | null>(null);

  // Dashboards & Data
  const [farmerDash, setFarmerDash] =
    useState<FarmerLogisticsDashboardDto | null>(null);
  const [buyerDash, setBuyerDash] = useState<BuyerLogisticsDashboardDto | null>(
    null
  );
  const [transporterDash, setTransporterDash] =
    useState<TransporterLogisticsDashboardDto | null>(null);
  const [adminDash, setAdminDash] = useState<AdminLogisticsDashboardDto | null>(
    null
  );
  const [showAdminConsole, setShowAdminConsole] = useState<boolean>(false);
  const [shipments, setShipments] = useState<readonly ShipmentSummaryDto[]>([]);
  const [verifiedTransporters, setVerifiedTransporters] = useState<
    readonly VerifiedTransporterDirectoryItemDto[]
  >([]);
  const [includeArchived, setIncludeArchived] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Offline Queue (Transporter / Farmer transit updates)
  const [offlineQueue, setOfflineQueue] = useState<
    readonly PendingOfflineLogisticsUpdate[]
  >(() => loadPendingOfflineLogisticsUpdates(session.tenantId));

  // Selected Shipment Detail & POD Media Previews
  const [selectedShipment, setSelectedShipment] =
    useState<ShipmentDetailDto | null>(null);
  const [oneTimeOtpBanner, setOneTimeOtpBanner] = useState<string | null>(null);
  const [mediaPreviewUrls, setMediaPreviewUrls] = useState<
    Record<string, string>
  >({});

  // Create Shipment Modal State (Farmer)
  const [createOrderTarget, setCreateOrderTarget] = useState<
    FarmerLogisticsDashboardDto['ordersAwaitingPlanning'][number] | null
  >(null);
  const [createMode, setCreateMode] = useState<LogisticsMode>(
    'THIRD_PARTY_TRANSPORTER'
  );
  const [createQty, setCreateQty] = useState<string>('');
  const [createPickupLabel, setCreatePickupLabel] = useState<string>('');
  const [createDeliveryLabel, setCreateDeliveryLabel] = useState<string>('');
  const [createTransporterId, setCreateTransporterId] = useState<string>('');
  const [createVehicleId, setCreateVehicleId] = useState<string>('');
  const [createChargeRs, setCreateChargeRs] = useState<string>('0');
  const [createPayerResp, setCreatePayerResp] =
    useState<TransportPaymentResponsibility>('BUYER_PAID');
  const [createHandlingNotes, setCreateHandlingNotes] = useState<string>('');

  // Transporter Vehicle Form
  const [showAddVehicle, setShowAddVehicle] = useState<boolean>(false);
  const [vehType, setVehType] = useState<TransporterVehicleType>('MINI_TRUCK');
  const [vehRegNo, setVehRegNo] = useState<string>('');
  const [vehCapacityVal, setVehCapacityVal] = useState<string>('1500');
  const [vehCapacityUnit, setVehCapacityUnit] =
    useState<VehicleCapacityUnit>('KG');
  const [vehDriverName, setVehDriverName] = useState<string>('');
  const [vehDriverMobile, setVehDriverMobile] = useState<string>('');

  // Shipment Detail Action Forms
  const [assignTransporterId, setAssignTransporterId] = useState<string>('');
  const [assignVehicleId, setAssignVehicleId] = useState<string>('');
  const [schedulePickupAt, setSchedulePickupAt] = useState<string>('');
  const [pickupOtpInput, setPickupOtpInput] = useState<string>('');
  const [pickupQtyInput, setPickupQtyInput] = useState<string>('');
  const [pickupDriverAck, setPickupDriverAck] = useState<string>('');
  const [pickupRemarks, setPickupRemarks] = useState<string>('');

  const [transitTargetStatus, setTransitTargetStatus] = useState<
    | 'IN_TRANSIT'
    | 'ARRIVED_AT_DESTINATION'
    | 'DELIVERY_FAILED'
    | 'RETURN_INITIATED'
    | 'RETURNED'
  >('IN_TRANSIT');
  const [transitLocationLabel, setTransitLocationLabel] = useState<string>('');
  const [transitRemarks, setTransitRemarks] = useState<string>('');
  const [transitIsDelayed, setTransitIsDelayed] = useState<boolean>(false);
  const [transitLocationConsent, setTransitLocationConsent] =
    useState<boolean>(false);

  const [submitDelivQty, setSubmitDelivQty] = useState<string>('');
  const [submitDelivRecipient, setSubmitDelivRecipient] = useState<string>('');
  const [submitDelivRemarks, setSubmitDelivRemarks] = useState<string>('');

  const [buyerAcceptQty, setBuyerAcceptQty] = useState<string>('');
  const [buyerRejectQty, setBuyerRejectQty] = useState<string>('0');
  const [buyerQualityOutcome, setBuyerQualityOutcome] = useState<
    Exclude<QualityInspectionOutcome, 'PENDING'>
  >('ACCEPTED_GOOD');
  const [buyerDelivOtp, setBuyerDelivOtp] = useState<string>('');
  const [buyerRemarks, setBuyerRemarks] = useState<string>('');
  const [buyerDamageReason, setBuyerDamageReason] = useState<string>('');

  const [excType, setExcType] =
    useState<DeliveryExceptionType>('QUANTITY_MISMATCH');
  const [excAffectedQty, setExcAffectedQty] = useState<string>('');
  const [excDescription, setExcDescription] = useState<string>('');

  const [uploadStage, setUploadStage] =
    useState<ProofMediaStage>('DELIVERY_PROOF');
  const [uploadCaption, setUploadCaption] = useState<string>('');

  // Admin exception resolution state
  const [adminResolutionNotes, setAdminResolutionNotes] = useState<
    Record<string, string>
  >({});

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const [listRes] = await Promise.all([
        apiClient.listShipments(session, { includeArchived }),
      ]);
      setShipments(listRes.items ?? []);

      if (role === 'FARMER') {
        const [fDash, vTr] = await Promise.all([
          apiClient.getFarmerLogisticsDashboard(session),
          apiClient.listVerifiedTransporters(session).catch(() => ({ items: [] })),
        ]);
        setFarmerDash(fDash);
        setVerifiedTransporters(vTr.items ?? []);
      } else if (role === 'BUYER') {
        const [bDash, vTr] = await Promise.all([
          apiClient.getBuyerLogisticsDashboard(session),
          apiClient.listVerifiedTransporters(session).catch(() => ({ items: [] })),
        ]);
        setBuyerDash(bDash);
        setVerifiedTransporters(vTr.items ?? []);
      } else {
        const tDash = await apiClient.getTransporterLogisticsDashboard(session);
        setTransporterDash(tDash);
      }

      // Auto-detect logistics admin console access cleanly without surfacing 403 error
      if (typeof apiClient.getAdminLogisticsDashboard === 'function') {
        try {
          const aDash = await apiClient.getAdminLogisticsDashboard(session);
          setAdminDash(aDash);
        } catch {
          setAdminDash(null);
        }
      }
      setOfflineQueue(loadPendingOfflineLogisticsUpdates(session.tenantId));
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Unable to load logistics records right now. Please tap Refresh.',
      });
    } finally {
      setLoading(false);
    }
  }, [apiClient, includeArchived, role, session]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const openShipmentDetail = useCallback(
    async (shipmentId: string) => {
      setBusy(true);
      setOneTimeOtpBanner(null);
      try {
        const detail = await apiClient.getShipmentDetail(session, shipmentId);
        setSelectedShipment(detail);
        setPickupQtyInput(String(detail.plannedQuantity));
        setSubmitDelivQty(
          String(detail.dispatchedQuantity || detail.plannedQuantity)
        );
        setBuyerAcceptQty(
          String(
            detail.deliveredQuantity ||
              detail.dispatchedQuantity ||
              detail.plannedQuantity
          )
        );
        setBuyerRejectQty('0');
        setUploadStage(
          role === 'FARMER' ? 'PICKUP_LOADING' : 'DELIVERY_PROOF'
        );
      } catch (err) {
        setNotice({
          type: 'error',
          text:
            err instanceof FarmerApiClientError
              ? err.farmerFriendlyMessage
              : 'Could not load shipment details.',
        });
      } finally {
        setBusy(false);
      }
    },
    [apiClient, role, session]
  );

  // Load authenticated blob previews for proof media when shipment detail changes
  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    if (!selectedShipment || selectedShipment.proofMedia.length === 0) {
      setMediaPreviewUrls({});
      return;
    }
    void (async () => {
      const nextMap: Record<string, string> = {};
      for (const m of selectedShipment.proofMedia) {
        try {
          const blob = await apiClient.fetchProofMediaBlob(
            session,
            m.downloadPath
          );
          if (cancelled) return;
          const objUrl = URL.createObjectURL(blob);
          createdUrls.push(objUrl);
          nextMap[m.id] = objUrl;
        } catch {
          // Ignore individual preview error
        }
      }
      if (!cancelled) {
        setMediaPreviewUrls(nextMap);
      }
    })();
    return () => {
      cancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [apiClient, selectedShipment, session]);

  const filteredShipments = useMemo(() => {
    if (statusFilter === 'ALL') return shipments;
    return shipments.filter((s) => s.shipmentStatus === statusFilter);
  }, [shipments, statusFilter]);

  const selectedCreateTransporter = useMemo(
    () =>
      verifiedTransporters.find((tr) => tr.id === createTransporterId) ?? null,
    [createTransporterId, verifiedTransporters]
  );

  const selectedAssignTransporter = useMemo(
    () =>
      verifiedTransporters.find((tr) => tr.id === assignTransporterId) ?? null,
    [assignTransporterId, verifiedTransporters]
  );

  // ==========================================================================
  // HANDLERS
  // ==========================================================================
  const handleCreateShipmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createOrderTarget) return;
    setBusy(true);
    setNotice(null);
    try {
      const chargeRupees = Number.parseFloat(createChargeRs) || 0;
      const chargePaise = Math.max(0, Math.round(chargeRupees * 100));
      const detail = await apiClient.createShipment(session, {
        orderId: createOrderTarget.orderId,
        logisticsMode: createMode,
        plannedQuantity:
          Number.parseFloat(createQty) || createOrderTarget.outstandingQuantity,
        pickupLocationLabel:
          createPickupLabel.trim() || createOrderTarget.pickupLocationLabel,
        deliveryLocationLabel:
          createDeliveryLabel.trim() ||
          createOrderTarget.deliveryLocationLabel ||
          'Buyer Delivery Point',
        transporterProfileId:
          createMode === 'BUYER_PICKUP' ? null : createTransporterId || null,
        vehicleId: createMode === 'BUYER_PICKUP' ? null : createVehicleId || null,
        quotedTransportChargesPaise: chargePaise,
        agreedTransportChargesPaise: chargePaise,
        transportPaymentResponsibility:
          createMode === 'BUYER_PICKUP' ? 'BUYER_PICKUP_NONE' : createPayerResp,
        specialHandlingInstructions: createHandlingNotes.trim() || null,
      });
      setCreateOrderTarget(null);
      setSelectedShipment(detail);
      setNotice({
        type: 'success',
        text: `Shipment ${detail.shipmentReference} planned successfully.`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not create shipment. Please check remaining order quantity.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAddVehicleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.upsertTransporterVehicle(session, {
        vehicleType: vehType,
        registrationNumber: vehRegNo.trim(),
        capacityValue: Number.parseFloat(vehCapacityVal) || 1000,
        capacityUnit: vehCapacityUnit,
        driverName: vehDriverName.trim(),
        driverMobileE164: vehDriverMobile.trim(),
        isAvailable: true,
      });
      setShowAddVehicle(false);
      setVehRegNo('');
      setVehDriverName('');
      setVehDriverMobile('');
      setNotice({
        type: 'success',
        text: 'Vehicle added to your transporter fleet.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not save vehicle details.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTransporterAvailability = async () => {
    if (!transporterDash) return;
    setBusy(true);
    try {
      await apiClient.updateMyTransporterProfile(session, {
        serviceAvailable: !transporterDash.profile.serviceAvailable,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not update availability.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAssignTransporter = async () => {
    if (!selectedShipment || !assignTransporterId) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.assignTransporter(
        session,
        selectedShipment.id,
        {
          transporterProfileId: assignTransporterId,
          vehicleId: assignVehicleId || null,
        }
      );
      setSelectedShipment(updated);
      setNotice({
        type: 'success',
        text: `Assigned transporter ${updated.transporterName ?? ''}.`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not assign transporter.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSchedulePickup = async () => {
    if (!selectedShipment || !schedulePickupAt) return;
    setBusy(true);
    setNotice(null);
    try {
      const iso = new Date(schedulePickupAt).toISOString();
      const updated = await apiClient.schedulePickup(
        session,
        selectedShipment.id,
        { scheduledPickupAtIso: iso }
      );
      setSelectedShipment(updated);
      setNotice({
        type: 'success',
        text: 'Pickup schedule saved.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not schedule pickup.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkReadyForPickup = async () => {
    if (!selectedShipment) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.markReadyForPickup(
        session,
        selectedShipment.id,
        { generatePickupOtp: true }
      );
      setSelectedShipment(updated);
      if (updated.generatedOtpCode) {
        setOneTimeOtpBanner(
          `Pickup Handover OTP: ${updated.generatedOtpCode} (Share with transporter/buyer at loading)`
        );
      }
      setNotice({
        type: 'success',
        text: 'Shipment marked ready for pickup.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not mark ready for pickup.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTransporterAcceptPickup = async () => {
    if (!selectedShipment) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.transporterAcceptPickup(
        session,
        selectedShipment.id,
        {
          driverAcknowledgementName:
            selectedShipment.driverName || session.displayName,
        }
      );
      setSelectedShipment(updated);
      setNotice({
        type: 'success',
        text: 'Pickup accepted. Awaiting farmer handover confirmation at farm gate.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not accept pickup.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPickupHandover = async () => {
    if (!selectedShipment) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.confirmPickupHandover(
        session,
        selectedShipment.id,
        {
          confirmedPickupQuantity:
            Number.parseFloat(pickupQtyInput) ||
            selectedShipment.plannedQuantity,
          pickupOtpCode: pickupOtpInput.trim() || undefined,
          driverAcknowledgementName:
            pickupDriverAck.trim() ||
            selectedShipment.driverName ||
            'Driver Confirmed',
          remarks: pickupRemarks.trim() || undefined,
          idempotencyKey: `pickup-${selectedShipment.id}-${Date.now()}`,
        }
      );
      setSelectedShipment(updated);
      setOneTimeOtpBanner(null);
      setPickupOtpInput('');
      setNotice({
        type: 'success',
        text: `Pickup handover confirmed (${updated.dispatchedQuantity} ${updated.unit}).`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not confirm pickup handover.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTransitStatusUpdate = async () => {
    if (!selectedShipment) return;
    const idempotencyKey = `transit-${selectedShipment.id}-${transitTargetStatus}-${Date.now()}`;
    const payload = {
      targetStatus: transitTargetStatus,
      locationLabel: transitLocationLabel.trim() || undefined,
      remarks: transitRemarks.trim() || undefined,
      isDelayed: transitIsDelayed,
      locationConsentGranted: transitLocationConsent,
      locationLat: transitLocationConsent ? 19.9975 : undefined,
      locationLng: transitLocationConsent ? 73.7898 : undefined,
      offlineCapturedAtIso: !isOnline ? new Date().toISOString() : undefined,
      idempotencyKey,
    } as const;

    if (!isOnline) {
      const next = enqueuePendingOfflineLogisticsUpdate({
        idempotencyKey,
        tenantId: session.tenantId,
        shipmentId: selectedShipment.id,
        shipmentReference: selectedShipment.shipmentReference,
        capturedAtIso: new Date().toISOString(),
        payload,
      });
      setOfflineQueue(next);
      setNotice({
        type: 'info',
        text: 'Saved transit update offline on this device. Tap Sync Offline Updates when back online.',
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.updateTransitStatus(
        session,
        selectedShipment.id,
        payload
      );
      setSelectedShipment(updated);
      setTransitRemarks('');
      setNotice({
        type: 'success',
        text: `Shipment updated to ${formatStatusLabel(updated.shipmentStatus)}.`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not update transit status.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncOfflineUpdates = async () => {
    if (offlineQueue.length === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const grouped = new Map<string, PendingOfflineLogisticsUpdate[]>();
      for (const item of offlineQueue) {
        const list = grouped.get(item.shipmentId) ?? [];
        list.push(item);
        grouped.set(item.shipmentId, list);
      }
      const syncedKeys: string[] = [];
      for (const [shipmentId, items] of grouped.entries()) {
        await apiClient.syncOfflineStatusBatch(session, shipmentId, {
          events: items.map((i) => i.payload),
        });
        for (const i of items) syncedKeys.push(i.idempotencyKey);
      }
      const remaining = removePendingOfflineLogisticsUpdates(
        session.tenantId,
        syncedKeys
      );
      setOfflineQueue(remaining);
      setNotice({
        type: 'success',
        text: `Synchronized ${syncedKeys.length} offline logistics update(s).`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Some offline updates could not be synchronized yet.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDeliveryProof = async () => {
    if (!selectedShipment) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.submitDeliveryProof(
        session,
        selectedShipment.id,
        {
          deliveredQuantity:
            Number.parseFloat(submitDelivQty) ||
            selectedShipment.dispatchedQuantity ||
            selectedShipment.plannedQuantity,
          recipientName: submitDelivRecipient.trim() || undefined,
          remarks: submitDelivRemarks.trim() || undefined,
          generateDeliveryOtp: true,
          idempotencyKey: `submit-deliv-${selectedShipment.id}-${Date.now()}`,
        }
      );
      setSelectedShipment(updated);
      if (updated.generatedOtpCode) {
        setOneTimeOtpBanner(
          `Delivery Confirmation OTP: ${updated.generatedOtpCode} (Buyer enters this to accept delivery)`
        );
      }
      setNotice({
        type: 'success',
        text: 'Delivery proof submitted. Awaiting buyer confirmation.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not submit delivery proof.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBuyerDelivery = async () => {
    if (!selectedShipment) return;
    setBusy(true);
    setNotice(null);
    try {
      const updated = await apiClient.confirmBuyerDelivery(
        session,
        selectedShipment.id,
        {
          acceptedQuantity: Number.parseFloat(buyerAcceptQty) || 0,
          rejectedQuantity: Number.parseFloat(buyerRejectQty) || 0,
          qualityInspectionOutcome: buyerQualityOutcome,
          deliveryOtpCode: buyerDelivOtp.trim() || undefined,
          buyerRemarks: buyerRemarks.trim() || undefined,
          damageOrRejectionReason: buyerDamageReason.trim() || undefined,
          deliveryIdempotencyKey: `buyer-confirm-${selectedShipment.id}-${Date.now()}`,
        }
      );
      setSelectedShipment(updated);
      setBuyerDelivOtp('');
      setNotice({
        type: 'success',
        text: `Delivery confirmed. Accepted ${updated.acceptedQuantity} ${updated.unit}.`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not confirm delivery acceptance.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadProofFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !selectedShipment) return;
    setBusy(true);
    setNotice(null);
    try {
      const contentBase64 = await readFileAsBase64(file);
      await apiClient.uploadProofMedia(session, selectedShipment.id, {
        proofStage: uploadStage,
        fileName: file.name,
        mimeType: file.type || 'image/jpeg',
        contentBase64,
        caption: uploadCaption.trim() || undefined,
      });
      setUploadCaption('');
      const refreshed = await apiClient.getShipmentDetail(
        session,
        selectedShipment.id
      );
      setSelectedShipment(refreshed);
      setNotice({
        type: 'success',
        text: `Uploaded proof media "${file.name}" securely.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not upload proof file. Allowed formats: JPEG, PNG, WebP, PDF (max 10 MB).',
      });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handleRaiseException = async () => {
    if (!selectedShipment || excDescription.trim().length < 5) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiClient.createDeliveryException(session, selectedShipment.id, {
        exceptionType: excType,
        affectedQuantity: excAffectedQty
          ? Number.parseFloat(excAffectedQty)
          : null,
        description: excDescription.trim(),
      });
      setExcDescription('');
      setExcAffectedQty('');
      const refreshed = await apiClient.getShipmentDetail(
        session,
        selectedShipment.id
      );
      setSelectedShipment(refreshed);
      setNotice({
        type: 'info',
        text: 'Delivery issue logged for review and audit tracking.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not log delivery issue.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveView = async (shipmentId: string) => {
    setBusy(true);
    try {
      await apiClient.archiveShipmentView(session, shipmentId);
      setSelectedShipment(null);
      setNotice({
        type: 'success',
        text: 'Completed shipment archived from your active view (historical records preserved).',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Only completed, cancelled, or returned shipments can be archived.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminVerifyTransporter = async (
    profileId: string,
    decision: 'VERIFIED' | 'REJECTED' | 'SUSPENDED'
  ) => {
    setBusy(true);
    try {
      await apiClient.verifyTransporterAsAdmin(session, profileId, {
        decision,
        notes: `Admin decision: ${decision}`,
      });
      setNotice({
        type: 'success',
        text: `Transporter verification updated to ${decision}.`,
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not update transporter verification.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminResolveException = async (
    exceptionId: string,
    resolutionStatus:
      | 'RESOLVED_BUYER_FAVOR'
      | 'RESOLVED_FARMER_FAVOR'
      | 'RESOLVED_PARTIAL_ADJUSTMENT'
      | 'RESOLVED_RETURN_INITIATED'
      | 'CLOSED'
  ) => {
    const notes =
      (adminResolutionNotes[exceptionId] ?? '').trim() ||
      `Resolved as ${formatStatusLabel(resolutionStatus)}`;
    setBusy(true);
    try {
      await apiClient.resolveDeliveryException(session, exceptionId, {
        resolutionStatus,
        resolutionNotes: notes,
      });
      setNotice({
        type: 'success',
        text: 'Delivery exception resolved and recorded in audit trail.',
      });
      await loadDashboard();
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof FarmerApiClientError
            ? err.farmerFriendlyMessage
            : 'Could not resolve delivery exception.',
      });
    } finally {
      setBusy(false);
    }
  };

  // ==========================================================================
  // RENDER
  // ==========================================================================
  const headingTitle =
    role === 'FARMER'
      ? t.farmerLogisticsTitle
      : role === 'BUYER'
        ? t.buyerLogisticsTitle
        : t.transporterPortalTitle;
  const headingSubtitle =
    role === 'FARMER'
      ? t.farmerLogisticsSubtitle
      : role === 'BUYER'
        ? t.buyerLogisticsSubtitle
        : t.transporterRegistrationSubtitle;

  return (
    <section
      data-testid={`logistics-fulfilment-hub-${role.toLowerCase()}`}
      className="space-y-5"
    >
      {/* Header Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-900">
            <Truck className="h-5 w-5" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              {headingTitle}
            </h2>
          </div>
          <p className="max-w-2xl text-xs text-slate-600">{headingSubtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {offlineQueue.length > 0 && (
            <button
              type="button"
              disabled={!isOnline || busy}
              data-testid="sync-offline-logistics-btn"
              onClick={() => void handleSyncOfflineUpdates()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {t.syncOfflineLogisticsButton} ({offlineQueue.length})
              </span>
            </button>
          )}
          {adminDash && (
            <button
              type="button"
              data-testid="toggle-admin-logistics-btn"
              onClick={() => setShowAdminConsole((prev) => !prev)}
              className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                showAdminConsole
                  ? 'border-emerald-800 bg-emerald-800 text-white'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t.adminLogisticsTitle}</span>
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDashboard()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            Offline mode active. Transit updates can be captured locally and
            synchronized when connectivity returns.
          </span>
        </div>
      )}

      {/* Status Notice */}
      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 text-xs ${
            notice.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-900'
              : notice.type === 'info'
                ? 'border-amber-200 bg-amber-50 text-amber-950'
                : 'border-emerald-200 bg-emerald-50 text-emerald-950'
          }`}
        >
          <p className="font-medium">{notice.text}</p>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-bold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ====================================================================
          ADMIN LOGISTICS GOVERNANCE CONSOLE (When toggled by authorized admin)
          ==================================================================== */}
      {showAdminConsole && adminDash && (
        <div
          data-testid="admin-logistics-governance-console"
          className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-emerald-950">
              {t.adminLogisticsTitle}
            </h3>
            <span className="text-xs font-semibold text-emerald-900 tabular-nums">
              Agreed Transport Charges:{' '}
              {formatInrFromPaise(adminDash.totalAgreedTransportChargesPaise)}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Active Shipments</p>
              <p className="mt-1 text-xl font-bold text-slate-900 tabular-nums">
                {adminDash.activeShipmentsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Pending Verifications</p>
              <p className="mt-1 text-xl font-bold text-amber-700 tabular-nums">
                {adminDash.pendingTransporterVerificationsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Open Exceptions</p>
              <p className="mt-1 text-xl font-bold text-red-700 tabular-nums">
                {adminDash.openExceptionsCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <p className="text-[11px] text-slate-500">Completed Deliveries</p>
              <p className="mt-1 text-xl font-bold text-emerald-800 tabular-nums">
                {adminDash.completedShipmentsCount}
              </p>
            </div>
          </div>

          {/* Pending Transporter Verification Queue */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
              Pending Transporter Verification (
              {adminDash.pendingTransporters.length})
            </h4>
            {adminDash.pendingTransporters.length === 0 ? (
              <p className="text-xs text-slate-500">
                No transporters waiting for verification.
              </p>
            ) : (
              <div className="space-y-2">
                {adminDash.pendingTransporters.map((tr) => (
                  <div
                    key={tr.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {tr.transporterName} ({tr.publicDisplayId})
                      </p>
                      <p className="text-xs text-slate-600">
                        {tr.entityType} · {tr.mobileMasked} · Regions:{' '}
                        {tr.operatingRegions.join(', ') || 'All'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleAdminVerifyTransporter(tr.id, 'VERIFIED')
                        }
                        className="min-h-[38px] rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        Approve &amp; Verify
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleAdminVerifyTransporter(tr.id, 'REJECTED')
                        }
                        className="min-h-[38px] rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Open Exceptions Resolution */}
          {adminDash.openExceptions.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-red-900">
                Open Delivery Exceptions ({adminDash.openExceptions.length})
              </h4>
              {adminDash.openExceptions.map((ex) => (
                <div
                  key={ex.id}
                  className="space-y-2 rounded-xl border border-red-200 bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900">
                      {ex.exceptionReference} · {formatStatusLabel(ex.exceptionType)}
                    </p>
                    <span className="rounded-lg bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-900">
                      {ex.exceptionStatus}
                    </span>
                  </div>
                  <p className="text-xs text-slate-700">{ex.description}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={adminResolutionNotes[ex.id] ?? ''}
                      onChange={(e) =>
                        setAdminResolutionNotes((prev) => ({
                          ...prev,
                          [ex.id]: e.target.value,
                        }))
                      }
                      placeholder="Mandatory resolution notes..."
                      className="min-h-[38px] flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleAdminResolveException(
                          ex.id,
                          'RESOLVED_PARTIAL_ADJUSTMENT'
                        )
                      }
                      className="min-h-[38px] rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Resolve Partial
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleAdminResolveException(
                          ex.id,
                          'RESOLVED_RETURN_INITIATED'
                        )
                      }
                      className="min-h-[38px] rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950"
                    >
                      Initiate Return
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          ROLE-SPECIFIC KPI CARDS
          ==================================================================== */}
      {role === 'FARMER' && farmerDash && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Awaiting Planning</p>
            <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
              {farmerDash.ordersAwaitingPlanningCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Ready for Pickup</p>
            <p className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
              {farmerDash.readyForPickupCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">In Progress</p>
            <p className="mt-1 text-2xl font-bold text-sky-800 tabular-nums">
              {farmerDash.shipmentsInProgressCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Pending Buyer Confirm</p>
            <p className="mt-1 text-2xl font-bold text-amber-800 tabular-nums">
              {farmerDash.deliveriesPendingConfirmationCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Completed</p>
            <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">
              {farmerDash.completedDeliveriesCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Disputes / Issues</p>
            <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
              {farmerDash.disputesAndExceptionsCount}
            </p>
          </div>
        </div>
      )}

      {role === 'BUYER' && buyerDash && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Expected Deliveries</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {buyerDash.expectedDeliveriesCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">In Transit</p>
            <p className="mt-1 text-2xl font-bold text-sky-800 tabular-nums">
              {buyerDash.inTransitShipmentsCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Awaiting Confirmation</p>
            <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
              {buyerDash.awaitingConfirmationCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Partial Deliveries</p>
            <p className="mt-1 text-2xl font-bold text-indigo-800 tabular-nums">
              {buyerDash.partialDeliveriesCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Completed</p>
            <p className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
              {buyerDash.completedOrdersCount}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
            <p className="text-[11px] text-slate-500">Disputes</p>
            <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
              {buyerDash.deliveryDisputesCount}
            </p>
          </div>
        </div>
      )}

      {role === 'TRANSPORTER' && transporterDash && (
        <div className="space-y-4">
          {/* Transporter Profile & Verification Strip */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {transporterDash.profile.transporterName}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    ({transporterDash.profile.publicDisplayId})
                  </span>
                </p>
                <p className="text-xs text-slate-600">
                  {transporterDash.profile.entityType} ·{' '}
                  {transporterDash.profile.mobileMasked} · Regions:{' '}
                  {transporterDash.profile.operatingRegions.join(', ') ||
                    'Not specified'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="transporter-verification-badge"
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                    transporterDash.profile.verificationStatus === 'VERIFIED'
                      ? 'border-emerald-200 bg-emerald-100 text-emerald-900'
                      : transporterDash.profile.verificationStatus ===
                          'PENDING_VERIFICATION'
                        ? 'border-amber-200 bg-amber-100 text-amber-900'
                        : 'border-red-200 bg-red-100 text-red-900'
                  }`}
                >
                  {formatStatusLabel(
                    transporterDash.profile.verificationStatus
                  )}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleTransporterAvailability()}
                  className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    transporterDash.profile.serviceAvailable
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-slate-300 bg-slate-100 text-slate-700'
                  }`}
                >
                  {transporterDash.profile.serviceAvailable
                    ? 'Available for Trips'
                    : 'Paused / Unavailable'}
                </button>
              </div>
            </div>

            {transporterDash.profile.verificationStatus !== 'VERIFIED' && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950">
                Your transporter account is currently{' '}
                <strong>
                  {formatStatusLabel(
                    transporterDash.profile.verificationStatus
                  )}
                </strong>
                . You can add your vehicles and drivers now; shipment
                assignments unlock once an administrator verifies your profile.
              </p>
            )}
          </div>

          {/* Transporter KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] text-slate-500">Assigned</p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                {transporterDash.assignedShipmentsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] text-slate-500">Upcoming Pickups</p>
              <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
                {transporterDash.upcomingPickupsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] text-slate-500">Active Trips</p>
              <p className="mt-1 text-2xl font-bold text-sky-800 tabular-nums">
                {transporterDash.activeTripsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] text-slate-500">Awaiting Buyer</p>
              <p className="mt-1 text-2xl font-bold text-amber-800 tabular-nums">
                {transporterDash.deliveryPendingCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] text-slate-500">Completed</p>
              <p className="mt-1 text-2xl font-bold text-emerald-800 tabular-nums">
                {transporterDash.completedShipmentsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] text-slate-500">Failed / Issues</p>
              <p className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
                {transporterDash.failedDeliveriesCount}
              </p>
            </div>
          </div>

          {/* Vehicle Fleet Management */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {t.vehicleFleetTitle} ({transporterDash.profile.vehicles.length})
              </h3>
              <button
                type="button"
                data-testid="open-add-vehicle-btn"
                onClick={() => setShowAddVehicle((prev) => !prev)}
                className="min-h-[38px] rounded-xl bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                {t.addVehicleButton}
              </button>
            </div>

            {showAddVehicle && (
              <form
                onSubmit={handleAddVehicleSubmit}
                className="grid grid-cols-1 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 sm:grid-cols-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Vehicle Type
                  </label>
                  <select
                    value={vehType}
                    onChange={(e) =>
                      setVehType(e.target.value as TransporterVehicleType)
                    }
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="MINI_TRUCK">Mini Truck</option>
                    <option value="PICKUP_VAN">Pickup Van</option>
                    <option value="TEMPO">Tempo</option>
                    <option value="TRACTOR_TROLLEY">Tractor Trolley</option>
                    <option value="TRUCK_6_WHEELER">6-Wheeler Truck</option>
                    <option value="TRUCK_10_WHEELER">10-Wheeler Truck</option>
                    <option value="REFRIGERATED_VAN">Refrigerated Van</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Registration Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={vehRegNo}
                    onChange={(e) => setVehRegNo(e.target.value)}
                    placeholder="MH-15-AB-1234"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Capacity *
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="0.1"
                      required
                      value={vehCapacityVal}
                      onChange={(e) => setVehCapacityVal(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Unit
                    </label>
                    <select
                      value={vehCapacityUnit}
                      onChange={(e) =>
                        setVehCapacityUnit(
                          e.target.value as VehicleCapacityUnit
                        )
                      }
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2 text-xs"
                    >
                      <option value="KG">KG</option>
                      <option value="METRIC_TONNE">Tonnes</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Driver Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={vehDriverName}
                    onChange={(e) => setVehDriverName(e.target.value)}
                    placeholder="Ramesh Driver"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Driver Mobile (+91) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={vehDriverMobile}
                    onChange={(e) => setVehDriverMobile(e.target.value)}
                    placeholder="+919822001122"
                    className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[40px] w-full rounded-xl bg-emerald-800 px-3 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    Save Vehicle
                  </button>
                </div>
              </form>
            )}

            {transporterDash.profile.vehicles.length === 0 ? (
              <p className="text-xs text-slate-500">
                No vehicles registered yet. Add at least one vehicle to accept
                produce pickups.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {transporterDash.profile.vehicles.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs"
                  >
                    <p className="font-bold text-slate-900">
                      {v.registrationNumber} · {formatStatusLabel(v.vehicleType)}
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      Capacity: {v.capacityValue} {v.capacityUnit} ({v.capacityKg}{' '}
                      kg)
                    </p>
                    <p className="mt-0.5 text-slate-600">
                      Driver: {v.driverName} ({v.driverMobileMasked})
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          FARMER: CONFIRMED ORDERS AWAITING DISPATCH PLANNING
          ==================================================================== */}
      {role === 'FARMER' &&
        farmerDash &&
        farmerDash.ordersAwaitingPlanning.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
            <h3 className="text-sm font-bold text-amber-950">
              {t.ordersAwaitingPlanningTitle} (
              {farmerDash.ordersAwaitingPlanning.length})
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {farmerDash.ordersAwaitingPlanning.map((ord) => (
                <div
                  key={ord.orderId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3.5"
                >
                  <div>
                    <p className="text-xs font-bold text-emerald-900 tabular-nums">
                      {ord.orderReference} · {ord.cropName}
                    </p>
                    <p className="text-xs text-slate-700">
                      Buyer: {ord.buyerDisplayName}
                    </p>
                    <p className="text-xs font-semibold text-slate-900 tabular-nums">
                      Remaining: {ord.outstandingQuantity} /{' '}
                      {ord.confirmedQuantity} {ord.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    data-testid={`plan-shipment-btn-${ord.orderReference}`}
                    onClick={() => {
                      setCreateOrderTarget(ord);
                      setCreateQty(String(ord.outstandingQuantity));
                      setCreatePickupLabel(ord.pickupLocationLabel);
                      setCreateDeliveryLabel(
                        ord.deliveryLocationLabel || 'Buyer Delivery Address'
                      );
                      setCreateMode(
                        ord.deliveryTerms === 'FARM_PICKUP'
                          ? 'BUYER_PICKUP'
                          : 'THIRD_PARTY_TRANSPORTER'
                      );
                      setCreateTransporterId('');
                      setCreateVehicleId('');
                      setCreateChargeRs('0');
                      setCreateHandlingNotes('');
                    }}
                    className="min-h-[42px] rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    {t.createShipmentButton}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

      {/* ====================================================================
          SHIPMENTS LIST WITH FILTER & ARCHIVE TOGGLE
          ==================================================================== */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                'ALL',
                'PLANNED',
                'READY_FOR_PICKUP',
                'IN_TRANSIT',
                'DELIVERY_PENDING_CONFIRMATION',
                'COMPLETED',
                'DISPUTED',
              ] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] rounded-xl border px-3 py-1 text-xs font-semibold transition ${
                  statusFilter === st
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {st === 'ALL' ? 'All' : formatStatusLabel(st)}
              </button>
            ))}
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-800"
            />
            <span>Show Archived</span>
          </label>
        </div>

        {filteredShipments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center">
            <Package className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-700">
              {t.noShipmentsEmpty}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filteredShipments.map((s) => (
              <article
                key={s.id}
                data-testid={`shipment-card-${s.shipmentReference}`}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-emerald-900 tabular-nums">
                        {s.shipmentReference} · Order {s.orderReference}
                      </p>
                      <h4 className="text-sm font-bold text-slate-900">
                        {s.cropName}
                        {s.varietySeedName ? ` (${s.varietySeedName})` : ''} ·{' '}
                        {s.plannedQuantity} {s.unit}
                      </h4>
                    </div>
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${getStatusBadgeClasses(
                        s.shipmentStatus
                      )}`}
                    >
                      {formatStatusLabel(s.shipmentStatus)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                      <span className="truncate">
                        Pickup: {s.pickupLocationLabel}
                      </span>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
                      <span className="truncate">
                        Delivery: {s.deliveryLocationLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 tabular-nums">
                    <span>Mode: {formatStatusLabel(s.logisticsMode)}</span>
                    {s.transporterName && (
                      <span>Transporter: {s.transporterName}</span>
                    )}
                    {s.vehicleRegistrationNumber && (
                      <span>Vehicle: {s.vehicleRegistrationNumber}</span>
                    )}
                    {s.agreedTransportChargesPaise > 0 && (
                      <span>
                        Transport:{' '}
                        {formatInrFromPaise(s.agreedTransportChargesPaise)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    Delivered: {s.deliveredQuantity} · Accepted:{' '}
                    {s.acceptedQuantity} {s.unit}
                  </span>
                  <button
                    type="button"
                    data-testid={`open-shipment-detail-${s.shipmentReference}`}
                    onClick={() => void openShipmentDetail(s.id)}
                    className="min-h-[38px] rounded-xl bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900"
                  >
                    Manage / Track
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* ====================================================================
          MODAL 1: CREATE SHIPMENT FROM CONFIRMED ORDER (FARMER)
          ==================================================================== */}
      {createOrderTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleCreateShipmentSubmit}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4 my-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {t.createShipmentButton.replace(/^\+\s*/, '')}
                </h3>
                <p className="text-xs text-slate-600">
                  {createOrderTarget.orderReference} ·{' '}
                  {createOrderTarget.cropName} (Remaining:{' '}
                  {createOrderTarget.outstandingQuantity}{' '}
                  {createOrderTarget.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOrderTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Logistics Mode *
                </label>
                <select
                  value={createMode}
                  onChange={(e) =>
                    setCreateMode(e.target.value as LogisticsMode)
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                >
                  <option value="BUYER_PICKUP">
                    Buyer Farm Pickup (No Transporter)
                  </option>
                  <option value="FARMER_ARRANGED">
                    Farmer-Arranged Transport
                  </option>
                  <option value="BUYER_ARRANGED">
                    Buyer-Arranged Transport
                  </option>
                  <option value="THIRD_PARTY_TRANSPORTER">
                    Third-Party Verified Transporter
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Planned Shipment Quantity ({createOrderTarget.unit}) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  max={createOrderTarget.outstandingQuantity}
                  step="0.01"
                  required
                  value={createQty}
                  onChange={(e) => setCreateQty(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Pickup Location *
                </label>
                <input
                  type="text"
                  required
                  value={createPickupLabel}
                  onChange={(e) => setCreatePickupLabel(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-800">
                  Delivery Location *
                </label>
                <input
                  type="text"
                  required
                  value={createDeliveryLabel}
                  onChange={(e) => setCreateDeliveryLabel(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs"
                />
              </div>
            </div>

            {createMode !== 'BUYER_PICKUP' && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Verified Transporter (Optional now)
                    </label>
                    <select
                      value={createTransporterId}
                      onChange={(e) => {
                        setCreateTransporterId(e.target.value);
                        setCreateVehicleId('');
                      }}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    >
                      <option value="">Assign later</option>
                      {verifiedTransporters.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.transporterName} ({tr.publicDisplayId})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Vehicle
                    </label>
                    <select
                      value={createVehicleId}
                      disabled={!selectedCreateTransporter}
                      onChange={(e) => setCreateVehicleId(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs disabled:bg-slate-100"
                    >
                      <option value="">Select vehicle</option>
                      {(selectedCreateTransporter?.availableVehicles ?? []).map(
                        (v) => (
                          <option key={v.id} value={v.id}>
                            {v.registrationNumber} ({v.capacityKg} kg)
                          </option>
                        )
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Agreed Transport Charge (INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={createChargeRs}
                      onChange={(e) => setCreateChargeRs(e.target.value)}
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-800">
                      Who Pays Transport?
                    </label>
                    <select
                      value={createPayerResp}
                      onChange={(e) =>
                        setCreatePayerResp(
                          e.target.value as TransportPaymentResponsibility
                        )
                      }
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    >
                      <option value="BUYER_PAID">Buyer Paid</option>
                      <option value="FARMER_PAID">Farmer Paid</option>
                      <option value="SHARED">Shared</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-800">
                Special Handling Instructions
              </label>
              <input
                type="text"
                value={createHandlingNotes}
                onChange={(e) => setCreateHandlingNotes(e.target.value)}
                placeholder="Keep crates shaded; handle organic grapes carefully"
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOrderTarget(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] rounded-xl bg-emerald-800 px-5 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                Create Shipment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ====================================================================
          MODAL 2: SHIPMENT DETAIL, PICKUP, TRACKING, POD & BUYER ACCEPTANCE
          ==================================================================== */}
      {selectedShipment && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="shipment-detail-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6 overflow-y-auto"
        >
          <div className="my-auto max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-5 sm:p-6 shadow-2xl space-y-5">
            {/* Top Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-bold text-emerald-900 tabular-nums">
                  {selectedShipment.shipmentReference} · Order{' '}
                  {selectedShipment.orderReference}
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {selectedShipment.cropName} ·{' '}
                  {selectedShipment.plannedQuantity} {selectedShipment.unit}
                </h3>
                <p className="text-xs text-slate-600">
                  Farmer: {selectedShipment.farmerDisplayName} → Buyer:{' '}
                  {selectedShipment.buyerDisplayName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${getStatusBadgeClasses(
                    selectedShipment.shipmentStatus
                  )}`}
                >
                  {formatStatusLabel(selectedShipment.shipmentStatus)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedShipment(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {oneTimeOtpBanner && (
              <div
                data-testid="one-time-otp-banner"
                className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-bold text-emerald-950"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>{oneTimeOtpBanner}</span>
              </div>
            )}

            {/* Order Quantity Reconciliation Bar */}
            {selectedShipment.orderReconciliation && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span>{t.orderReconciliationTitle}</span>
                  <span className="text-emerald-800">
                    {formatStatusLabel(
                      selectedShipment.orderReconciliation.fulfilmentStatus
                    )}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-[11px] sm:grid-cols-6 tabular-nums">
                  <div>
                    <span className="text-slate-500">Confirmed</span>
                    <p className="font-bold">
                      {
                        selectedShipment.orderReconciliation
                          .originalConfirmedQuantity
                      }
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Planned</span>
                    <p className="font-bold">
                      {
                        selectedShipment.orderReconciliation
                          .plannedShipmentQuantity
                      }
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Dispatched</span>
                    <p className="font-bold">
                      {selectedShipment.orderReconciliation.dispatchedQuantity}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Delivered</span>
                    <p className="font-bold">
                      {selectedShipment.orderReconciliation.deliveredQuantity}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Accepted</span>
                    <p className="font-bold text-emerald-800">
                      {selectedShipment.orderReconciliation.acceptedQuantity}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Outstanding</span>
                    <p className="font-bold text-amber-800">
                      {selectedShipment.orderReconciliation.outstandingQuantity}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Transport Details & Charges */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 p-3.5 text-xs space-y-1">
                <p className="font-bold text-slate-900">Route &amp; Carrier</p>
                <p className="text-slate-700">
                  Mode: {formatStatusLabel(selectedShipment.logisticsMode)}
                </p>
                <p className="text-slate-700">
                  Pickup: {selectedShipment.pickupLocationLabel}
                </p>
                <p className="text-slate-700">
                  Delivery: {selectedShipment.deliveryLocationLabel}
                </p>
                {selectedShipment.transporterName && (
                  <p className="text-slate-800 font-semibold">
                    Transporter: {selectedShipment.transporterName}
                  </p>
                )}
                {selectedShipment.driverName && (
                  <p className="text-slate-700">
                    Driver: {selectedShipment.driverName} (
                    {selectedShipment.driverMobileForParticipant ||
                      selectedShipment.driverMobileMasked}
                    )
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200 p-3.5 text-xs space-y-1">
                <p className="font-bold text-slate-900">
                  {t.transportChargesTitle}
                </p>
                {selectedShipment.transportCharge ? (
                  <>
                    <p className="text-slate-700 tabular-nums">
                      Agreed:{' '}
                      <strong>
                        {formatInrFromPaise(
                          selectedShipment.transportCharge.agreedAmountPaise
                        )}
                      </strong>{' '}
                      · Final:{' '}
                      <strong>
                        {formatInrFromPaise(
                          selectedShipment.transportCharge.finalAmountPaise
                        )}
                      </strong>
                    </p>
                    <p className="text-slate-600">
                      Payer: {selectedShipment.transportCharge.payerRole} ·
                      Status: {selectedShipment.transportCharge.chargeStatus}
                    </p>
                  </>
                ) : (
                  <p className="text-slate-500">
                    No separate transport charge recorded.
                  </p>
                )}
              </div>
            </div>

            {/* ==============================================================
                ROLE-SPECIFIC LIFECYCLE ACTION PANELS
                ============================================================== */}
            {/* Farmer/Buyer Assign Transporter */}
            {(role === 'FARMER' || role === 'BUYER') &&
              selectedShipment.logisticsMode !== 'BUYER_PICKUP' &&
              ['PLANNED', 'TRANSPORTER_ASSIGNED', 'PICKUP_SCHEDULED'].includes(
                selectedShipment.shipmentStatus
              ) && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <p className="text-xs font-bold text-slate-900">
                    {t.assignTransporterButton} &amp; {t.schedulePickupButton}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={assignTransporterId}
                      onChange={(e) => {
                        setAssignTransporterId(e.target.value);
                        setAssignVehicleId('');
                      }}
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="">Select Verified Transporter</option>
                      {verifiedTransporters.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.transporterName}
                        </option>
                      ))}
                    </select>
                    <select
                      value={assignVehicleId}
                      disabled={!selectedAssignTransporter}
                      onChange={(e) => setAssignVehicleId(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="">Select Vehicle</option>
                      {(selectedAssignTransporter?.availableVehicles ?? []).map(
                        (v) => (
                          <option key={v.id} value={v.id}>
                            {v.registrationNumber} ({v.capacityKg} kg)
                          </option>
                        )
                      )}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !assignTransporterId}
                      onClick={() => void handleAssignTransporter()}
                      className="min-h-[40px] rounded-xl bg-emerald-800 px-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {t.assignTransporterButton}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="datetime-local"
                      value={schedulePickupAt}
                      onChange={(e) => setSchedulePickupAt(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={busy || !schedulePickupAt}
                      onClick={() => void handleSchedulePickup()}
                      className="min-h-[40px] rounded-xl border border-emerald-700 bg-white px-3 text-xs font-semibold text-emerald-900"
                    >
                      {t.schedulePickupButton}
                    </button>
                  </div>
                </div>
              )}

            {/* Farmer Mark Ready + Pickup Handover */}
            {role === 'FARMER' &&
              [
                'PLANNED',
                'TRANSPORTER_ASSIGNED',
                'PICKUP_SCHEDULED',
                'READY_FOR_PICKUP',
              ].includes(selectedShipment.shipmentStatus) && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-emerald-950">
                      Farm Pickup &amp; Produce Handover
                    </p>
                    {selectedShipment.shipmentStatus !== 'READY_FOR_PICKUP' && (
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="mark-ready-pickup-btn"
                        onClick={() => void handleMarkReadyForPickup()}
                        className="min-h-[38px] rounded-xl bg-emerald-800 px-3.5 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        {t.markReadyForPickupButton}
                      </button>
                    )}
                  </div>

                  {selectedShipment.shipmentStatus === 'READY_FOR_PICKUP' && (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="number"
                        step="0.01"
                        value={pickupQtyInput}
                        onChange={(e) => setPickupQtyInput(e.target.value)}
                        placeholder="Confirmed pickup qty"
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                      <input
                        type="text"
                        value={pickupOtpInput}
                        onChange={(e) => setPickupOtpInput(e.target.value)}
                        placeholder="Pickup OTP (if generated)"
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={pickupDriverAck}
                        onChange={(e) => setPickupDriverAck(e.target.value)}
                        placeholder="Driver / Collector name"
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                      <input
                        type="text"
                        value={pickupRemarks}
                        onChange={(e) => setPickupRemarks(e.target.value)}
                        placeholder="Handover remarks"
                        className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="confirm-pickup-handover-btn"
                        onClick={() => void handleConfirmPickupHandover()}
                        className="sm:col-span-2 min-h-[42px] rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900"
                      >
                        {t.confirmPickupHandoverButton}
                      </button>
                    </div>
                  )}
                </div>
              )}

            {/* Transporter Accept Pickup */}
            {role === 'TRANSPORTER' &&
              [
                'TRANSPORTER_ASSIGNED',
                'PICKUP_SCHEDULED',
                'READY_FOR_PICKUP',
              ].includes(selectedShipment.shipmentStatus) && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs font-semibold text-sky-950">
                    Acknowledge this pickup assignment (farmer confirms final
                    handover at farm gate).
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="transporter-accept-pickup-btn"
                    onClick={() => void handleTransporterAcceptPickup()}
                    className="min-h-[40px] rounded-xl bg-sky-800 px-4 text-xs font-semibold text-white hover:bg-sky-900"
                  >
                    {t.acceptPickupButton}
                  </button>
                </div>
              )}

            {/* Transit Status Updates (Transporter or Farmer for self-arranged) */}
            {(role === 'TRANSPORTER' ||
              (role === 'FARMER' &&
                selectedShipment.logisticsMode === 'FARMER_ARRANGED')) &&
              [
                'PICKED_UP',
                'IN_TRANSIT',
                'ARRIVED_AT_DESTINATION',
                'DELIVERY_FAILED',
                'RETURN_INITIATED',
              ].includes(selectedShipment.shipmentStatus) && (
                <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
                  <p className="text-xs font-bold text-sky-950">
                    {t.updateTransitStatusButton}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select
                      value={transitTargetStatus}
                      onChange={(e) =>
                        setTransitTargetStatus(
                          e.target.value as typeof transitTargetStatus
                        )
                      }
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="IN_TRANSIT">In Transit</option>
                      <option value="ARRIVED_AT_DESTINATION">
                        Arrived at Destination
                      </option>
                      <option value="DELIVERY_FAILED">Delivery Failed</option>
                      <option value="RETURN_INITIATED">Return Initiated</option>
                      <option value="RETURNED">Returned to Farm</option>
                    </select>
                    <input
                      type="text"
                      value={transitLocationLabel}
                      onChange={(e) => setTransitLocationLabel(e.target.value)}
                      placeholder="Current milestone / town (e.g. Nashik Highway)"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    value={transitRemarks}
                    onChange={(e) => setTransitRemarks(e.target.value)}
                    placeholder="Transit remarks or delay reason"
                    className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={transitIsDelayed}
                        onChange={(e) => setTransitIsDelayed(e.target.checked)}
                      />
                      <span>Mark as Delayed</span>
                    </label>
                    <label className="inline-flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={transitLocationConsent}
                        onChange={(e) =>
                          setTransitLocationConsent(e.target.checked)
                        }
                      />
                      <span>{t.locationConsentLabel}</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="submit-transit-update-btn"
                    onClick={() => void handleTransitStatusUpdate()}
                    className="min-h-[40px] rounded-xl bg-sky-800 px-4 text-xs font-semibold text-white hover:bg-sky-900"
                  >
                    {t.updateTransitStatusButton}
                  </button>
                </div>
              )}

            {/* Submit Delivery Proof (Transporter or Farmer) */}
            {(role === 'TRANSPORTER' || role === 'FARMER') &&
              ['PICKED_UP', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION'].includes(
                selectedShipment.shipmentStatus
              ) && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
                  <p className="text-xs font-bold text-amber-950">
                    {t.submitDeliveryProofButton}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="number"
                      step="0.01"
                      value={submitDelivQty}
                      onChange={(e) => setSubmitDelivQty(e.target.value)}
                      placeholder="Delivered qty"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      value={submitDelivRecipient}
                      onChange={(e) => setSubmitDelivRecipient(e.target.value)}
                      placeholder="Recipient name at buyer gate"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      value={submitDelivRemarks}
                      onChange={(e) => setSubmitDelivRemarks(e.target.value)}
                      placeholder="Delivery notes"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="submit-delivery-proof-btn"
                    onClick={() => void handleSubmitDeliveryProof()}
                    className="min-h-[42px] rounded-xl bg-amber-700 px-4 text-xs font-semibold text-white hover:bg-amber-800"
                  >
                    {t.submitDeliveryProofButton}
                  </button>
                </div>
              )}

            {/* Buyer Delivery Acceptance Confirmation */}
            {role === 'BUYER' &&
              [
                'PICKED_UP',
                'ARRIVED_AT_DESTINATION',
                'DELIVERY_PENDING_CONFIRMATION',
              ].includes(selectedShipment.shipmentStatus) && (
                <div className="rounded-2xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
                  <p className="text-xs font-bold text-emerald-950">
                    {t.confirmDeliveryAcceptanceButton}
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Accepted Qty ({selectedShipment.unit})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={buyerAcceptQty}
                        onChange={(e) => setBuyerAcceptQty(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Rejected Qty ({selectedShipment.unit})
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={buyerRejectQty}
                        onChange={(e) => setBuyerRejectQty(e.target.value)}
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Quality Outcome
                      </label>
                      <select
                        value={buyerQualityOutcome}
                        onChange={(e) =>
                          setBuyerQualityOutcome(
                            e.target.value as typeof buyerQualityOutcome
                          )
                        }
                        className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                      >
                        <option value="ACCEPTED_GOOD">Accepted — Good</option>
                        <option value="ACCEPTED_WITH_REMARKS">
                          Accepted with Remarks
                        </option>
                        <option value="PARTIALLY_REJECTED">
                          Partially Rejected
                        </option>
                        <option value="REJECTED">Rejected</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={buyerDelivOtp}
                      onChange={(e) => setBuyerDelivOtp(e.target.value)}
                      placeholder="Delivery OTP (if generated)"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs tabular-nums"
                    />
                    <input
                      type="text"
                      value={buyerRemarks}
                      onChange={(e) => setBuyerRemarks(e.target.value)}
                      placeholder="Buyer inspection remarks"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      value={buyerDamageReason}
                      onChange={(e) => setBuyerDamageReason(e.target.value)}
                      placeholder="Damage / rejection reason (if any)"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="confirm-buyer-delivery-btn"
                    onClick={() => void handleConfirmBuyerDelivery()}
                    className="min-h-[44px] w-full rounded-xl bg-emerald-800 px-4 text-xs font-bold text-white hover:bg-emerald-900"
                  >
                    {t.confirmDeliveryAcceptanceButton}
                  </button>
                </div>
              )}

            {/* Proof of Delivery / Loading Media Upload & Viewer */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-emerald-800" />
                  <span>
                    Proof of Loading &amp; Delivery Media (
                    {selectedShipment.proofMedia.length})
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={uploadStage}
                    onChange={(e) =>
                      setUploadStage(e.target.value as ProofMediaStage)
                    }
                    className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-2 text-xs"
                  >
                    <option value="PICKUP_LOADING">Pickup Loading Photo</option>
                    <option value="DELIVERY_PROOF">Delivery Photo</option>
                    <option value="POD_DOCUMENT">POD Receipt / PDF</option>
                    <option value="DAMAGE_EVIDENCE">Damage Evidence</option>
                  </select>
                  <input
                    type="text"
                    value={uploadCaption}
                    onChange={(e) => setUploadCaption(e.target.value)}
                    placeholder="Caption"
                    className="min-h-[36px] w-32 rounded-xl border border-slate-300 px-2.5 text-xs"
                  />
                  <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t.uploadProofMediaButton}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => void handleUploadProofFile(e)}
                    />
                  </label>
                </div>
              </div>

              {selectedShipment.proofMedia.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {selectedShipment.proofMedia.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs space-y-1"
                    >
                      {m.mimeType.startsWith('image/') &&
                      mediaPreviewUrls[m.id] ? (
                        <img
                          src={mediaPreviewUrls[m.id]}
                          alt={m.caption || m.fileName}
                          className="h-24 w-full rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-24 items-center justify-center rounded-lg bg-slate-200 text-slate-700">
                          <FileText className="h-6 w-6" />
                        </div>
                      )}
                      <p className="truncate font-semibold text-slate-900">
                        {formatStatusLabel(m.proofStage)}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {m.uploadedByDisplayName} · {m.fileName}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Raise Delivery Exception / Dispute */}
            {!['COMPLETED', 'CANCELLED', 'RETURNED'].includes(
              selectedShipment.shipmentStatus
            ) && (
              <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-2.5">
                <p className="text-xs font-bold text-red-900 flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  <span>{t.raiseExceptionButton}</span>
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <select
                    value={excType}
                    onChange={(e) =>
                      setExcType(e.target.value as DeliveryExceptionType)
                    }
                    className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="QUANTITY_MISMATCH">Quantity Mismatch</option>
                    <option value="DAMAGED_PRODUCE">Damaged Produce</option>
                    <option value="QUALITY_REJECTION">Quality Rejection</option>
                    <option value="BUYER_UNAVAILABLE">Buyer Unavailable</option>
                    <option value="PARTIAL_DELIVERY">Partial Delivery</option>
                    <option value="TRANSPORTER_UNABLE_TO_DELIVER">
                      Transporter Unable to Deliver
                    </option>
                    <option value="OTHER">Other</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    value={excAffectedQty}
                    onChange={(e) => setExcAffectedQty(e.target.value)}
                    placeholder="Affected qty (optional)"
                    className="min-h-[38px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || excDescription.trim().length < 5}
                    onClick={() => void handleRaiseException()}
                    className="min-h-[38px] rounded-xl bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    Log Exception
                  </button>
                </div>
                <input
                  type="text"
                  value={excDescription}
                  onChange={(e) => setExcDescription(e.target.value)}
                  placeholder="Describe the delivery issue clearly (min 5 characters)..."
                  className="min-h-[38px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                />
              </div>
            )}

            {/* Status Timeline & Soft Archive */}
            <div className="rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-slate-600" />
                  <span>Shipment Timeline</span>
                </p>
                {['COMPLETED', 'CANCELLED', 'RETURNED'].includes(
                  selectedShipment.shipmentStatus
                ) &&
                  !selectedShipment.archivedByCurrentRole && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleArchiveView(selectedShipment.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Archive className="h-3.5 w-3.5" />
                      <span>{t.archiveViewButton}</span>
                    </button>
                  )}
              </div>
              <ol className="space-y-2">
                {selectedShipment.statusHistory.map((h) => (
                  <li
                    key={h.id}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {formatStatusLabel(h.toStatus)} ·{' '}
                        <span className="font-normal text-slate-600">
                          {h.actorDisplayName} ({h.actorRole})
                        </span>
                      </p>
                      {(h.remarks || h.locationLabel) && (
                        <p className="text-[11px] text-slate-600">
                          {h.locationLabel ? `[${h.locationLabel}] ` : ''}
                          {h.remarks ?? ''}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {new Date(h.createdAt).toLocaleString('en-IN')}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
