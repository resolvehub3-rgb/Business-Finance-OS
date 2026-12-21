import React from 'react';
import { ArrowUpRight, Lock } from 'lucide-react';
import { FEATURE_LABELS, findRecommendedPlanForFeature } from '../lib/entitlements';
import type { EntitlementSnapshot, SubscriptionPlan } from '../types/subscription';

interface FeatureGateProps {
  featureCode: string;
  title?: string;
  description?: string;
  entitlements: EntitlementSnapshot | null;
  plans: SubscriptionPlan[];
  onOpenBilling: () => void;
}

export const FeatureGate: React.FC<FeatureGateProps> = ({
  featureCode,
  title,
  description,
  entitlements,
  plans,
  onOpenBilling,
}) => {
  const recommended = findRecommendedPlanForFeature(plans, featureCode);
  const featureTitle = title || FEATURE_LABELS[featureCode] || String(featureCode || 'Feature').replace(/_/g, ' ');
  const isReadOnly = Boolean(entitlements?.readOnlyMode);

  return (
    <div className="bg-white border border-[#DDE4E0] rounded-2xl p-8 sm:p-12 max-w-2xl mx-auto text-center space-y-5">
      <div className="mx-auto h-14 w-14 rounded-2xl bg-[#F2F5F3] border border-[#DDE4E0] flex items-center justify-center text-[#064E3B]">
        <Lock className="h-6 w-6" />
      </div>

      <div className="space-y-2">
        <h2 className="font-display text-xl font-bold text-[#080B09]">
          {isReadOnly ? 'Subscription Renewal Required' : `${featureTitle} is Locked`}
        </h2>
        <p className="text-sm text-[#4B5852] leading-relaxed max-w-md mx-auto">
          {description ||
            (isReadOnly
              ? 'Your subscription is currently in read-only mode. Your historical records remain safe and exportable. Renew your plan to resume this feature.'
              : recommended
              ? `This feature is included starting on the ${recommended.name} plan${recommended.monthly_price !== null ? ` (${recommended.billing_currency} ${Number(recommended.monthly_price).toLocaleString()}/month)` : ''}.`
              : 'Your current subscription plan does not include this capability. Upgrade or contact SamTeck Digital for access.')}
        </p>
      </div>

      {entitlements?.planName && (
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F2F5F3] border border-[#DDE4E0] text-xs font-medium text-[#4B5852]">
          <span>Current plan:</span>
          <strong className="text-[#080B09]">{entitlements.planName}</strong>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={onOpenBilling}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] cursor-pointer"
        >
          <span>{isReadOnly ? 'Renew Subscription' : recommended ? `Upgrade to ${recommended.name}` : 'View Plans & Upgrade'}</span>
          <ArrowUpRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
