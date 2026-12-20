import React, { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AlertCircle, CheckCircle2, Lock, Mail, User, ArrowRight } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface AuthViewProps {
  supabase: SupabaseClient;
}

type AuthMode = 'signin' | 'signup' | 'reset';

export const AuthView: React.FC<AuthViewProps> = ({ supabase }) => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      } else if (mode === 'signup') {
        if (fullName.trim().length < 2) {
          throw new Error('Please enter your full name.');
        }
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters.');
        }
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() },
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;
        if (!data.session) {
          setSuccessMsg(
            'Account created. Check your email inbox to verify your address before signing in.'
          );
          setMode('signin');
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin,
        });
        if (error) throw error;
        setSuccessMsg('Password recovery instructions have been sent to your email address.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F2F5F3]">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:col-span-6 bg-[#032219] text-white flex-col justify-between p-12 relative overflow-hidden">
        <BrandMark variant="light" subtitle="SamTeck Digital" />

        <div className="relative z-10 max-w-lg">
          <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-white">
            The Financial Operating System for Growing Businesses.
          </h1>
          <p className="mt-4 text-base text-emerald-100/80 leading-relaxed">
            One platform. Complete financial visibility. Smarter business decisions. Powered by double-entry
            PostgreSQL accounting, strict branch isolation, and real-time intelligence.
          </p>

          <div className="mt-10 rounded-2xl overflow-hidden border border-white/15 bg-[#064E3B]/45 flex items-center gap-5 p-4">
            <img
              src="/assets/aistudio/robot_db224d58.jpeg"
              alt="Business Finance OS AI Assistant"
              className="h-24 w-32 object-cover rounded-xl shrink-0"
              referrerPolicy="no-referrer"
            />
            <div>
              <div className="text-sm font-semibold text-white">AI Financial Intelligence</div>
              <p className="mt-1 text-xs text-emerald-100/75 leading-relaxed">
                Ask scoped questions about revenue, branch performance, expenses, and cash flow grounded strictly in
                your verified ledger.
              </p>
            </div>
          </div>
        </div>

        <div className="text-xs text-emerald-200/65 flex items-center justify-between">
          <span>Business Finance OS · SamTeck Digital Ltd</span>
          <span>Supabase Auth & RLS Enabled</span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-[#DDE4E0] rounded-2xl p-8">
          <div className="lg:hidden mb-6">
            <BrandMark variant="dark" subtitle="SamTeck Digital" />
          </div>

          <h2 className="font-display text-2xl font-bold text-[#080B09]">
            {mode === 'signin'
              ? 'Sign in to your workspace'
              : mode === 'signup'
              ? 'Create your account'
              : 'Reset your password'}
          </h2>
          <p className="mt-1.5 text-sm text-[#4B5852]">
            {mode === 'signin'
              ? 'Access your authorized business ledgers and financial command centre.'
              : mode === 'signup'
              ? 'Register to create or join a Business Finance OS workspace.'
              : 'Enter the email address associated with your account.'}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-[#064E3B] flex items-start gap-2"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-[#5A6761] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm text-[#080B09] focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-[#5A6761] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm text-[#080B09] focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-semibold text-[#080B09] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-[#5A6761] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={mode === 'signup' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter password'}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-[#DDE4E0] text-sm text-[#080B09] focus:outline-none focus:ring-2 focus:ring-[#064E3B]/20 focus:border-[#064E3B]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-[#064E3B] text-white text-sm font-semibold hover:bg-[#08634A] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : mode === 'signin'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Recovery Email'}
              </span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#DDE4E0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B5852]">
            {mode === 'signin' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                    setMode('reset');
                  }}
                  className="hover:text-[#064E3B] font-medium cursor-pointer"
                >
                  Forgot password?
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setSuccessMsg(null);
                    setMode('signup');
                  }}
                  className="text-[#064E3B] font-semibold hover:underline cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setSuccessMsg(null);
                  setMode('signin');
                }}
                className="text-[#064E3B] font-semibold hover:underline cursor-pointer"
              >
                Back to sign in
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
