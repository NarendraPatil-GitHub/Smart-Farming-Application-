import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Lock,
  Percent,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import type { SupportedFarmerLocale } from '../../backend/core-domain/common/farmer-ux-feedback';
import type { MarketplaceOrderDetailDto } from '../../backend/core-domain/dto/commercial-orders.dto';
import type {
  AdminFinanceDashboardDto,
  BuyerFinanceDashboardDto,
  CommissionCalculationType,
  CommissionPolicyDto,
  CommissionScopeType,
  FarmerFinanceDashboardDto,
  FarmerPayableDto,
  FarmerPayoutAccountDto,
  FarmerSettlementStatementDto,
  PaymentMethodType,
  PaymentReceiptDto,
  PaymentStageType,
  PaymentTransactionDetailDto,
  PayoutMethodType,
  PayoutRailType,
  ProviderSettlementReportDto,
  ReconciliationExceptionDto,
  RefundRequestDetailDto,
  RefundType,
  SettlementBatchDetailDto,
} from '../../backend/core-domain/dto/financial-management.dto';
import type { FinancialActivationGateStatus } from '../../backend/core-domain/finance/payment-provider.adapter';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';
import { ActionConfirmationModal } from './ActionConfirmationModal';

function downloadDocumentFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatPaiseInr(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  const rupees = safe / 100;
  return `₹${rupees.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

function getStatusColorClass(status: string): string {
  if (
    status === 'PAYMENT_SUCCESS' ||
    status === 'RECONCILED' ||
    status === 'MATCHED' ||
    status === 'VERIFIED' ||
    status === 'ELIGIBLE' ||
    status === 'SETTLEMENT_COMPLETED' ||
    status === 'REFUNDED' ||
    status === 'APPROVED'
  ) {
    return 'text-emerald-800 bg-emerald-50 border-emerald-200';
  }
  if (
    status === 'PAYMENT_FAILED' ||
    status === 'PAYMENT_CANCELLED' ||
    status === 'PAYMENT_EXPIRED' ||
    status === 'DISCREPANCY' ||
    status === 'REJECTED' ||
    status === 'SETTLEMENT_FAILED' ||
    status === 'PAYOUT_REVERSED' ||
    status === 'REFUND_FAILED' ||
    status === 'FAILED' ||
    status === 'DISPUTED' ||
    status === 'ESCALATED'
  ) {
    return 'text-rose-800 bg-rose-50 border-rose-200';
  }
  if (
    status === 'SETTLEMENT_ON_HOLD' ||
    status === 'PARTIALLY_PAID' ||
    status === 'PARTIALLY_REFUNDED' ||
    status === 'PARTIALLY_SETTLED' ||
    status === 'VERIFICATION_IN_PROGRESS' ||
    status === 'PAYOUT_INITIATED' ||
    status === 'REFUND_INITIATED' ||
    status === 'UNDER_REVIEW' ||
    status === 'OPEN'
  ) {
    return 'text-amber-900 bg-amber-50 border-amber-200';
  }
  return 'text-slate-700 bg-slate-100 border-slate-200';
}

export interface FinancialManagementHubProps {
  readonly role: 'FARMER' | 'BUYER';
  readonly session: ActiveFarmerSession;
  readonly apiClient: KrishiSetuApiClient;
  readonly locale: SupportedFarmerLocale;
  readonly t: FarmerTranslations;
  readonly isOnline?: boolean;
  readonly buyerProfileId?: string;
}

export function FinancialManagementHub(props: FinancialManagementHubProps) {
  const { role, session, apiClient, t, isOnline = true, buyerProfileId } = props;

  const [activeView, setActiveView] = useState<'ROLE_FINANCE' | 'ADMIN_CONSOLE'>(
    'ROLE_FINANCE'
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Farmer state
  const [farmerDash, setFarmerDash] = useState<FarmerFinanceDashboardDto | null>(
    null
  );
  const [payoutAccounts, setPayoutAccounts] = useState<
    readonly FarmerPayoutAccountDto[]
  >([]);
  const [showPayoutForm, setShowPayoutForm] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethodType>('BANK_ACCOUNT');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [upiId, setUpiId] = useState('');
  const [expandedSettlementId, setExpandedSettlementId] = useState<string | null>(
    null
  );
  const [farmerRefunds, setFarmerRefunds] = useState<readonly RefundRequestDetailDto[]>(
    []
  );

  // Buyer state
  const [buyerDash, setBuyerDash] = useState<BuyerFinanceDashboardDto | null>(null);
  const [buyerOrders, setBuyerOrders] = useState<readonly MarketplaceOrderDetailDto[]>(
    []
  );
  const [payModalOrder, setPayModalOrder] =
    useState<MarketplaceOrderDetailDto | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethodType>('UPI');
  const [payStage, setPayStage] = useState<PaymentStageType>('FULL');
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [payEvidenceRef, setPayEvidenceRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [refundModalPayment, setRefundModalPayment] =
    useState<PaymentTransactionDetailDto | null>(null);
  const [refundType, setRefundType] = useState<RefundType>('PARTIAL');
  const [refundAmountRupees, setRefundAmountRupees] = useState('');
  const [refundReason, setRefundReason] = useState('');

  // Admin Governance Console state (auto-detected if caller has admin rights)
  const [isFinanceAdmin, setIsFinanceAdmin] = useState(false);
  const [adminDash, setAdminDash] = useState<AdminFinanceDashboardDto | null>(null);
  const [adminPolicies, setAdminPolicies] = useState<readonly CommissionPolicyDto[]>(
    []
  );
  const [adminPayments, setAdminPayments] = useState<
    readonly PaymentTransactionDetailDto[]
  >([]);
  const [adminPayables, setAdminPayables] = useState<readonly FarmerPayableDto[]>([]);
  const [adminPayoutAccounts, setAdminPayoutAccounts] = useState<
    readonly FarmerPayoutAccountDto[]
  >([]);
  const [adminSettlements, setAdminSettlements] = useState<
    readonly SettlementBatchDetailDto[]
  >([]);
  const [adminRefunds, setAdminRefunds] = useState<readonly RefundRequestDetailDto[]>(
    []
  );
  const [showPolicyForm, setShowPolicyForm] = useState(false);
  const [policyName, setPolicyName] = useState('');
  const [policyScope, setPolicyScope] =
    useState<CommissionScopeType>('GLOBAL_DEFAULT');
  const [policyCropName, setPolicyCropName] = useState('');
  const [policyCalcType, setPolicyCalcType] =
    useState<CommissionCalculationType>('PERCENTAGE');
  const [policyRatePct, setPolicyRatePct] = useState('2.5');
  const [policyFixedRupees, setPolicyFixedRupees] = useState('0');
  const [policyTaxEnabled, setPolicyTaxEnabled] = useState(false);
  const [policyTaxPct, setPolicyTaxPct] = useState('0');
  const [policyTaxLabel, setPolicyTaxLabel] = useState('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // GC-12 Enhanced State (Buyer Checkout/Receipt, Farmer Verification/Statement, Admin Gates & Reconciliation)
  const [activePaymentIntent, setActivePaymentIntent] =
    useState<PaymentTransactionDetailDto | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<PaymentReceiptDto | null>(null);
  const [activeStatement, setActiveStatement] =
    useState<FarmerSettlementStatementDto | null>(null);
  const [verificationConsentByAccount, setVerificationConsentByAccount] = useState<
    Record<string, boolean>
  >({});
  const [activationGates, setActivationGates] =
    useState<FinancialActivationGateStatus | null>(null);
  const [reconReports, setReconReports] = useState<
    readonly ProviderSettlementReportDto[]
  >([]);
  const [reconExceptions, setReconExceptions] = useState<
    readonly ReconciliationExceptionDto[]
  >([]);
  const [exceptionNotesById, setExceptionNotesById] = useState<Record<string, string>>(
    {}
  );
  const [payoutRailBySettlement, setPayoutRailBySettlement] = useState<
    Record<string, PayoutRailType>
  >({});
  const [pendingConfirm, setPendingConfirm] = useState<{
    readonly title: string;
    readonly entityLabel: string;
    readonly description: string;
    readonly confirmButtonLabel: string;
    readonly tone: 'danger' | 'warning';
    readonly showReasonInput?: boolean;
    readonly reasonPlaceholder?: string;
    readonly actionKey: string;
    readonly okMessage: string;
    readonly reloadAdmin?: boolean;
    readonly execute: (reason?: string) => Promise<void>;
  } | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const loadRoleData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (role === 'FARMER') {
        const [dash, accounts, refundsRes] = await Promise.all([
          apiClient.getFarmerFinanceDashboard(session),
          apiClient.listFarmerPayoutAccounts(session, false),
          apiClient
            .listRefunds(session, { role: 'FARMER' })
            .catch(() => ({ items: [] as readonly RefundRequestDetailDto[], totalCount: 0 })),
        ]);
        setFarmerDash(dash);
        setPayoutAccounts(accounts.items);
        setFarmerRefunds(refundsRes.items);
      } else {
        const [dash, ordersRes] = await Promise.all([
          apiClient.getBuyerFinanceDashboard(session),
          apiClient.listOrders(session, { role: 'BUYER', buyerProfileId }),
        ]);
        setBuyerDash(dash);
        setBuyerOrders(ordersRes.items);
      }

      // Opportunistically probe admin dashboard; non-admins get 403 which is ignored cleanly.
      try {
        const adm = await apiClient.getAdminFinanceDashboard(session);
        setIsFinanceAdmin(true);
        setAdminDash(adm);
      } catch {
        setIsFinanceAdmin(false);
        setAdminDash(null);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Unable to load financial details.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiClient, buyerProfileId, role, session]);

  const loadAdminConsoleData = useCallback(async () => {
    if (!isFinanceAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [
        adm,
        policies,
        payments,
        payables,
        accounts,
        settlements,
        refunds,
        gates,
        reportsRes,
        exceptionsRes,
      ] = await Promise.all([
        apiClient.getAdminFinanceDashboard(session),
        apiClient.listCommissionPolicies(session, true),
        apiClient.listPayments(session, { role: 'ADMIN' }),
        apiClient.listFarmerPayables(session, { asAdmin: true }),
        apiClient.listFarmerPayoutAccounts(session, true),
        apiClient.listFarmerSettlements(session, { asAdmin: true }),
        apiClient.listRefunds(session, { role: 'ADMIN' }),
        apiClient.getActivationGateStatus(session).catch(() => null),
        apiClient.listSettlementReports(session).catch(() => ({ items: [], totalCount: 0 })),
        apiClient.listReconciliationExceptions(session).catch(() => ({ items: [], totalCount: 0 })),
      ]);
      setAdminDash(adm);
      setAdminPolicies(policies.items);
      setAdminPayments(payments.items);
      setAdminPayables(payables.items);
      setAdminPayoutAccounts(accounts.items);
      setAdminSettlements(settlements.items);
      setAdminRefunds(refunds.items);
      setActivationGates(gates);
      setReconReports(reportsRes.items);
      setReconExceptions(exceptionsRes.items);
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Unable to load admin financial console.'
      );
    } finally {
      setLoading(false);
    }
  }, [apiClient, isFinanceAdmin, session]);

  useEffect(() => {
    void loadRoleData();
  }, [loadRoleData]);

  useEffect(() => {
    if (activeView === 'ADMIN_CONSOLE' && isFinanceAdmin) {
      void loadAdminConsoleData();
    }
  }, [activeView, isFinanceAdmin, loadAdminConsoleData]);

  const runAction = async (
    actionKey: string,
    fn: () => Promise<void>,
    okMessage: string,
    reloadAdmin = false
  ) => {
    setBusyActionId(actionKey);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await fn();
      setSuccessMsg(okMessage);
      await loadRoleData();
      if (reloadAdmin || activeView === 'ADMIN_CONSOLE') {
        await loadAdminConsoleData();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Financial action failed.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmModalSubmit = async (reason?: string) => {
    if (!pendingConfirm) return;
    setBusyActionId(pendingConfirm.actionKey);
    setConfirmError(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await pendingConfirm.execute(reason);
      setSuccessMsg(pendingConfirm.okMessage);
      const shouldReloadAdmin =
        pendingConfirm.reloadAdmin || activeView === 'ADMIN_CONSOLE';
      setPendingConfirm(null);
      await loadRoleData();
      if (shouldReloadAdmin) {
        await loadAdminConsoleData();
      }
    } catch (err) {
      setConfirmError(
        err instanceof FarmerApiClientError
          ? err.farmerFriendlyMessage
          : err instanceof Error
            ? err.message
            : 'Financial action failed.'
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSavePayoutAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAction(
      'save-payout-account',
      async () => {
        await apiClient.upsertFarmerPayoutAccount(session, {
          payoutMethod,
          accountHolderName: accountHolderName.trim(),
          bankName: payoutMethod === 'BANK_ACCOUNT' ? bankName.trim() : null,
          ifscCode: payoutMethod === 'BANK_ACCOUNT' ? ifscCode.trim().toUpperCase() : null,
          accountNumber: payoutMethod === 'BANK_ACCOUNT' ? accountNumber.trim() : null,
          upiId: payoutMethod === 'UPI' ? upiId.trim() : null,
          setAsDefault: true,
        });
        setShowPayoutForm(false);
        setAccountHolderName('');
        setBankName('');
        setIfscCode('');
        setAccountNumber('');
        setUpiId('');
      },
      'Payout account saved securely (masked for privacy) and submitted for verification.'
    );
  };

  const handleInitiateBuyerPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalOrder) return;
    const parsedRupees = Number(payAmountRupees);
    const amountPaise =
      payStage === 'FULL'
        ? undefined
        : Number.isFinite(parsedRupees) && parsedRupees > 0
          ? Math.round(parsedRupees * 100)
          : undefined;

    await runAction(
      `pay-${payModalOrder.id}`,
      async () => {
        const created = await apiClient.initiatePayment(session, {
          orderId: payModalOrder.id,
          paymentMethod: payMethod,
          paymentStage: payStage,
          amountPaise,
          manualEvidenceReference: payEvidenceRef.trim() || null,
          paymentNotes: payNotes.trim() || null,
        });
        setActivePaymentIntent(created);
        setPayModalOrder(null);
        setPayAmountRupees('');
        setPayEvidenceRef('');
        setPayNotes('');
      },
      'Payment intent created in pending state. Payment will only be marked paid after signed provider webhook verification.'
    );
  };

  const handleSubmitRefundRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalPayment) return;
    const parsedRupees = Number(refundAmountRupees);
    const requestedAmountPaise =
      refundType === 'FULL'
        ? refundModalPayment.grossAmountPaise
        : Number.isFinite(parsedRupees) && parsedRupees > 0
          ? Math.round(parsedRupees * 100)
          : undefined;

    await runAction(
      `refund-${refundModalPayment.id}`,
      async () => {
        await apiClient.createRefundRequest(session, refundModalPayment.orderId, {
          paymentTransactionId: refundModalPayment.id,
          refundType,
          requestedAmountPaise,
          reason: refundReason.trim(),
        });
        setRefundModalPayment(null);
        setRefundAmountRupees('');
        setRefundReason('');
      },
      'Refund request submitted for controlled approval.'
    );
  };

  const handleCreateCommissionPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const rateBps = Math.round((Number(policyRatePct) || 0) * 100);
    const fixedFeePaise = Math.round((Number(policyFixedRupees) || 0) * 100);
    const taxRateBps = policyTaxEnabled
      ? Math.round((Number(policyTaxPct) || 0) * 100)
      : 0;

    await runAction(
      'create-policy',
      async () => {
        await apiClient.createCommissionPolicy(session, {
          policyName: policyName.trim(),
          scopeType: policyScope,
          scopeCropName:
            policyScope === 'PRODUCT_CROP' ? policyCropName.trim() : null,
          calculationType: policyCalcType,
          rateBps,
          fixedFeePaise,
          taxPolicyEnabled: policyTaxEnabled,
          taxRateBps,
          taxPolicyLabel: policyTaxEnabled ? policyTaxLabel.trim() : null,
        });
        setShowPolicyForm(false);
        setPolicyName('');
        setPolicyCropName('');
      },
      'Commission policy created. Existing historical order commission snapshots remain unchanged.',
      true
    );
  };

  const payableOrdersForBuyer = buyerOrders.filter(
    (ord) =>
      ord.orderStatus !== 'CANCELLED' &&
      ord.orderStatus !== 'REJECTED' &&
      ord.orderStatus !== 'EXPIRED'
  );

  return (
    <div
      data-testid={`financial-management-hub-${role.toLowerCase()}`}
      className="space-y-5"
    >
      {/* Header & Refresh + Optional Admin Console Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-emerald-800 shrink-0" />
            <h2 className="font-display text-lg font-bold text-slate-900">
              {activeView === 'ADMIN_CONSOLE'
                ? t.adminFinanceTitle
                : role === 'FARMER'
                  ? t.farmerEarningsTitle
                  : t.buyerPaymentsTitle}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600 max-w-2xl">
            {role === 'FARMER'
              ? t.farmerEarningsSubtitle
              : t.buyerPaymentsSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isFinanceAdmin && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                data-testid="finance-view-role-btn"
                onClick={() => setActiveView('ROLE_FINANCE')}
                className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold ${
                  activeView === 'ROLE_FINANCE'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {role === 'FARMER' ? t.financeTabLabel : t.buyerPaymentsAndRefundsTab}
              </button>
              <button
                type="button"
                data-testid="finance-view-admin-btn"
                onClick={() => setActiveView('ADMIN_CONSOLE')}
                className={`min-h-[38px] rounded-lg px-3 text-xs font-semibold ${
                  activeView === 'ADMIN_CONSOLE'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t.adminFinanceTitle}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              void (activeView === 'ADMIN_CONSOLE'
                ? loadAdminConsoleData()
                : loadRoleData())
            }
            disabled={loading}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t.financeRefreshButton}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banners */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900"
        >
          <AlertCircle className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}
      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* ====================================================================
          VIEW A: FARMER EARNINGS, PAYABLES, PAYOUT ACCOUNTS & SETTLEMENTS
          ==================================================================== */}
      {activeView === 'ROLE_FINANCE' && role === 'FARMER' && (
        <div data-testid="farmer-finance-dashboard" className="space-y-5">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.totalSalesLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {formatPaiseInr(farmerDash?.totalSalesPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.pendingPaymentsLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-amber-800 tabular-nums">
                {formatPaiseInr(farmerDash?.pendingPaymentsPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.confirmedReceivablesLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-emerald-800 tabular-nums">
                {formatPaiseInr(farmerDash?.confirmedReceivablesPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.commissionDeductionsLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-slate-700 tabular-nums">
                {formatPaiseInr(farmerDash?.totalCommissionDeductedPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.netPayableLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-sky-900 tabular-nums">
                {formatPaiseInr(farmerDash?.netPayablePaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.settledTotalLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-emerald-900 tabular-nums">
                {formatPaiseInr(farmerDash?.settledTotalPaise ?? 0)}
              </p>
            </div>
          </div>

          {/* Payout Accounts Section (Encrypted at rest, Strictly Masked) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-emerald-800" />
                <h3 className="text-sm font-bold text-slate-900">
                  {t.payoutAccountsTitle}
                </h3>
              </div>
              <button
                type="button"
                disabled={!isOnline}
                data-testid="add-payout-account-btn"
                onClick={() => setShowPayoutForm((prev) => !prev)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.addPayoutAccountButton.replace(/^\+\s*/, '')}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              <Lock className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
              <span>{t.maskedPayoutPrivacyNote}</span>
            </div>

            {showPayoutForm && (
              <form
                onSubmit={(e) => void handleSavePayoutAccount(e)}
                data-testid="farmer-payout-account-form"
                className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t.payoutMethodLabel}
                    </label>
                    <select
                      value={payoutMethod}
                      onChange={(e) =>
                        setPayoutMethod(e.target.value as PayoutMethodType)
                      }
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    >
                      <option value="BANK_ACCOUNT">Bank Account (NEFT / IMPS)</option>
                      <option value="UPI">UPI ID</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t.accountHolderNameLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="e.g. Ramesh Patil"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  </div>
                </div>

                {payoutMethod === 'BANK_ACCOUNT' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.bankNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="State Bank of India"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.ifscCodeLabel}
                      </label>
                      <input
                        type="text"
                        required
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        placeholder="SBIN0001234"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        {t.accountNumberLabel}
                      </label>
                      <input
                        type="password"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="9 to 18 digits"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t.upiIdLabel}
                    </label>
                    <input
                      type="text"
                      required
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="farmer@oksbi"
                      className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPayoutForm(false)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700"
                  >
                    {t.financeCancelButton}
                  </button>
                  <button
                    type="submit"
                    disabled={busyActionId === 'save-payout-account'}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {busyActionId === 'save-payout-account' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>{t.savePayoutAccountButton}</span>
                  </button>
                </div>
              </form>
            )}

            {payoutAccounts.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noPayoutAccountsEmpty}</p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {payoutAccounts.map((acc) => {
                  const hasConsent = Boolean(verificationConsentByAccount[acc.id]);
                  const canVerify =
                    acc.verificationStatus === 'PENDING_VERIFICATION' ||
                    acc.verificationStatus === 'VERIFICATION_PENDING' ||
                    acc.verificationStatus === 'FAILED';
                  return (
                    <div
                      key={acc.id}
                      data-testid={`payout-account-card-${acc.publicDisplayId}`}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 text-xs space-y-0.5">
                          <p className="font-bold text-slate-900">
                            {acc.accountHolderName}{' '}
                            {acc.isDefault && (
                              <span className="text-emerald-800">(Default)</span>
                            )}
                          </p>
                          <p className="text-slate-600 tabular-nums">
                            {acc.payoutMethod === 'BANK_ACCOUNT'
                              ? `${acc.bankName ?? 'Bank'} · ${acc.ifscCode ?? ''} · ${acc.maskedAccountNumber ?? '****'}`
                              : `UPI · ${acc.maskedUpiId ?? '***'}`}
                          </p>
                          {acc.verifiedBeneficiaryName && (
                            <p className="text-[11px] text-emerald-800 font-medium">
                              Verified Name: {acc.verifiedBeneficiaryName}
                            </p>
                          )}
                          {acc.verificationFailureReason && (
                            <p className="text-[11px] text-rose-700">
                              {acc.verificationFailureReason}
                            </p>
                          )}
                        </div>
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold shrink-0 ${getStatusColorClass(
                            acc.verificationStatus
                          )}`}
                        >
                          {acc.verificationStatus}
                        </span>
                      </div>

                      {canVerify && (
                        <div className="border-t border-slate-200 pt-2 space-y-2">
                          <label className="flex items-start gap-2 text-[11px] text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={hasConsent}
                              onChange={(e) =>
                                setVerificationConsentByAccount((prev) => ({
                                  ...prev,
                                  [acc.id]: e.target.checked,
                                }))
                              }
                              className="mt-0.5"
                            />
                            <span>{t.payoutVerificationConsentLabel}</span>
                          </label>
                          <button
                            type="button"
                            disabled={!isOnline || !hasConsent || busyActionId === `prov-verify-${acc.id}`}
                            data-testid={`verify-payout-provider-btn-${acc.publicDisplayId}`}
                            onClick={() =>
                              void runAction(
                                `prov-verify-${acc.id}`,
                                async () => {
                                  await apiClient.requestPayoutAccountVerification(session, acc.id, {
                                    consentGranted: true,
                                  });
                                },
                                `Verification initiated for ${acc.publicDisplayId}. Awaiting banking provider confirmation.`
                              )
                            }
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>{t.verifyAccountViaBankButton}</span>
                          </button>
                        </div>
                      )}

                      {acc.accountStatus === 'ACTIVE' && (
                        <div className="border-t border-slate-200 pt-2 flex flex-wrap justify-end">
                          <button
                            type="button"
                            disabled={!isOnline || busyActionId === `archive-acc-${acc.id}`}
                            data-testid={`archive-payout-account-btn-${acc.publicDisplayId}`}
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: t.archivePayoutAccountButton,
                                entityLabel: `${acc.accountHolderName} · ${acc.maskedAccountNumber ?? acc.maskedUpiId ?? acc.publicDisplayId}`,
                                description:
                                  'This will safely deactivate this payout account for future settlements while preserving all historical payout records. Accounts linked to in-flight settlements cannot be deactivated.',
                                confirmButtonLabel: t.archivePayoutAccountButton,
                                tone: 'warning',
                                showReasonInput: true,
                                reasonPlaceholder: 'Optional reason (e.g., switched bank account)',
                                actionKey: `archive-acc-${acc.id}`,
                                okMessage: `Payout account ${acc.publicDisplayId} deactivated safely.`,
                                execute: async (reason) => {
                                  await apiClient.deactivateFarmerPayoutAccount(
                                    session,
                                    acc.id,
                                    reason
                                  );
                                },
                              });
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            <span>{t.archivePayoutAccountButton}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Order-Wise Payables */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                {t.orderPayablesTitle} ({farmerDash?.recentPayables.length ?? 0})
              </h3>
            </div>
            {(farmerDash?.recentPayables.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">{t.noPayablesEmpty}</p>
            ) : (
              <div className="space-y-2.5">
                {farmerDash!.recentPayables.map((pay) => (
                  <div
                    key={pay.id}
                    data-testid={`farmer-payable-card-${pay.publicDisplayId}`}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-slate-900 tabular-nums">
                          {pay.orderReference} · {pay.publicDisplayId}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Gross {formatPaiseInr(pay.grossOrderAmountPaise)} · Paid{' '}
                          {formatPaiseInr(pay.confirmedPaidPaise)} · Commission{' '}
                          {formatPaiseInr(pay.commissionDeductedPaise)}
                          {pay.refundAdjustedPaise > 0
                            ? ` · Refund Adj -${formatPaiseInr(pay.refundAdjustedPaise)}`
                            : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${getStatusColorClass(
                          pay.payableStatus
                        )}`}
                      >
                        {pay.payableStatus}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs tabular-nums">
                      <span className="font-semibold text-emerald-900">
                        Net Payable: {formatPaiseInr(pay.netPayablePaise)}
                      </span>
                      <span className="text-slate-600">
                        Settled: {formatPaiseInr(pay.settledAmountPaise)} · Remaining:{' '}
                        <strong>{formatPaiseInr(pay.remainingPayablePaise)}</strong>
                      </span>
                    </div>
                    {pay.isOnHold && pay.holdReason && (
                      <p className="text-[11px] font-medium text-amber-900">
                        On Hold: {pay.holdReason}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Settlement History & Statements */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Banknote className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                {t.settlementHistoryTitle} ({farmerDash?.recentSettlements.length ?? 0})
              </h3>
            </div>
            {(farmerDash?.recentSettlements.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">{t.noSettlementsEmpty}</p>
            ) : (
              <div className="space-y-2.5">
                {farmerDash!.recentSettlements.map((stl) => {
                  const isOpen = expandedSettlementId === stl.id;
                  return (
                    <div
                      key={stl.id}
                      data-testid={`farmer-settlement-card-${stl.batchReference}`}
                      className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 tabular-nums">
                            {stl.batchReference} · {stl.itemCount} order(s)
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            Net Payout: {formatPaiseInr(stl.totalNetPayoutPaise)} ·
                            Provider: {stl.payoutProvider}
                            {stl.payoutRail ? ` (${stl.payoutRail})` : ''}
                            {stl.bankUtrReference
                              ? ` · UTR: ${stl.bankUtrReference}`
                              : stl.payoutReference
                                ? ` · Ref: ${stl.payoutReference}`
                                : ''}
                            {(stl.bankChargesPaise ?? 0) > 0
                              ? ` · Bank Charge: ${formatPaiseInr(stl.bankChargesPaise ?? 0)}`
                              : ''}
                          </p>
                          {(stl.settlementStatus === 'SETTLEMENT_FAILED' ||
                            stl.settlementStatus === 'PAYOUT_FAILED' ||
                            stl.settlementStatus === 'PAYOUT_REVERSED') && (
                            <p className="mt-1 text-[11px] font-semibold text-rose-700">
                              Payout requires attention: {stl.failureReason ?? 'Bank transfer failed or reversed; finance team notified for retry.'}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${getStatusColorClass(
                              stl.settlementStatus
                            )}`}
                          >
                            {stl.settlementStatus}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSettlementId(isOpen ? null : stl.id)
                            }
                            className="min-h-[34px] px-2 text-xs font-semibold text-emerald-800 hover:underline"
                          >
                            {isOpen ? t.financeCloseButton : 'Statement'}
                          </button>
                          <button
                            type="button"
                            data-testid={`download-statement-btn-${stl.batchReference}`}
                            onClick={() =>
                              void (async () => {
                                try {
                                  const stmt = await apiClient.getFarmerSettlementStatement(
                                    session,
                                    stl.id
                                  );
                                  setActiveStatement(stmt);
                                  downloadDocumentFile(
                                    `${stmt.statementNumber}.json`,
                                    JSON.stringify(stmt, null, 2),
                                    'application/json;charset=utf-8'
                                  );
                                } catch (err) {
                                  setErrorMsg(
                                    err instanceof FarmerApiClientError
                                      ? err.farmerFriendlyMessage
                                      : 'Unable to download settlement statement.'
                                  );
                                }
                              })()
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3 w-3" />
                            <span>{t.downloadStatementButton}</span>
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1.5 border border-slate-200">
                          <p className="font-semibold text-slate-800">
                            Settlement Statement Breakdown
                          </p>
                          <p className="text-slate-600 tabular-nums">
                            Gross: {formatPaiseInr(stl.totalGrossPaise)} · Commission:{' '}
                            {formatPaiseInr(stl.totalCommissionPaise)} · Refund
                            Adjustments: {formatPaiseInr(stl.totalRefundAdjustmentsPaise)}
                            {(stl.bankChargesPaise ?? 0) > 0
                              ? ` · Bank Charge: ${formatPaiseInr(stl.bankChargesPaise ?? 0)}`
                              : ''}
                          </p>
                          <div className="space-y-1 pt-1">
                            {stl.items.map((item) => (
                              <div
                                key={item.id}
                                className="flex justify-between text-[11px] text-slate-700 tabular-nums"
                              >
                                <span>{item.orderReference}</span>
                                <span>
                                  {formatPaiseInr(item.allocatedPayoutPaise)} (
                                  {item.itemStatus})
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {activeStatement && (
              <div
                data-testid="farmer-settlement-statement-preview"
                className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-emerald-950">
                    Statement {activeStatement.statementNumber} ({activeStatement.settlementStatus})
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveStatement(null)}
                    className="text-[11px] font-semibold text-slate-600"
                  >
                    {t.financeCloseButton}
                  </button>
                </div>
                <p className="text-slate-700 tabular-nums break-words">
                  Batch {activeStatement.batchReference} · Net Payout{' '}
                  {formatPaiseInr(activeStatement.totalNetPayoutPaise)} · Bank Charge{' '}
                  {formatPaiseInr(activeStatement.bankChargesPaise)} · Destination{' '}
                  {activeStatement.maskedPayoutDestination}
                  {activeStatement.bankUtrReference ? ` · UTR ${activeStatement.bankUtrReference}` : ''}
                </p>
              </div>
            )}
          </section>

          {/* Farmer Refund & Adjustment Status (Read-only visibility) */}
          <section
            data-testid="farmer-refunds-section"
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                {t.farmerRefundsTitle} ({farmerRefunds.length})
              </h3>
            </div>
            {farmerRefunds.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noRefundsEmpty}</p>
            ) : (
              <div className="space-y-2">
                {farmerRefunds.map((rfd) => (
                  <div
                    key={rfd.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 tabular-nums break-words">
                        {rfd.refundReference} · {rfd.orderReference} ·{' '}
                        {formatPaiseInr(rfd.approvedAmountPaise ?? rfd.requestedAmountPaise)}
                      </p>
                      <p className="text-[11px] text-slate-500 break-words">
                        {rfd.refundType} · {rfd.reasonText}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold shrink-0 ${getStatusColorClass(
                        rfd.refundStatus
                      )}`}
                    >
                      {rfd.refundStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-500">{t.immutableLedgerNotice}</p>
          </section>
        </div>
      )}

      {/* ====================================================================
          VIEW B: BUYER PAYMENTS, OBLIGATIONS & REFUNDS
          ==================================================================== */}
      {activeView === 'ROLE_FINANCE' && role === 'BUYER' && (
        <div data-testid="buyer-finance-dashboard" className="space-y-5">
          {/* Buyer KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.committedOrdersLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {formatPaiseInr(buyerDash?.totalCommittedOrdersPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.paidTotalLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-emerald-800 tabular-nums">
                {formatPaiseInr(buyerDash?.totalPaidPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.outstandingObligationsLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-amber-800 tabular-nums">
                {formatPaiseInr(buyerDash?.outstandingObligationsPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.refundedTotalLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-sky-900 tabular-nums">
                {formatPaiseInr(buyerDash?.totalRefundedPaise ?? 0)}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
            <Clock className="h-4 w-4 text-amber-800 shrink-0 mt-0.5" />
            <span>{t.sandboxPaymentNotice}</span>
          </div>

          {/* Orders Ready for Payment */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                {t.ordersAndObligationsTitle} ({payableOrdersForBuyer.length})
              </h3>
            </div>
            {payableOrdersForBuyer.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noPayableOrdersEmpty}</p>
            ) : (
              <div className="space-y-2.5">
                {payableOrdersForBuyer.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                  >
                    <div className="min-w-0 text-xs">
                      <p className="font-bold text-slate-900 tabular-nums">
                        {ord.orderReference} · {ord.cropName}
                      </p>
                      <p className="text-slate-600 tabular-nums">
                        Total: ₹{ord.totalOrderValueInr.toLocaleString('en-IN')} · Order
                        Status: {ord.orderStatus}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!isOnline}
                      data-testid={`initiate-payment-btn-${ord.orderReference}`}
                      onClick={() => {
                        setPayModalOrder(ord);
                        setPayStage('FULL');
                        setPayAmountRupees(String(ord.totalOrderValueInr));
                      }}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>{t.initiatePaymentButton}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Initiate Payment Inline Modal */}
          {payModalOrder && (
            <form
              onSubmit={(e) => void handleInitiateBuyerPayment(e)}
              data-testid="buyer-initiate-payment-form"
              className="rounded-2xl border border-emerald-300 bg-emerald-50/40 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">
                  {t.initiatePaymentButton} · {payModalOrder.orderReference}
                </h4>
                <button
                  type="button"
                  onClick={() => setPayModalOrder(null)}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  {t.financeCloseButton}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.paymentMethodLabel}
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as PaymentMethodType)
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="UPI_INTENT">{t.upiIntentOptionLabel}</option>
                    <option value="UPI_QR">{t.upiQrOptionLabel}</option>
                    <option value="UPI">UPI (Standard)</option>
                    <option value="NET_BANKING">{t.netBankingOptionLabel}</option>
                    <option value="CARD">{t.cardPaymentOptionLabel}</option>
                    <option value="PAYMENT_GATEWAY">Payment Gateway Checkout</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</option>
                    <option value="MANUAL_RECORD">Manual Payment Record</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.paymentStageLabel}
                  </label>
                  <select
                    value={payStage}
                    onChange={(e) =>
                      setPayStage(e.target.value as PaymentStageType)
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="FULL">Full Payment</option>
                    <option value="ADVANCE">Advance Payment</option>
                    <option value="BALANCE">Balance Payment</option>
                    <option value="PARTIAL">Partial Payment</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.amountInrLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    disabled={payStage === 'FULL'}
                    value={payAmountRupees}
                    onChange={(e) => setPayAmountRupees(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Bank / UTR / Manual Reference (Optional)
                  </label>
                  <input
                    type="text"
                    value={payEvidenceRef}
                    onChange={(e) => setPayEvidenceRef(e.target.value)}
                    placeholder="UTR or transfer reference"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Notes (Optional)
                  </label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Payment remarks"
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={busyActionId === `pay-${payModalOrder.id}`}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                >
                  {busyActionId === `pay-${payModalOrder.id}` && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>{t.submitPaymentButton}</span>
                </button>
              </div>
            </form>
          )}

          {/* Active Gateway / UPI Checkout Intent Banner (GC-12) */}
          {activePaymentIntent && (
            <section
              data-testid="active-payment-intent-panel"
              className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <QrCode className="h-4 w-4 text-sky-900" />
                  <h4 className="font-bold text-sky-950">
                    Checkout Intent · {activePaymentIntent.paymentReference} (
                    {activePaymentIntent.transactionStatus})
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePaymentIntent(null)}
                  className="text-[11px] font-semibold text-slate-600 hover:text-slate-900"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-sky-950 font-medium">{t.paymentPendingWebhookNotice}</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 bg-white rounded-xl border border-sky-200 p-3 tabular-nums">
                <div>
                  <p className="text-[11px] text-slate-500">Provider Order Ref</p>
                  <p className="font-semibold text-slate-900">
                    {activePaymentIntent.providerOrderId ?? activePaymentIntent.gatewayReference ?? 'Pending'}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Amount & Expiry</p>
                  <p className="font-semibold text-slate-900">
                    {formatPaiseInr(activePaymentIntent.grossAmountPaise)}
                    {activePaymentIntent.expiresAt
                      ? ` · Expires ${new Date(activePaymentIntent.expiresAt).toLocaleTimeString()}`
                      : ''}
                  </p>
                </div>
                {typeof activePaymentIntent.checkoutPayload?.upiIntentUri === 'string' && (
                  <div className="sm:col-span-2">
                    <p className="text-[11px] text-slate-500">UPI Deep-Link / QR Payload</p>
                    <p className="font-mono text-[11px] text-emerald-900 break-all">
                      {String(activePaymentIntent.checkoutPayload.upiIntentUri)}
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Buyer Payment History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t.paymentHistoryTitle} ({buyerDash?.recentPayments.length ?? 0})
            </h3>
            {(buyerDash?.recentPayments.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">{t.noPaymentsEmpty}</p>
            ) : (
              <div className="space-y-2.5">
                {buyerDash!.recentPayments.map((pmt) => (
                  <div
                    key={pmt.id}
                    data-testid={`buyer-payment-card-${pmt.paymentReference}`}
                    className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <p className="font-bold text-slate-900 tabular-nums">
                          {pmt.paymentReference} · {pmt.orderReference} ·{' '}
                          {formatPaiseInr(pmt.grossAmountPaise)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {pmt.paymentMethod} ({pmt.paymentStage}) · Mode:{' '}
                          {pmt.paymentMode}
                          {pmt.providerOrderId ? ` · Order: ${pmt.providerOrderId}` : ''}
                          {pmt.gatewayReference
                            ? ` · Gateway Ref: ${pmt.gatewayReference}`
                            : ''}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${getStatusColorClass(
                          pmt.transactionStatus
                        )}`}
                      >
                        {pmt.transactionStatus}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
                      {(pmt.transactionStatus === 'PAYMENT_INITIATED' ||
                        pmt.transactionStatus === 'PAYMENT_PENDING') && (
                        <>
                          <button
                            type="button"
                            disabled={busyActionId === `confirm-${pmt.id}`}
                            data-testid={`confirm-sandbox-payment-btn-${pmt.paymentReference}`}
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: t.confirmSandboxPaymentButton,
                                entityLabel: `${pmt.paymentReference} · ${formatPaiseInr(pmt.grossAmountPaise)}`,
                                description:
                                  'Simulate a sandbox payment callback confirmation for this pending payment intent. No real INR transfer occurs in sandbox mode.',
                                confirmButtonLabel: t.confirmSandboxPaymentButton,
                                tone: 'warning',
                                actionKey: `confirm-${pmt.id}`,
                                okMessage: `Payment ${pmt.paymentReference} confirmed via sandbox callback.`,
                                execute: async () => {
                                  await apiClient.confirmPayment(session, pmt.id, {
                                    gatewayReference: `SBX-UTR-${pmt.paymentReference}`,
                                    callbackIdempotencyKey: `cb-${pmt.id}`,
                                    settledAmountPaise: pmt.grossAmountPaise,
                                  });
                                },
                              });
                            }}
                            className="min-h-[38px] rounded-lg bg-emerald-800 px-3 text-xs font-semibold text-white hover:bg-emerald-900"
                          >
                            {t.confirmSandboxPaymentButton}
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId === `cancel-${pmt.id}`}
                            data-testid={`cancel-payment-btn-${pmt.paymentReference}`}
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: t.cancelPaymentButton,
                                entityLabel: `${pmt.paymentReference} · ${pmt.orderReference} · ${formatPaiseInr(pmt.grossAmountPaise)}`,
                                description:
                                  'Cancel this pending payment intent. Your order will remain active and you can initiate a fresh payment attempt at any time.',
                                confirmButtonLabel: t.cancelPaymentButton,
                                tone: 'danger',
                                showReasonInput: true,
                                reasonPlaceholder: 'Optional reason (e.g., changing payment method)',
                                actionKey: `cancel-${pmt.id}`,
                                okMessage: `Payment ${pmt.paymentReference} cancelled.`,
                                execute: async (reason) => {
                                  await apiClient.cancelPendingPaymentIntent(session, pmt.id, {
                                    reason: reason || 'Cancelled by buyer before completion',
                                  });
                                },
                              });
                            }}
                            className="min-h-[38px] rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            {t.cancelPaymentButton}
                          </button>
                        </>
                      )}

                      {(pmt.transactionStatus === 'PAYMENT_FAILED' ||
                        pmt.transactionStatus === 'PAYMENT_EXPIRED' ||
                        pmt.transactionStatus === 'PAYMENT_CANCELLED') && (
                        <button
                          type="button"
                          disabled={busyActionId === `retry-pmt-${pmt.id}`}
                          data-testid={`retry-payment-btn-${pmt.paymentReference}`}
                          onClick={() =>
                            void runAction(
                              `retry-pmt-${pmt.id}`,
                              async () => {
                                const retried = await apiClient.retryFailedPayment(
                                  session,
                                  pmt.id,
                                  {}
                                );
                                setActivePaymentIntent(retried);
                              },
                              `New payment intent created for ${pmt.orderReference}.`
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-sky-800 px-3 text-xs font-semibold text-white hover:bg-sky-900"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>{t.retryPaymentButton}</span>
                        </button>
                      )}

                      {(pmt.transactionStatus === 'PAYMENT_SUCCESS' ||
                        pmt.transactionStatus === 'RECONCILIATION_PENDING' ||
                        pmt.transactionStatus === 'RECONCILED' ||
                        pmt.transactionStatus === 'PARTIALLY_REFUNDED') && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRefundModalPayment(pmt);
                              setRefundType('PARTIAL');
                              setRefundAmountRupees(
                                String(Math.round(pmt.grossAmountPaise / 200))
                              );
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>{t.requestRefundButton}</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`download-receipt-btn-${pmt.paymentReference}`}
                            onClick={() =>
                              void (async () => {
                                try {
                                  const rcpt = await apiClient.getPaymentReceipt(
                                    session,
                                    pmt.id
                                  );
                                  setActiveReceipt(rcpt);
                                  downloadDocumentFile(
                                    `${rcpt.receiptNumber}.json`,
                                    JSON.stringify(rcpt, null, 2),
                                    'application/json;charset=utf-8'
                                  );
                                } catch (err) {
                                  setErrorMsg(
                                    err instanceof FarmerApiClientError
                                      ? err.farmerFriendlyMessage
                                      : 'Unable to fetch payment receipt.'
                                  );
                                }
                              })()
                            }
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>{t.downloadReceiptButton}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {activeReceipt && (
              <div
                data-testid="buyer-payment-receipt-preview"
                className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <p className="font-bold text-emerald-950">
                    Receipt {activeReceipt.receiptNumber} ({activeReceipt.transactionStatus})
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveReceipt(null)}
                    className="text-[11px] font-semibold text-slate-600"
                  >
                    Close
                  </button>
                </div>
                <p className="text-slate-700 tabular-nums">
                  Order {activeReceipt.orderReference} · Paid{' '}
                  {formatPaiseInr(activeReceipt.grossAmountPaise)} via{' '}
                  {activeReceipt.paymentMethod} ({activeReceipt.paymentProvider})
                  {activeReceipt.gatewayReference ? ` · Ref ${activeReceipt.gatewayReference}` : ''}
                </p>
              </div>
            )}
          </section>

          {/* Refund Request Form */}
          {refundModalPayment && (
            <form
              onSubmit={(e) => void handleSubmitRefundRequest(e)}
              data-testid="buyer-refund-request-form"
              className="rounded-2xl border border-amber-300 bg-amber-50/40 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900">
                  {t.requestRefundButton} · {refundModalPayment.paymentReference}
                </h4>
                <button
                  type="button"
                  onClick={() => setRefundModalPayment(null)}
                  className="text-xs font-semibold text-slate-600"
                >
                  {t.financeCloseButton}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.refundTypeLabel}
                  </label>
                  <select
                    value={refundType}
                    onChange={(e) => setRefundType(e.target.value as RefundType)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="PARTIAL">Partial Refund</option>
                    <option value="FULL">Full Refund</option>
                    <option value="ORDER_CANCELLATION">Order Cancellation</option>
                    <option value="DUPLICATE_PAYMENT_REVERSAL">
                      Duplicate Payment Reversal
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t.amountInrLabel}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    disabled={refundType === 'FULL'}
                    value={refundAmountRupees}
                    onChange={(e) => setRefundAmountRupees(e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t.refundReasonLabel}
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Describe the refund reason"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-amber-800 px-4 text-xs font-semibold text-white hover:bg-amber-900"
                >
                  {t.submitRefundButton}
                </button>
              </div>
            </form>
          )}

          {/* Buyer Refund Tracker */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t.refundStatusTitle} ({buyerDash?.recentRefunds.length ?? 0})
            </h3>
            {(buyerDash?.recentRefunds.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">{t.noRefundsEmpty}</p>
            ) : (
              <div className="space-y-2">
                {buyerDash!.recentRefunds.map((rfd) => (
                  <div
                    key={rfd.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900 tabular-nums">
                        {rfd.refundReference} · {rfd.orderReference} ·{' '}
                        {formatPaiseInr(rfd.approvedAmountPaise ?? rfd.requestedAmountPaise)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {rfd.refundType} · {rfd.reasonText}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${getStatusColorClass(
                        rfd.refundStatus
                      )}`}
                    >
                      {rfd.refundStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ====================================================================
          VIEW C: ADMIN FINANCIAL GOVERNANCE CONSOLE
          ==================================================================== */}
      {activeView === 'ADMIN_CONSOLE' && isFinanceAdmin && (
        <div data-testid="admin-finance-console" className="space-y-5">
          {/* Admin KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.confirmedPaymentsLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-emerald-800 tabular-nums">
                {formatPaiseInr(adminDash?.totalConfirmedPaymentsPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.commissionRevenueLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {formatPaiseInr(adminDash?.totalCommissionRevenuePaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.outstandingPayablesLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-sky-900 tabular-nums">
                {formatPaiseInr(adminDash?.totalFarmerOutstandingPayablesPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                {t.failedSettlementsLabel} / {t.pendingRefundsLabel}
              </p>
              <p className="mt-1 text-lg font-bold text-rose-800 tabular-nums">
                {adminDash?.failedSettlementBatchesCount ?? 0} /{' '}
                {adminDash?.pendingRefundsCount ?? 0}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px] text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-700 shrink-0 mt-0.5" />
            <span>{t.immutableLedgerNotice}</span>
          </div>

          {/* GC-12 Activation Gates & Provider Cost Metrics */}
          <section
            data-testid="admin-activation-gates-panel"
            className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-slate-800" />
                <h3 className="text-sm font-bold text-slate-900">
                  {t.activationGatesTitle}
                </h3>
              </div>
              <span className="text-[11px] font-medium text-slate-500">
                Encryption Key: {activationGates?.activeEncryptionKeyId ?? 'v2-primary'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">{t.paymentLiveGateLabel}</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {activationGates?.paymentLiveModeEnabled ? 'LIVE ON' : 'SANDBOX (OFF)'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">{t.payoutLiveGateLabel}</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {activationGates?.payoutLiveModeEnabled ? 'LIVE ON' : 'SANDBOX (OFF)'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">{t.providerFeesLabel}</p>
                <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                  {formatPaiseInr(adminDash?.totalProviderFeesPaise ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">{t.bankChargesLabel}</p>
                <p className="mt-0.5 font-bold text-slate-900 tabular-nums">
                  {formatPaiseInr(adminDash?.totalBankPayoutChargesPaise ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <p className="text-[11px] text-slate-500">{t.suspiciousAlertsLabel}</p>
                <p className="mt-0.5 font-bold text-rose-800 tabular-nums">
                  {(adminDash?.openReconciliationExceptionsCount ?? reconExceptions.filter((e) => e.reviewStatus !== 'RESOLVED').length)} open ·{' '}
                  {adminDash?.suspiciousOrDuplicateAlertsCount ?? 0} alerts
                </p>
              </div>
            </div>
          </section>

          {/* Commission Policies */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Percent className="h-4 w-4 text-emerald-800" />
                <h3 className="text-sm font-bold text-slate-900">
                  {t.commissionPoliciesTitle} ({adminPolicies.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPolicyForm((p) => !p)}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.createPolicyButton.replace(/^\+\s*/, '')}</span>
              </button>
            </div>

            {showPolicyForm && (
              <form
                onSubmit={(e) => void handleCreateCommissionPolicy(e)}
                className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    required
                    value={policyName}
                    onChange={(e) => setPolicyName(e.target.value)}
                    placeholder="Policy Name"
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                  <select
                    value={policyScope}
                    onChange={(e) =>
                      setPolicyScope(e.target.value as CommissionScopeType)
                    }
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="GLOBAL_DEFAULT">Global Default</option>
                    <option value="CATEGORY">Category</option>
                    <option value="PRODUCT_CROP">Crop / Product</option>
                    <option value="PROMOTIONAL_WAIVER">Promotional Waiver</option>
                  </select>
                  <select
                    value={policyCalcType}
                    onChange={(e) =>
                      setPolicyCalcType(
                        e.target.value as CommissionCalculationType
                      )
                    }
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="PERCENTAGE">Percentage (%)</option>
                    <option value="FIXED_FEE">Fixed Fee (INR)</option>
                    <option value="HYBRID_FIXED_PLUS_PCT">Hybrid (Fixed + %)</option>
                    <option value="WAIVER_ZERO">Zero Commission Waiver</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {policyScope === 'PRODUCT_CROP' && (
                    <input
                      type="text"
                      required
                      value={policyCropName}
                      onChange={(e) => setPolicyCropName(e.target.value)}
                      placeholder="Crop name (e.g. Organic Turmeric)"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  )}
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={policyRatePct}
                    onChange={(e) => setPolicyRatePct(e.target.value)}
                    placeholder="Rate (%)"
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={policyFixedRupees}
                    onChange={(e) => setPolicyFixedRupees(e.target.value)}
                    placeholder="Fixed fee (INR)"
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={policyTaxEnabled}
                    onChange={(e) => setPolicyTaxEnabled(e.target.checked)}
                  />
                  <span>Enable explicit configured tax policy (off by default)</span>
                </label>
                {policyTaxEnabled && (
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      step="0.01"
                      value={policyTaxPct}
                      onChange={(e) => setPolicyTaxPct(e.target.value)}
                      placeholder="Tax %"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={policyTaxLabel}
                      onChange={(e) => setPolicyTaxLabel(e.target.value)}
                      placeholder="Tax policy label"
                      className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs"
                    />
                  </div>
                )}
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="min-h-[38px] rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white"
                  >
                    Save Commission Policy
                  </button>
                </div>
              </form>
            )}

            {adminPolicies.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noCommissionPoliciesEmpty}</p>
            ) : (
              <div className="space-y-2">
                {adminPolicies.map((pol) => (
                  <div
                    key={pol.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 break-words">
                        {pol.policyCode} · {pol.policyName}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {pol.scopeType} · {pol.calculationType} · {pol.ratePercent}% +{' '}
                        {formatPaiseInr(pol.fixedFeePaise)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                          pol.isActive
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {pol.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
                      <button
                        type="button"
                        data-testid={`toggle-policy-active-btn-${pol.policyCode}`}
                        onClick={() => {
                          setConfirmError(null);
                          setPendingConfirm({
                            title: pol.isActive
                              ? t.archivePolicyButton
                              : t.reactivatePolicyButton,
                            entityLabel: `${pol.policyCode} · ${pol.policyName}`,
                            description: pol.isActive
                              ? 'Deactivate this commission policy for future orders. Existing order commission snapshots remain unchanged.'
                              : 'Reactivate this commission policy so it applies to future marketplace orders.',
                            confirmButtonLabel: pol.isActive
                              ? t.archivePolicyButton
                              : t.reactivatePolicyButton,
                            tone: 'warning',
                            actionKey: `toggle-pol-${pol.id}`,
                            okMessage: pol.isActive
                              ? `Commission policy ${pol.policyCode} archived safely.`
                              : `Commission policy ${pol.policyCode} reactivated.`,
                            reloadAdmin: true,
                            execute: async () => {
                              await apiClient.updateCommissionPolicy(session, pol.id, {
                                isActive: !pol.isActive,
                              });
                            },
                          });
                        }}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Archive className="h-3 w-3" />
                        <span>
                          {pol.isActive
                            ? t.archivePolicyButton
                            : t.reactivatePolicyButton}
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Payout Account Verification Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                {t.payoutVerificationQueueTitle} ({adminPayoutAccounts.length})
              </h3>
            </div>
            {adminPayoutAccounts.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noAdminPayoutAccountsEmpty}</p>
            ) : (
              <div className="space-y-2">
                {adminPayoutAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 break-words">
                        {acc.accountHolderName} · {acc.publicDisplayId}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {acc.maskedAccountNumber ?? acc.maskedUpiId} ·{' '}
                        {acc.verificationStatus} ({acc.accountStatus})
                      </p>
                    </div>
                    {acc.verificationStatus !== 'VERIFIED' &&
                      acc.accountStatus === 'ACTIVE' && (
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: `${t.verifyButton} Payout Account`,
                                entityLabel: `${acc.accountHolderName} · ${acc.publicDisplayId}`,
                                description:
                                  'Mark this farmer payout account as verified so it becomes eligible for future settlement batches.',
                                confirmButtonLabel: t.verifyButton,
                                tone: 'warning',
                                showReasonInput: true,
                                reasonPlaceholder: 'Optional verification notes',
                                actionKey: `verify-${acc.id}`,
                                okMessage: `Payout account ${acc.publicDisplayId} verified.`,
                                reloadAdmin: true,
                                execute: async (reason) => {
                                  await apiClient.verifyFarmerPayoutAccount(
                                    session,
                                    acc.id,
                                    {
                                      decision: 'VERIFIED',
                                      notes: reason || 'Verified in governance console',
                                    }
                                  );
                                },
                              });
                            }}
                            className="min-h-[36px] rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                          >
                            {t.verifyButton}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: `${t.rejectButton} Payout Account`,
                                entityLabel: `${acc.accountHolderName} · ${acc.publicDisplayId}`,
                                description:
                                  'Reject this payout account verification. The farmer will be notified to review and submit corrected details.',
                                confirmButtonLabel: t.rejectButton,
                                tone: 'danger',
                                showReasonInput: true,
                                reasonPlaceholder: 'Reason for rejection (e.g., IFSC mismatch)',
                                actionKey: `reject-acc-${acc.id}`,
                                okMessage: `Payout account ${acc.publicDisplayId} rejected.`,
                                reloadAdmin: true,
                                execute: async (reason) => {
                                  await apiClient.verifyFarmerPayoutAccount(
                                    session,
                                    acc.id,
                                    {
                                      decision: 'REJECTED',
                                      notes: reason || 'Details mismatch',
                                    }
                                  );
                                },
                              });
                            }}
                            className="min-h-[36px] rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-800"
                          >
                            {t.rejectButton}
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Payment Reconciliation & Discrepancy Review Queue (GC-12) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-emerald-800" />
                <h3 className="text-sm font-bold text-slate-900">
                  {t.reconciliationTitle} ({adminPayments.length})
                </h3>
              </div>
              <button
                type="button"
                disabled={busyActionId === 'run-recon-batch'}
                data-testid="run-reconciliation-batch-btn"
                onClick={() =>
                  void runAction(
                    'run-recon-batch',
                    async () => {
                      await apiClient.runReconciliationBatch(session, {
                        providerName: 'RAZORPAY',
                        runMode: 'MANUAL',
                      });
                    },
                    'Automated payment reconciliation batch completed. Discrepancies queued for manual review.',
                    true
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t.runReconciliationButton}</span>
              </button>
            </div>

            {reconReports.length > 0 && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-700 space-y-1">
                <p className="font-bold text-slate-900">
                  Latest Reconciliation Report: {reconReports[0].reportReference} (
                  {reconReports[0].providerName})
                </p>
                <p className="tabular-nums">
                  Matched: {reconReports[0].matchedCount} · Discrepancies:{' '}
                  {reconReports[0].discrepancyCount} · Provider Fees:{' '}
                  {formatPaiseInr(reconReports[0].totalProviderFeesPaise)} · Net Settled:{' '}
                  {formatPaiseInr(reconReports[0].totalNetSettlementPaise)}
                </p>
              </div>
            )}

            {reconExceptions.length > 0 && (
              <div
                data-testid="reconciliation-exceptions-queue"
                className="rounded-xl border border-amber-200 bg-amber-50/40 p-3 space-y-2"
              >
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-800" />
                  <p className="text-xs font-bold text-amber-950">
                    {t.reconciliationExceptionsTitle} ({reconExceptions.length})
                  </p>
                </div>
                {reconExceptions.slice(0, 8).map((exc) => (
                  <div
                    key={exc.id}
                    className="rounded-lg border border-amber-200 bg-white p-2.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900">
                          {exc.exceptionReference} · {exc.exceptionType} ({exc.severity})
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {exc.detailsText} · Variance:{' '}
                          {formatPaiseInr(exc.variancePaise)}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${getStatusColorClass(
                          exc.reviewStatus
                        )}`}
                      >
                        {exc.reviewStatus}
                      </span>
                    </div>
                    {exc.reviewStatus !== 'RESOLVED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={exceptionNotesById[exc.id] ?? ''}
                          onChange={(e) =>
                            setExceptionNotesById((prev) => ({
                              ...prev,
                              [exc.id]: e.target.value,
                            }))
                          }
                          placeholder="Enter review / escalation notes (required)"
                          className="min-h-[34px] flex-1 min-w-[180px] rounded-lg border border-slate-300 px-2.5 text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setPendingConfirm({
                              title: `${t.escalateButton} Reconciliation Exception`,
                              entityLabel: `${exc.exceptionReference} · ${exc.exceptionType}`,
                              description:
                                'Escalate this reconciliation discrepancy to the finance lead for manual provider audit. No automatic financial adjustment will be made.',
                              confirmButtonLabel: t.escalateButton,
                              tone: 'danger',
                              actionKey: `exc-escalate-${exc.id}`,
                              okMessage: `Exception ${exc.exceptionReference} escalated.`,
                              reloadAdmin: true,
                              execute: async () => {
                                await apiClient.reviewReconciliationException(session, exc.id, {
                                  action: 'ESCALATE',
                                  reviewNotes:
                                    (exceptionNotesById[exc.id] ?? '').trim() ||
                                    'Escalated to finance lead for manual provider audit',
                                });
                              },
                            });
                          }}
                          className="min-h-[34px] rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800"
                        >
                          {t.escalateButton}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setPendingConfirm({
                              title: `${t.resolveButton} Reconciliation Exception`,
                              entityLabel: `${exc.exceptionReference} · ${exc.exceptionType}`,
                              description:
                                'Mark this discrepancy as resolved after manual provider statement verification. Your review note will be permanently audited.',
                              confirmButtonLabel: t.resolveButton,
                              tone: 'warning',
                              actionKey: `exc-resolve-${exc.id}`,
                              okMessage: `Exception ${exc.exceptionReference} resolved after manual review.`,
                              reloadAdmin: true,
                              execute: async () => {
                                await apiClient.reviewReconciliationException(session, exc.id, {
                                  action: 'RESOLVE',
                                  reviewNotes:
                                    (exceptionNotesById[exc.id] ?? '').trim() ||
                                    'Verified manually against provider statement',
                                });
                              },
                            });
                          }}
                          className="min-h-[34px] rounded-lg bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          {t.resolveButton}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {adminPayments.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noReconciliationPaymentsEmpty}</p>
            ) : (
              <div className="space-y-2">
                {adminPayments.slice(0, 10).map((pmt) => (
                  <div
                    key={pmt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 tabular-nums">
                        {pmt.paymentReference} · {formatPaiseInr(pmt.grossAmountPaise)}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Status: {pmt.transactionStatus} · Recon: {pmt.reconciliationStatus}
                      </p>
                    </div>
                    {pmt.transactionStatus === 'PAYMENT_SUCCESS' &&
                      pmt.reconciliationStatus !== 'RECONCILED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setPendingConfirm({
                              title: t.markReconciledButton,
                              entityLabel: `${pmt.paymentReference} · ${formatPaiseInr(pmt.grossAmountPaise)}`,
                              description:
                                'Confirm that received settlement amount matches the expected payment amount and mark this payment reconciled.',
                              confirmButtonLabel: t.markReconciledButton,
                              tone: 'warning',
                              actionKey: `recon-${pmt.id}`,
                              okMessage: `Payment ${pmt.paymentReference} reconciled.`,
                              reloadAdmin: true,
                              execute: async () => {
                                await apiClient.reconcilePayment(session, pmt.id, {
                                  settledProviderAmountPaise: pmt.grossAmountPaise,
                                  gatewaySettlementReference: `RECON-${pmt.paymentReference}`,
                                  markReconciled: true,
                                });
                              },
                            });
                          }}
                          className="min-h-[36px] rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {t.markReconciledButton}
                        </button>
                      )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Eligible Payables & Settlement Batch Controls */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t.settlementBatchesTitle} ({adminSettlements.length}) · Eligible Payables (
              {adminPayables.filter((p) => p.payableStatus === 'ELIGIBLE').length})
            </h3>
            <div className="space-y-2">
              {adminPayables
                .filter(
                  (p) =>
                    p.payableStatus === 'ELIGIBLE' ||
                    p.payableStatus === 'PARTIALLY_SETTLED'
                )
                .map((pay) => (
                  <div
                    key={pay.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900 tabular-nums">
                        {pay.orderReference} · Remaining{' '}
                        {formatPaiseInr(pay.remainingPayablePaise)}
                      </p>
                      <p className="text-[11px] text-slate-600">{pay.payableStatus}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          `batch-${pay.id}`,
                          async () => {
                            await apiClient.createSettlementBatch(session, {
                              farmerTenantId: pay.farmerTenantId,
                              payableAllocations: [{ payableId: pay.id }],
                              notes: 'Created from admin finance console',
                            });
                          },
                          `Settlement batch created for ${pay.orderReference}.`,
                          true
                        )
                      }
                      className="min-h-[36px] rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      {t.createSettlementBatchButton}
                    </button>
                  </div>
                ))}

              {adminSettlements.length === 0 &&
                adminPayables.filter(
                  (p) =>
                    p.payableStatus === 'ELIGIBLE' ||
                    p.payableStatus === 'PARTIALLY_SETTLED'
                ).length === 0 && (
                  <p className="text-xs text-slate-500">{t.noSettlementsEmpty}</p>
                )}

              {adminSettlements.map((stl) => (
                <div
                  key={stl.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 tabular-nums">
                      {stl.batchReference} · {formatPaiseInr(stl.totalNetPayoutPaise)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Status: {stl.settlementStatus}
                      {stl.payoutReference ? ` · Ref: ${stl.payoutReference}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stl.settlementStatus === 'SETTLEMENT_PENDING' && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setPendingConfirm({
                            title: `${t.approveButton} Settlement Batch`,
                            entityLabel: `${stl.batchReference} · ${formatPaiseInr(stl.totalNetPayoutPaise)}`,
                            description:
                              'Approve this farmer settlement batch for payout execution after verifying eligible payables.',
                            confirmButtonLabel: t.approveButton,
                            tone: 'warning',
                            actionKey: `approve-stl-${stl.id}`,
                            okMessage: `Settlement ${stl.batchReference} approved.`,
                            reloadAdmin: true,
                            execute: async () => {
                              await apiClient.approveSettlementBatch(session, stl.id, {
                                notes: 'Approved in governance console',
                              });
                            },
                          });
                        }}
                        className="min-h-[36px] rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        {t.approveButton}
                      </button>
                    )}
                    {(stl.settlementStatus === 'APPROVED' ||
                      stl.settlementStatus === 'SETTLEMENT_FAILED' ||
                      stl.settlementStatus === 'PAYOUT_FAILED' ||
                      stl.settlementStatus === 'PAYOUT_REVERSED') && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          aria-label="Payout rail"
                          value={payoutRailBySettlement[stl.id] ?? 'IMPS'}
                          onChange={(e) =>
                            setPayoutRailBySettlement((prev) => ({
                              ...prev,
                              [stl.id]: e.target.value as PayoutRailType,
                            }))
                          }
                          className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px]"
                        >
                          <option value="IMPS">IMPS</option>
                          <option value="NEFT">NEFT</option>
                          <option value="RTGS">RTGS</option>
                          <option value="UPI">UPI</option>
                        </select>
                        <button
                          type="button"
                          data-testid={`execute-payout-btn-${stl.batchReference}`}
                          onClick={() => {
                            setConfirmError(null);
                            const selectedRail = payoutRailBySettlement[stl.id] ?? 'IMPS';
                            setPendingConfirm({
                              title: t.executeBankPayoutButton,
                              entityLabel: `${stl.batchReference} · ${formatPaiseInr(stl.totalNetPayoutPaise)} (${selectedRail})`,
                              description:
                                'Submit this approved settlement batch to the configured payout adapter. In sandbox mode, no real bank transfer is initiated.',
                              confirmButtonLabel: t.executeBankPayoutButton,
                              tone: 'warning',
                              actionKey: `exec-payout-${stl.id}`,
                              okMessage: `Bank payout initiated for ${stl.batchReference}. Awaiting signed payout webhook for UTR.`,
                              reloadAdmin: true,
                              execute: async () => {
                                await apiClient.executeSettlementPayout(session, stl.id, {
                                  payoutRail: selectedRail,
                                  notes: 'Executed via configured payout adapter',
                                });
                              },
                            });
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-sky-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-900"
                        >
                          <Send className="h-3 w-3" />
                          <span>{t.executeBankPayoutButton}</span>
                        </button>
                      </div>
                    )}
                    {(stl.settlementStatus === 'APPROVED' ||
                      stl.settlementStatus === 'SETTLEMENT_PROCESSING') && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setPendingConfirm({
                            title: t.markCompletedButton,
                            entityLabel: `${stl.batchReference} · ${formatPaiseInr(stl.totalNetPayoutPaise)}`,
                            description:
                              'Mark this settlement batch completed and lock the immutable farmer settlement statement.',
                            confirmButtonLabel: t.markCompletedButton,
                            tone: 'warning',
                            actionKey: `complete-stl-${stl.id}`,
                            okMessage: `Settlement ${stl.batchReference} marked completed.`,
                            reloadAdmin: true,
                            execute: async () => {
                              await apiClient.processSettlementBatch(session, stl.id, {
                                action: 'COMPLETE',
                                payoutReference: `UTR-${stl.batchReference}`,
                              });
                            },
                          });
                        }}
                        className="min-h-[36px] rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        {t.markCompletedButton}
                      </button>
                    )}
                    {stl.settlementStatus === 'SETTLEMENT_FAILED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmError(null);
                          setPendingConfirm({
                            title: `${t.retryButton} Settlement Batch`,
                            entityLabel: `${stl.batchReference} · ${formatPaiseInr(stl.totalNetPayoutPaise)}`,
                            description:
                              'Queue this failed settlement batch for a controlled retry after verifying payout account readiness.',
                            confirmButtonLabel: t.retryButton,
                            tone: 'warning',
                            showReasonInput: true,
                            reasonPlaceholder: 'Optional retry notes',
                            actionKey: `retry-stl-${stl.id}`,
                            okMessage: `Settlement ${stl.batchReference} queued for retry.`,
                            reloadAdmin: true,
                            execute: async (reason) => {
                              await apiClient.processSettlementBatch(session, stl.id, {
                                action: 'RETRY',
                                reason: reason || 'Retrying after bank issue resolution',
                              });
                            },
                          });
                        }}
                        className="min-h-[36px] rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        {t.retryButton}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Refund Governance Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t.refundGovernanceTitle} ({adminRefunds.length})
            </h3>
            {adminRefunds.length === 0 ? (
              <p className="text-xs text-slate-500">{t.noRefundsEmpty}</p>
            ) : (
              <div className="space-y-2">
                {adminRefunds.map((rfd) => (
                  <div
                    key={rfd.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 tabular-nums">
                        {rfd.refundReference} · {rfd.orderReference} ·{' '}
                        {formatPaiseInr(rfd.approvedAmountPaise ?? rfd.requestedAmountPaise)}
                      </p>
                      <p className="text-[11px] text-slate-500 break-words">
                        {rfd.refundType} · {rfd.refundStatus} · {rfd.reasonText}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {rfd.refundStatus === 'REFUND_PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: `${t.approveButton} Refund Request`,
                                entityLabel: `${rfd.refundReference} · ${formatPaiseInr(rfd.requestedAmountPaise)}`,
                                description:
                                  'Approve this refund request so it can be executed against the confirmed buyer payment and adjust farmer payables accordingly.',
                                confirmButtonLabel: t.approveButton,
                                tone: 'warning',
                                showReasonInput: true,
                                reasonPlaceholder: 'Optional approval notes',
                                actionKey: `approve-rfd-${rfd.id}`,
                                okMessage: `Refund ${rfd.refundReference} approved.`,
                                reloadAdmin: true,
                                execute: async (reason) => {
                                  await apiClient.approveRefundRequest(session, rfd.id, {
                                    decisionNotes: reason || 'Approved by finance admin',
                                  });
                                },
                              });
                            }}
                            className="min-h-[36px] rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                          >
                            {t.approveButton}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmError(null);
                              setPendingConfirm({
                                title: `${t.rejectButton} Refund Request`,
                                entityLabel: `${rfd.refundReference} · ${formatPaiseInr(rfd.requestedAmountPaise)}`,
                                description:
                                  'Reject this refund request. The buyer and farmer will be notified and the decision will be permanently recorded.',
                                confirmButtonLabel: t.rejectButton,
                                tone: 'danger',
                                showReasonInput: true,
                                reasonPlaceholder: 'Reason for rejection',
                                actionKey: `reject-rfd-${rfd.id}`,
                                okMessage: `Refund ${rfd.refundReference} rejected.`,
                                reloadAdmin: true,
                                execute: async (reason) => {
                                  await apiClient.rejectRefundRequest(session, rfd.id, {
                                    decisionNotes: reason || 'Rejected after review',
                                  });
                                },
                              });
                            }}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-800"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>{t.rejectButton}</span>
                          </button>
                        </>
                      )}
                      {(rfd.refundStatus === 'APPROVED' ||
                        rfd.refundStatus === 'REFUND_FAILED') && (
                        <button
                          type="button"
                          data-testid={`initiate-provider-refund-btn-${rfd.refundReference}`}
                          onClick={() => {
                            setConfirmError(null);
                            setPendingConfirm({
                              title: t.submitProviderRefundButton,
                              entityLabel: `${rfd.refundReference} · ${formatPaiseInr(rfd.approvedAmountPaise ?? rfd.requestedAmountPaise)}`,
                              description:
                                'Submit this approved refund to the configured payment gateway adapter. In sandbox mode, no real funds are reversed.',
                              confirmButtonLabel: t.submitProviderRefundButton,
                              tone: 'warning',
                              actionKey: `prov-rfd-${rfd.id}`,
                              okMessage: `Gateway refund submitted for ${rfd.refundReference}. Awaiting signed refund webhook.`,
                              reloadAdmin: true,
                              execute: async () => {
                                await apiClient.initiateProviderRefund(session, rfd.id, {
                                  notes: 'Submitted via configured refund adapter',
                                });
                              },
                            });
                          }}
                          className="min-h-[36px] rounded-lg bg-sky-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {t.submitProviderRefundButton}
                        </button>
                      )}
                      {rfd.refundStatus === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmError(null);
                            setPendingConfirm({
                              title: t.completeReversalButton,
                              entityLabel: `${rfd.refundReference} · ${formatPaiseInr(rfd.approvedAmountPaise ?? rfd.requestedAmountPaise)}`,
                              description:
                                'Complete this refund reversal in the immutable refund ledger and recalculate linked farmer payables.',
                              confirmButtonLabel: t.completeReversalButton,
                              tone: 'warning',
                              actionKey: `complete-rfd-${rfd.id}`,
                              okMessage: `Refund ${rfd.refundReference} completed.`,
                              reloadAdmin: true,
                              execute: async () => {
                                await apiClient.completeRefundRequest(session, rfd.id, {
                                  providerRefundReference: `RFD-UTR-${rfd.refundReference}`,
                                });
                              },
                            });
                          }}
                          className="min-h-[36px] rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          {t.completeReversalButton}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* GC-12.2: Unified Confirmation Modal for Sensitive Financial Actions */}
      {pendingConfirm && (
        <ActionConfirmationModal
          title={pendingConfirm.title}
          entityLabel={pendingConfirm.entityLabel}
          description={pendingConfirm.description}
          confirmButtonLabel={pendingConfirm.confirmButtonLabel}
          cancelButtonLabel={t.financeCancelButton}
          tone={pendingConfirm.tone}
          showReasonInput={pendingConfirm.showReasonInput}
          reasonPlaceholder={pendingConfirm.reasonPlaceholder}
          isSubmitting={busyActionId === pendingConfirm.actionKey}
          errorMessage={confirmError}
          testId="finance-action-confirmation-modal"
          onConfirm={(reason) => handleConfirmModalSubmit(reason)}
          onCancel={() => {
            setPendingConfirm(null);
            setConfirmError(null);
          }}
        />
      )}
    </div>
  );
}
