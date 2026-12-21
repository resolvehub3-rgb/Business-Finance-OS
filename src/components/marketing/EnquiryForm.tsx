import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Send } from 'lucide-react';
import { INDUSTRY_OPTIONS } from '../../lib/format';

interface EnquiryFormProps {
  enquiryType: 'contact' | 'enterprise';
  sourcePath: string;
  submitLabel: string;
}

export const EnquiryForm: React.FC<EnquiryFormProps> = ({
  enquiryType,
  sourcePath,
  submitLabel,
}) => {
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState(
    enquiryType === 'enterprise' ? 'Enterprise Quotation Request' : ''
  );
  const [industry, setIndustry] = useState<string>(INDUSTRY_OPTIONS[0]);
  const [estimatedBranches, setEstimatedBranches] = useState('');
  const [estimatedUsers, setEstimatedUsers] = useState('');
  const [requirements, setRequirements] = useState('');
  const [message, setMessage] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState(''); // Honeypot spam trap

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ reference: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setConfirmation(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg('Please enter at least 10 characters in your message.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enquiryType,
          fullName: fullName.trim(),
          businessName: businessName.trim() || null,
          email: email.trim(),
          phone: phone.trim() || null,
          subject: subject.trim() || null,
          industry: enquiryType === 'enterprise' ? industry : null,
          estimatedBranches:
            enquiryType === 'enterprise' && estimatedBranches.trim()
              ? Number(estimatedBranches)
              : null,
          estimatedUsers:
            enquiryType === 'enterprise' && estimatedUsers.trim()
              ? Number(estimatedUsers)
              : null,
          requirements: enquiryType === 'enterprise' ? requirements.trim() || null : null,
          message: message.trim(),
          sourcePath,
          websiteUrl,
        }),
      });

      const json = (await res.json()) as { ok?: boolean; reference?: string; error?: string };
      if (!res.ok || !json.ok || !json.reference) {
        throw new Error(json.error || 'Could not submit your enquiry. Please try again.');
      }

      setConfirmation({ reference: json.reference });
      setFullName('');
      setBusinessName('');
      setEmail('');
      setPhone('');
      setSubject(enquiryType === 'enterprise' ? 'Enterprise Quotation Request' : '');
      setEstimatedBranches('');
      setEstimatedUsers('');
      setRequirements('');
      setMessage('');
      setWebsiteUrl('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send your enquiry right now.');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-emerald-200 bg-emerald-50 p-8 text-center space-y-4"
      >
        <CheckCircle2 className="h-10 w-10 text-[#064E3B] mx-auto" />
        <h3 className="font-display text-xl font-bold text-[#064E3B]">Enquiry Recorded</h3>
        <p className="text-sm text-[#2A3731] max-w-md mx-auto leading-relaxed">
          Thank you. Your {enquiryType === 'enterprise' ? 'Enterprise quotation request' : 'message'} has been saved
          with reference <strong className="font-mono">{confirmation.reference}</strong>. SamTeck Digital will review it
          in the administration queue.
        </p>
        <button
          type="button"
          onClick={() => setConfirmation(null)}
          className="px-4 py-2 rounded-lg bg-[#064E3B] text-white text-xs font-semibold cursor-pointer"
        >
          Send Another Enquiry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Hidden Honeypot Spam Trap */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor={`hp-${enquiryType}`}>Leave blank</label>
        <input
          id={`hp-${enquiryType}`}
          tabIndex={-1}
          autoComplete="off"
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${enquiryType}-name`} className="block text-xs font-semibold text-[#080B09] mb-1.5">
            {enquiryType === 'enterprise' ? 'Contact Person *' : 'Full Name *'}
          </label>
          <input
            id={`${enquiryType}-name`}
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
          />
        </div>
        <div>
          <label htmlFor={`${enquiryType}-biz`} className="block text-xs font-semibold text-[#080B09] mb-1.5">
            {enquiryType === 'enterprise' ? 'Company Name *' : 'Business Name'}
          </label>
          <input
            id={`${enquiryType}-biz`}
            required={enquiryType === 'enterprise'}
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="Company or organisation"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
          />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor={`${enquiryType}-email`} className="block text-xs font-semibold text-[#080B09] mb-1.5">
            {enquiryType === 'enterprise' ? 'Business Email *' : 'Email Address *'}
          </label>
          <input
            id={`${enquiryType}-email`}
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
          />
        </div>
        <div>
          <label htmlFor={`${enquiryType}-phone`} className="block text-xs font-semibold text-[#080B09] mb-1.5">
            Phone Number
          </label>
          <input
            id={`${enquiryType}-phone`}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+233 ..."
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
          />
        </div>
      </div>

      {enquiryType === 'contact' ? (
        <div>
          <label htmlFor="contact-subject" className="block text-xs font-semibold text-[#080B09] mb-1.5">
            Subject
          </label>
          <input
            id="contact-subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="How can we help?"
            className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
          />
        </div>
      ) : (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="ent-industry" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                Industry
              </label>
              <select
                id="ent-industry"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm bg-white focus:outline-none focus:border-[#064E3B]"
              >
                {INDUSTRY_OPTIONS.map((ind) => (
                  <option key={ind} value={ind}>{ind}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="ent-branches" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                Estimated Branches
              </label>
              <input
                id="ent-branches"
                type="number"
                min="1"
                value={estimatedBranches}
                onChange={(e) => setEstimatedBranches(e.target.value)}
                placeholder="e.g. 12"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm tabular-nums focus:outline-none focus:border-[#064E3B]"
              />
            </div>
            <div>
              <label htmlFor="ent-users" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                Estimated Users
              </label>
              <input
                id="ent-users"
                type="number"
                min="1"
                value={estimatedUsers}
                onChange={(e) => setEstimatedUsers(e.target.value)}
                placeholder="e.g. 40"
                className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm tabular-nums focus:outline-none focus:border-[#064E3B]"
              />
            </div>
          </div>
          <div>
            <label htmlFor="ent-req" className="block text-xs font-semibold text-[#080B09] mb-1.5">
              Specific Requirements
            </label>
            <input
              id="ent-req"
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="e.g. Multi-entity consolidation, custom approvals, AI capacity, integrations"
              className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:border-[#064E3B]"
            />
          </div>
        </>
      )}

      <div>
        <label htmlFor={`${enquiryType}-msg`} className="block text-xs font-semibold text-[#080B09] mb-1.5">
          {enquiryType === 'enterprise' ? 'Additional Message *' : 'Message *'}
        </label>
        <textarea
          id={`${enquiryType}-msg`}
          required
          minLength={10}
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Tell us about your business goals, questions, or timeline..."
          className="w-full px-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] disabled:opacity-60 cursor-pointer transition-colors"
      >
        <Send className="h-4 w-4" />
        <span>{submitting ? 'Submitting...' : submitLabel}</span>
      </button>
    </form>
  );
};
