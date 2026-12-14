import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Lock,
  Percent,
  Plus,
  RefreshCw,
  RotateCcw,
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
  PaymentMethodType,
  PaymentStageType,
  PaymentTransactionDetailDto,
  PayoutMethodType,
  RefundRequestDetailDto,
  RefundType,
  SettlementBatchDetailDto,
} from '../../backend/core-domain/dto/financial-management.dto';
import {
  ActiveFarmerSession,
  FarmerApiClientError,
  KrishiSetuApiClient,
} from '../api/krishisetu-api.client';
import type { FarmerTranslations } from '../i18n/farmer-translations';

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
    status === 'DISCREPANCY' ||
    status === 'REJECTED' ||
    status === 'SETTLEMENT_FAILED' ||
    status === 'FAILED' ||
    status === 'DISPUTED'
  ) {
    return 'text-rose-800 bg-rose-50 border-rose-200';
  }
  if (
    status === 'SETTLEMENT_ON_HOLD' ||
    status === 'PARTIALLY_PAID' ||
    status === 'PARTIALLY_REFUNDED' ||
    status === 'PARTIALLY_SETTLED'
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

  const loadRoleData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      if (role === 'FARMER') {
        const [dash, accounts] = await Promise.all([
          apiClient.getFarmerFinanceDashboard(session),
          apiClient.listFarmerPayoutAccounts(session, false),
        ]);
        setFarmerDash(dash);
        setPayoutAccounts(accounts.items);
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
      const [adm, policies, payments, payables, accounts, settlements, refunds] =
        await Promise.all([
          apiClient.getAdminFinanceDashboard(session),
          apiClient.listCommissionPolicies(session, true),
          apiClient.listPayments(session, { role: 'ADMIN' }),
          apiClient.listFarmerPayables(session, { asAdmin: true }),
          apiClient.listFarmerPayoutAccounts(session, true),
          apiClient.listFarmerSettlements(session, { asAdmin: true }),
          apiClient.listRefunds(session, { role: 'ADMIN' }),
        ]);
      setAdminDash(adm);
      setAdminPolicies(policies.items);
      setAdminPayments(payments.items);
      setAdminPayables(payables.items);
      setAdminPayoutAccounts(accounts.items);
      setAdminSettlements(settlements.items);
      setAdminRefunds(refunds.items);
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
        await apiClient.initiatePayment(session, {
          orderId: payModalOrder.id,
          paymentMethod: payMethod,
          paymentStage: payStage,
          amountPaise,
          manualEvidenceReference: payEvidenceRef.trim() || null,
          paymentNotes: payNotes.trim() || null,
        });
        setPayModalOrder(null);
        setPayAmountRupees('');
        setPayEvidenceRef('');
        setPayNotes('');
      },
      'Payment initiated in unconfirmed state. Confirm gateway/bank reference once transferred.'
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
            <span>Refresh</span>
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
                      Payout Method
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
                      Account Holder Name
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
                        Bank Name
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
                        IFSC Code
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
                        Account Number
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
                      UPI ID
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

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPayoutForm(false)}
                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyActionId === 'save-payout-account'}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-800 px-4 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                  >
                    {busyActionId === 'save-payout-account' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>Save Payout Account</span>
                  </button>
                </div>
              </form>
            )}

            {payoutAccounts.length === 0 ? (
              <p className="text-xs text-slate-500">
                No verified bank or UPI payout account added yet. Add and verify an account to receive settlements.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {payoutAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    data-testid={`payout-account-card-${acc.publicDisplayId}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-start justify-between gap-2"
                  >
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
                    </div>
                    <span
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold shrink-0 ${getStatusColorClass(
                        acc.verificationStatus
                      )}`}
                    >
                      {acc.verificationStatus}
                    </span>
                  </div>
                ))}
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
                            {stl.payoutReference ? ` · Ref: ${stl.payoutReference}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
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
                            className="text-xs font-semibold text-emerald-800 hover:underline"
                          >
                            {isOpen ? 'Hide' : 'Statement'}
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
                Orders & Payment Obligations ({payableOrdersForBuyer.length})
              </h3>
            </div>
            {payableOrdersForBuyer.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active orders available for payment yet. Confirm an order from an accepted quotation first.
              </p>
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
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Payment Method
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) =>
                      setPayMethod(e.target.value as PaymentMethodType)
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs"
                  >
                    <option value="UPI">UPI</option>
                    <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</option>
                    <option value="PAYMENT_GATEWAY">Payment Gateway</option>
                    <option value="MANUAL_RECORD">Manual Payment Record</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Payment Stage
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
                    Amount (INR)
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
                  <span>Submit Payment Initiation</span>
                </button>
              </div>
            </form>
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
                            onClick={() =>
                              void runAction(
                                `confirm-${pmt.id}`,
                                async () => {
                                  await apiClient.confirmPayment(session, pmt.id, {
                                    gatewayReference: `SBX-UTR-${pmt.paymentReference}`,
                                    callbackIdempotencyKey: `cb-${pmt.id}`,
                                    settledAmountPaise: pmt.grossAmountPaise,
                                  });
                                },
                                `Payment ${pmt.paymentReference} confirmed via sandbox callback.`
                              )
                            }
                            className="min-h-[36px] rounded-lg bg-emerald-800 px-3 text-xs font-semibold text-white hover:bg-emerald-900"
                          >
                            Confirm Sandbox Reference
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId === `cancel-${pmt.id}`}
                            onClick={() =>
                              void runAction(
                                `cancel-${pmt.id}`,
                                async () => {
                                  await apiClient.failPayment(session, pmt.id, {
                                    failureReason: 'Cancelled by buyer before completion',
                                    cancelInsteadOfFail: true,
                                  });
                                },
                                `Payment ${pmt.paymentReference} cancelled.`
                              )
                            }
                            className="min-h-[36px] rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                          >
                            Cancel Payment
                          </button>
                        </>
                      )}

                      {(pmt.transactionStatus === 'PAYMENT_SUCCESS' ||
                        pmt.transactionStatus === 'PARTIALLY_REFUNDED') && (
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
                      )}
                    </div>
                  </div>
                ))}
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
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Refund Type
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
                    Amount (INR)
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
                  Reason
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
                  Submit Refund Request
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
                Confirmed Payments
              </p>
              <p className="mt-1 text-lg font-bold text-emerald-800 tabular-nums">
                {formatPaiseInr(adminDash?.totalConfirmedPaymentsPaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Commission Revenue
              </p>
              <p className="mt-1 text-lg font-bold text-slate-900 tabular-nums">
                {formatPaiseInr(adminDash?.totalCommissionRevenuePaise ?? 0)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <p className="text-[11px] font-medium text-slate-500">
                Outstanding Payables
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

            <div className="space-y-2">
              {adminPolicies.map((pol) => (
                <div
                  key={pol.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {pol.policyCode} · {pol.policyName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {pol.scopeType} · {pol.calculationType} · {pol.ratePercent}% +{' '}
                      {formatPaiseInr(pol.fixedFeePaise)}
                    </p>
                  </div>
                  <span
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${
                      pol.isActive
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pol.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Payout Account Verification Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                Payout Account Verification ({adminPayoutAccounts.length})
              </h3>
            </div>
            <div className="space-y-2">
              {adminPayoutAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900">
                      {acc.accountHolderName} · {acc.publicDisplayId}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {acc.maskedAccountNumber ?? acc.maskedUpiId} ·{' '}
                      {acc.verificationStatus}
                    </p>
                  </div>
                  {acc.verificationStatus !== 'VERIFIED' && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `verify-${acc.id}`,
                            async () => {
                              await apiClient.verifyFarmerPayoutAccount(
                                session,
                                acc.id,
                                { decision: 'VERIFIED', notes: 'Verified in governance console' }
                              );
                            },
                            `Payout account ${acc.publicDisplayId} verified.`,
                            true
                          )
                        }
                        className="rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Verify
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `reject-acc-${acc.id}`,
                            async () => {
                              await apiClient.verifyFarmerPayoutAccount(
                                session,
                                acc.id,
                                { decision: 'REJECTED', notes: 'Details mismatch' }
                              );
                            },
                            `Payout account ${acc.publicDisplayId} rejected.`,
                            true
                          )
                        }
                        className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-800"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Payment Reconciliation Queue */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-emerald-800" />
              <h3 className="text-sm font-bold text-slate-900">
                {t.reconciliationTitle} ({adminPayments.length})
              </h3>
            </div>
            <div className="space-y-2">
              {adminPayments.slice(0, 10).map((pmt) => (
                <div
                  key={pmt.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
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
                        onClick={() =>
                          void runAction(
                            `recon-${pmt.id}`,
                            async () => {
                              await apiClient.reconcilePayment(session, pmt.id, {
                                settledProviderAmountPaise: pmt.grossAmountPaise,
                                gatewaySettlementReference: `RECON-${pmt.paymentReference}`,
                                markReconciled: true,
                              });
                            },
                            `Payment ${pmt.paymentReference} reconciled.`,
                            true
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Mark Reconciled
                      </button>
                    )}
                </div>
              ))}
            </div>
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
                      className="rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                    >
                      Create Settlement Batch
                    </button>
                  </div>
                ))}

              {adminSettlements.map((stl) => (
                <div
                  key={stl.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 text-xs"
                >
                  <div>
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
                        onClick={() =>
                          void runAction(
                            `approve-stl-${stl.id}`,
                            async () => {
                              await apiClient.approveSettlementBatch(session, stl.id, {
                                notes: 'Approved in governance console',
                              });
                            },
                            `Settlement ${stl.batchReference} approved.`,
                            true
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Approve
                      </button>
                    )}
                    {(stl.settlementStatus === 'APPROVED' ||
                      stl.settlementStatus === 'SETTLEMENT_PROCESSING') && (
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `complete-stl-${stl.id}`,
                            async () => {
                              await apiClient.processSettlementBatch(session, stl.id, {
                                action: 'COMPLETE',
                                payoutReference: `UTR-${stl.batchReference}`,
                              });
                            },
                            `Settlement ${stl.batchReference} marked completed.`,
                            true
                          )
                        }
                        className="rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Mark Completed
                      </button>
                    )}
                    {stl.settlementStatus === 'SETTLEMENT_FAILED' && (
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `retry-stl-${stl.id}`,
                            async () => {
                              await apiClient.processSettlementBatch(session, stl.id, {
                                action: 'RETRY',
                                reason: 'Retrying after bank issue resolution',
                              });
                            },
                            `Settlement ${stl.batchReference} queued for retry.`,
                            true
                          )
                        }
                        className="rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Retry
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
              Refund Governance ({adminRefunds.length})
            </h3>
            <div className="space-y-2">
              {adminRefunds.map((rfd) => (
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
                      {rfd.refundType} · {rfd.refundStatus} · {rfd.reasonText}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    {rfd.refundStatus === 'REFUND_PENDING' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `approve-rfd-${rfd.id}`,
                              async () => {
                                await apiClient.approveRefundRequest(session, rfd.id, {
                                  decisionNotes: 'Approved by finance admin',
                                });
                              },
                              `Refund ${rfd.refundReference} approved.`,
                              true
                            )
                          }
                          className="rounded-lg bg-emerald-800 px-3 py-1.5 text-[11px] font-semibold text-white"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              `reject-rfd-${rfd.id}`,
                              async () => {
                                await apiClient.rejectRefundRequest(session, rfd.id, {
                                  decisionNotes: 'Rejected after review',
                                });
                              },
                              `Refund ${rfd.refundReference} rejected.`,
                              true
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-semibold text-rose-800"
                        >
                          <XCircle className="h-3 w-3" />
                          <span>Reject</span>
                        </button>
                      </>
                    )}
                    {rfd.refundStatus === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() =>
                          void runAction(
                            `complete-rfd-${rfd.id}`,
                            async () => {
                              await apiClient.completeRefundRequest(session, rfd.id, {
                                providerRefundReference: `RFD-UTR-${rfd.refundReference}`,
                              });
                            },
                            `Refund ${rfd.refundReference} completed.`,
                            true
                          )
                        }
                        className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white"
                      >
                        Complete Reversal
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
