import React from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { PublicRoutePath } from '../../lib/marketing';
import { EnquiryForm } from './EnquiryForm';

export const EnterprisePage: React.FC = () => (
  <div className="bg-white">
    <section className="bg-[#032219] text-white py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">Enterprise</div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight max-w-3xl">
          Custom governance, capacity, and support for larger organisations
        </h1>
        <p className="text-base text-emerald-100/80 max-w-2xl leading-relaxed">
          Enterprise subscriptions are individually configured by SamTeck Digital. Submit an enquiry below—no automated
          charge or active subscription is created until an agreement, entitlements, and verified payment are finalised.
        </p>
      </div>
    </section>

    <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 items-start">
      <div className="lg:col-span-5 space-y-6">
        <h2 className="font-display text-2xl font-bold text-[#080B09]">What can be tailored</h2>
        <ul className="space-y-3 text-sm text-[#37433D]">
          {[
            'Custom branch limits, user limits, and monthly transaction volume',
            'Custom AI credit capacity tailored to your finance team',
            'Multiple legal entities and group consolidation requirements',
            'Custom approval hierarchies and governance controls',
            'Dedicated onboarding, implementation guidance, and support arrangements',
            'Custom API and integration planning where supported',
          ].map((item) => (
            <li key={item} className="flex items-start gap-2.5">
              <Check className="h-4 w-4 text-[#0B7A53] shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-xl border border-[#DDE4E0] bg-[#F2F5F3] p-5 text-xs text-[#4B5852] leading-relaxed">
          Enterprise enquiries are saved directly in the SamTeck Digital administration queue with a reference ID for
          follow-up and custom entitlement setup.
        </div>
      </div>

      <div className="lg:col-span-7 bg-white border border-[#DDE4E0] rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-xl font-bold text-[#080B09] mb-5">Request an Enterprise Quotation</h2>
        <EnquiryForm
          enquiryType="enterprise"
          sourcePath="/enterprise"
          submitLabel="Submit Enterprise Enquiry"
        />
      </div>
    </section>
  </div>
);

interface ContactPageProps {
  onNavigate: (path: PublicRoutePath) => void;
}

export const ContactPage: React.FC<ContactPageProps> = ({ onNavigate }) => (
  <div className="bg-white">
    <section className="bg-[#032219] text-white py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
        <div className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-300">Contact</div>
        <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight">
          Speak with SamTeck Digital
        </h1>
        <p className="text-base text-emerald-100/80 max-w-2xl leading-relaxed">
          Questions about onboarding, subscription billing, Moolre payments, or multi-branch setup? Send us a message
          and our team will receive it in the administration queue.
        </p>
      </div>
    </section>

    <section className="py-16 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid lg:grid-cols-12 gap-10 items-start">
      <div className="lg:col-span-4 space-y-5">
        <div className="rounded-xl border border-[#DDE4E0] bg-[#F2F5F3] p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-[#080B09]">Looking for a custom quotation?</h2>
          <p className="text-sm text-[#4B5852] leading-relaxed">
            Use our Enterprise enquiry form if your organisation needs custom branch counts, user seats, or AI credit
            capacity.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/enterprise')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#064E3B] hover:underline cursor-pointer"
          >
            <span>Go to Enterprise Form</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <div className="rounded-xl border border-[#DDE4E0] bg-white p-6 space-y-2 text-sm text-[#4B5852]">
          <div className="font-display font-bold text-[#080B09]">Quick Answers</div>
          <p>Check our FAQ for registration, billing, AI credits, and data export details.</p>
          <button
            type="button"
            onClick={() => onNavigate('/faq')}
            className="text-[#064E3B] font-semibold hover:underline cursor-pointer"
          >
            Browse FAQ
          </button>
        </div>
      </div>

      <div className="lg:col-span-8 bg-white border border-[#DDE4E0] rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-xl font-bold text-[#080B09] mb-5">Send an Enquiry</h2>
        <EnquiryForm
          enquiryType="contact"
          sourcePath="/contact"
          submitLabel="Send Message"
        />
      </div>
    </section>
  </div>
);
