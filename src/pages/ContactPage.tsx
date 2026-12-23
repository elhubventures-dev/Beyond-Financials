/**
 * Beyond Financials - Public Contact & Enquiry Interface (/contact)
 *
 * Preserves the exact /api/contact submission contract and category IDs
 * while removing pre-launch waitlist CTAs and adding full dark mode parity.
 */

import React, { useState } from 'react';
import { SEOHead } from '../components/seo/SEOHead';
import { Link } from '../router/Router';
import { useAuth } from '../providers/AuthProvider';
import { apiFetch } from '../utils/apiSession';
import {
  Mail,
  Building2,
  ShieldCheck,
  Send,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Lock,
} from 'lucide-react';

interface ContactPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

interface FormState {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string;
  category: string;
  subject: string;
  message: string;
  consentAccepted: boolean;
}

const INITIAL_FORM: FormState = {
  firstName: '',
  lastName: '',
  email: '',
  phoneNumber: '',
  category: 'general',
  subject: '',
  message: '',
  consentAccepted: false,
};

export const ContactPage: React.FC<ContactPageProps> = () => {
  const { isAuthenticated } = useAuth();
  const [formData, setFormData] = useState<FormState>(INITIAL_FORM);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<{
    referenceId: string;
    firstName: string;
    category: string;
    submittedAt: string;
    expectedResponseTime: string;
    emailConfirmation?: 'accepted' | 'failed' | 'unavailable' | 'skipped';
  } | null>(null);

  // Preserve exact backend category enum values while updating display labels
  const categories = [
    { id: 'general', label: 'General Information & Platform Questions' },
    { id: 'partnership', label: 'Institutional & Ecosystem Partnerships' },
    { id: 'banking', label: 'Digital Wallet, Transfers & Bank Payouts' },
    { id: 'savings', label: 'Flexible & Time-Locked Savings Vaults' },
    { id: 'loans', label: 'Structured Credit & Loan Applications' },
    { id: 'payments', label: 'Utility Bills & Everyday Payments' },
    { id: 'investments', label: 'Investments & Capital Markets' },
    { id: 'crypto', label: 'Wealth & Digital Assets' },
    { id: 'merchants', label: 'Merchant & Settlement Solutions' },
    { id: 'agents', label: 'Agency Network Inquiries' },
    { id: 'support', label: 'Customer Account & Portal Support' },
    { id: 'other', label: 'Other Enquiries' },
  ];

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData((prev) => ({ ...prev, [name]: checked }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }

    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setGeneralError(null);
    setLoading(true);

    try {
      const response = await apiFetch('/api/contact', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const rawBody = await response.text();
      let result: {
        success?: boolean;
        message?: string;
        data?: NonNullable<typeof successData>;
        error?: { details?: Record<string, string[]> };
      } | null = null;
      try {
        result = rawBody ? JSON.parse(rawBody) : null;
      } catch {
        result = null;
      }

      if (!result) {
        setGeneralError(
          'The enquiry service did not respond. Please email hello@beyondfinancials.ng and try again shortly.'
        );
        setLoading(false);
        return;
      }

      if (!response.ok) {
        if (result.error?.details) {
          setErrors(result.error.details);
        } else {
          setGeneralError(
            result.message || 'An unexpected error occurred. Please check your submission and try again.'
          );
        }
        setLoading(false);
        return;
      }

      if (!result.data) {
        setGeneralError(result.message || 'The enquiry was not accepted. Please try again.');
        setLoading(false);
        return;
      }

      setSuccessData(result.data);
      setFormData(INITIAL_FORM);
      setLoading(false);
    } catch {
      setGeneralError(
        'Unable to connect to the Beyond Financials server. Please check your internet connection and try again.'
      );
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#060D1B]">
      <SEOHead
        title="Contact Beyond Financials | Customer Support & Partnerships"
        description="Contact Beyond Financials for customer portal support, institutional partnerships, compliance inquiries, and security reporting."
        canonicalPath="/contact"
      />

      {/* Hero Section */}
      <section className="relative pt-14 pb-20 lg:pt-20 lg:pb-24 bg-gradient-to-b from-[#001B40] to-[#042454] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="max-w-3xl space-y-5">
            <p className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
              Official Communication · Direct Channels
            </p>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-extrabold font-display tracking-tight text-white leading-[1.08] text-balance">
              Get in touch with{' '}
              <span className="text-[#FBBF24]">Beyond Financials</span>.
            </h1>

            <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              Whether you need customer portal assistance, have a compliance question, or represent an institution exploring partnerships, our team is here to help.
            </p>
          </div>
        </div>
      </section>

      {/* Main Grid: Channels & Form */}
      <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
            {/* Left Column: Official Contact Channels */}
            <div className="lg:col-span-5 space-y-8">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
                  Official Channels
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-[#001B40] dark:text-white">
                  Verified Inquiries &amp; Support
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Always verify that official communications originate from our registered domain{' '}
                  <strong className="text-slate-900 dark:text-white">beyondfinancials.ng</strong>.
                </p>
              </div>

              <div className="space-y-4">
                {/* General & Support */}
                <div className="p-6 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400">
                      <Mail className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        General &amp; Customer Support
                      </span>
                      <h3 className="text-base font-bold text-[#001B40] dark:text-white">
                        <a href="mailto:hello@beyondfinancials.ng" className="hover:underline">
                          hello@beyondfinancials.ng
                        </a>
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                    For customer portal assistance, account enquiries, and general product questions.
                  </p>
                </div>

                {/* Partnerships */}
                <div className="p-6 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Institutional Partnerships
                      </span>
                      <h3 className="text-base font-bold text-[#001B40] dark:text-white">
                        <a href="mailto:partners@beyondfinancials.ng" className="hover:underline">
                          partners@beyondfinancials.ng
                        </a>
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                    For licensed financial institutions, payment aggregators, and ecosystem partners.
                  </p>
                </div>

                {/* Security Reporting */}
                <div className="p-6 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Security &amp; Compliance
                      </span>
                      <h3 className="text-base font-bold text-[#001B40] dark:text-white">
                        <a href="mailto:security@beyondfinancials.ng" className="hover:underline">
                          security@beyondfinancials.ng
                        </a>
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
                    For responsible vulnerability reports, data privacy requests, and compliance inquiries.
                  </p>
                </div>
              </div>

              {/* Security Warning Box */}
              <div className="p-6 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 space-y-2.5">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-bold text-sm">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Important Privacy &amp; Security Notice</span>
                </div>
                <p className="text-xs text-amber-950 dark:text-amber-200/90 leading-relaxed">
                  Beyond Financials will <strong>NEVER</strong> ask for your Bank Verification Number (BVN), National Identity Number (NIN), account password, card PIN, or OTPs in any public contact form or email. Never enter confidential credentials here.
                </p>
              </div>
            </div>

            {/* Right Column: Interactive Contact Form */}
            <div className="lg:col-span-7">
              <div className="bg-white dark:bg-[#0C172B] rounded-3xl border border-slate-200 dark:border-slate-800 p-8 sm:p-10 space-y-8">
                <div>
                  <h3 className="text-2xl font-extrabold font-display text-[#001B40] dark:text-white">
                    Send Us a Message
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    Fill out the form below and your enquiry will be routed to the right specialist.
                  </p>
                </div>

                {successData ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="p-8 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 space-y-6"
                  >
                    <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-xl font-bold text-emerald-950 dark:text-emerald-100">
                        Enquiry Successfully Received
                      </h4>
                      <p className="text-sm text-emerald-800 dark:text-emerald-200 leading-relaxed">
                        Thank you, <strong>{successData.firstName}</strong>. Your message has been logged and routed to our team.
                      </p>
                      {successData.emailConfirmation === 'accepted' && (
                        <p className="text-sm text-emerald-800 dark:text-emerald-200 leading-relaxed">
                          A confirmation was submitted to your email provider. This page does not confirm that it has reached your inbox.
                        </p>
                      )}
                      {(successData.emailConfirmation === 'failed' ||
                        successData.emailConfirmation === 'unavailable') && (
                        <p className="text-sm text-emerald-800 dark:text-emerald-200 leading-relaxed">
                          Your message is saved. A confirmation email was not sent.
                        </p>
                      )}
                    </div>

                    <div className="p-4 rounded-xl bg-white/80 dark:bg-[#060D1B]/80 border border-emerald-200/60 dark:border-emerald-900/50 space-y-2 text-xs text-emerald-900 dark:text-emerald-100">
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Reference ID:</span>
                        <span className="font-mono font-bold">{successData.referenceId}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Expected Turnaround:</span>
                        <span className="font-semibold">{successData.expectedResponseTime}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500 dark:text-slate-400">Timestamp:</span>
                        <span className="font-mono text-slate-700 dark:text-slate-300">
                          {new Date(successData.submittedAt).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setSuccessData(null)}
                        className="px-6 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-xs hover:bg-emerald-800 transition-colors cursor-pointer"
                      >
                        Send Another Message
                      </button>
                      <Link
                        to={isAuthenticated ? '/app' : '/register'}
                        className="px-6 py-2.5 rounded-xl bg-[#FBBF24] text-[#001B40] font-bold text-xs hover:bg-amber-300 transition-colors inline-flex items-center justify-center"
                      >
                        {isAuthenticated ? 'Open Customer Portal' : 'Create Customer Account'}
                      </Link>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-6">
                    {generalError && (
                      <div
                        role="alert"
                        className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5"
                      >
                        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                        <span>{generalError}</span>
                      </div>
                    )}

                    {/* Name Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          First Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          name="firstName"
                          value={formData.firstName}
                          onChange={handleInputChange}
                          placeholder="e.g. Chukwuma"
                          className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all ${
                            errors.firstName
                              ? 'border-rose-400 focus:ring-rose-200'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-[#0046AD]/30 focus:border-[#0046AD]'
                          }`}
                        />
                        {errors.firstName && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.firstName[0]}</p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          Last Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          name="lastName"
                          value={formData.lastName}
                          onChange={handleInputChange}
                          placeholder="e.g. Adeleke"
                          className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all ${
                            errors.lastName
                              ? 'border-rose-400 focus:ring-rose-200'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-[#0046AD]/30 focus:border-[#0046AD]'
                          }`}
                        />
                        {errors.lastName && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.lastName[0]}</p>
                        )}
                      </div>
                    </div>

                    {/* Email & Phone Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          Email Address <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="email"
                          name="email"
                          value={formData.email}
                          onChange={handleInputChange}
                          placeholder="name@example.com"
                          className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all ${
                            errors.email
                              ? 'border-rose-400 focus:ring-rose-200'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-[#0046AD]/30 focus:border-[#0046AD]'
                          }`}
                        />
                        {errors.email && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.email[0]}</p>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          Phone Number <span className="text-slate-400 font-normal">(Optional)</span>
                        </label>
                        <input
                          type="tel"
                          name="phoneNumber"
                          value={formData.phoneNumber}
                          onChange={handleInputChange}
                          placeholder="08012345678"
                          className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all ${
                            errors.phoneNumber
                              ? 'border-rose-400 focus:ring-rose-200'
                              : 'border-slate-200 dark:border-slate-700 focus:ring-[#0046AD]/30 focus:border-[#0046AD]'
                          }`}
                        />
                        {errors.phoneNumber && (
                          <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.phoneNumber[0]}</p>
                        )}
                      </div>
                    </div>

                    {/* Category Selection */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Enquiry Category <span className="text-rose-500">*</span>
                      </label>
                      <select
                        name="category"
                        value={formData.category}
                        onChange={handleInputChange}
                        className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all ${
                          errors.category
                            ? 'border-rose-400 focus:ring-rose-200'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-[#0046AD]/30 focus:border-[#0046AD]'
                        }`}
                      >
                        {categories.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                      {errors.category && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.category[0]}</p>
                      )}
                    </div>

                    {/* Subject Line */}
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                        Subject <span className="text-slate-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        name="subject"
                        value={formData.subject}
                        onChange={handleInputChange}
                        placeholder="Brief summary of your enquiry"
                        className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD] transition-all"
                      />
                    </div>

                    {/* Message */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                          Message <span className="text-rose-500">*</span>
                        </label>
                        <span className="text-[11px] text-slate-400 tabular-nums">
                          {formData.message.length} / 2000
                        </span>
                      </div>
                      <textarea
                        name="message"
                        rows={5}
                        value={formData.message}
                        onChange={handleInputChange}
                        placeholder="Write your enquiry here. Do not include passwords, PINs, OTPs, BVN, or NIN."
                        className={`w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#060D1B] border text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 transition-all resize-y ${
                          errors.message
                            ? 'border-rose-400 focus:ring-rose-200'
                            : 'border-slate-200 dark:border-slate-700 focus:ring-[#0046AD]/30 focus:border-[#0046AD]'
                        }`}
                      />
                      {errors.message && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">{errors.message[0]}</p>
                      )}
                    </div>

                    {/* Consent Checkbox */}
                    <div className="space-y-1.5 pt-1">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          name="consentAccepted"
                          checked={formData.consentAccepted}
                          onChange={handleInputChange}
                          className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD]"
                        />
                        <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          I agree to Beyond Financials storing my message to respond to my enquiry in accordance with their privacy standards. I confirm I have not included sensitive financial identifiers.
                        </span>
                      </label>
                      {errors.consentAccepted && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400">
                          {errors.consentAccepted[0]}
                        </p>
                      )}
                    </div>

                    {/* Submit Button */}
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-3.5 rounded-xl bg-[#0046AD] hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {loading ? (
                        <span>Processing enquiry...</span>
                      ) : (
                        <>
                          <span>Submit Official Enquiry</span>
                          <Send className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Portal CTA Banner */}
      <section className="py-20 bg-[#001B40] text-white border-t border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-7">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#FBBF24]">
              Customer Web Portal · iOS &amp; Android Coming Soon
            </p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold font-display text-balance">
              Ready to Explore the Customer Portal?
            </h2>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Create your free Beyond Financials account to access your NGN wallet, savings vaults, and security settings directly from your browser.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link
              to={isAuthenticated ? '/app' : '/register'}
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#FBBF24] text-[#001B40] font-bold text-sm sm:text-base hover:bg-amber-300 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>{isAuthenticated ? 'Open Customer Portal' : 'Create Free Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/faq"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm sm:text-base transition-colors border border-white/20 inline-flex items-center justify-center whitespace-nowrap"
            >
              Browse Knowledge Base
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
