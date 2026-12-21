'use client';

import Link from 'next/link';
import { withBase } from '@/lib/basePath';
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { supabase } from '@/lib/supabase';
import { callFunction } from '@/lib/api';
import { friendlyError } from '@/lib/errors';
import { normalizeKePhone, prettyPhone } from '@/lib/format';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button, Field, PageLoader } from '@/components/ui';
import { ChevronRight, ReceiptIcon, SettingsIcon } from '@/components/icons';

type Mode = 'signin' | 'signup' | 'reset';

function AuthForms() {
  const { isGuest, session } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'reset') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}${withBase('/account/')}` });
        if (error) throw error;
        toast('Check your email for a reset link', 'success');
        return;
      }
      if (mode === 'signup') {
        if (password.length < 8) throw new Error('Use at least 8 characters for your password');
        if (isGuest) {
          // Upgrade the guest in place: keeps cart, orders and pickup passes.
          const { error } = await supabase.auth.updateUser({ email, data: { full_name: name } });
          if (error) throw error;
          const { error: pwErr } = await supabase.auth.updateUser({ password });
          if (pwErr) {
            toast('Check your email to verify your address, then set a password via “Forgot password”.', 'info');
            return;
          }
          await supabase.from('users').update({ full_name: name }).eq('id', session!.user.id);
          toast('Account created — your orders are saved', 'success');
        } else {
          const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
          if (error) throw error;
          toast('Account created. Check your email if confirmation is required.', 'success');
        }
        return;
      }
      // Sign in. If currently a guest, carry their orders over to the account.
      const guestToken = isGuest ? session?.access_token : null;
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (guestToken) await callFunction('merge-guest', { guest_access_token: guestToken }).catch(() => {});
      toast('Welcome back!', 'success');
    } catch (err) {
      toast(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-sm px-4 pt-8">
      <h1 className="section-title">{mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Reset password' : 'Sign in'}</h1>
      {isGuest && mode !== 'reset' && (
        <p className="mt-2 text-sm text-brand-500">You’re shopping as a guest. Your cart and orders will be kept when you {mode === 'signup' ? 'create an account' : 'sign in'}.</p>
      )}
      <div className="mt-6 grid grid-cols-2 rounded-xl bg-brand-50 p-1 text-sm">
        {(['signin', 'signup'] as Mode[]).map((m) => (
          <button key={m} onClick={() => setMode(m)} className={clsx('rounded-lg py-2 font-medium', mode === m && 'bg-white shadow')}>
            {m === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="mt-6 space-y-4">
        {mode === 'signup' && <Field label="Full name" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />}
        <Field label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        {mode !== 'reset' && (
          <Field
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          />
        )}
        <Button type="submit" className="w-full" loading={busy}>
          {mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}
        </Button>
      </form>
      <button onClick={() => setMode(mode === 'reset' ? 'signin' : 'reset')} className="mt-4 text-sm text-brand-500 underline">
        {mode === 'reset' ? 'Back to sign in' : 'Forgot password?'}
      </button>
    </div>
  );
}

function Profile() {
  const { profile, user, isAdmin, signOut, refreshProfile } = useAuth();
  const toast = useToast();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setName(profile?.full_name ?? '');
    setPhone(profile?.phone_number ? prettyPhone(profile.phone_number) : '');
  }, [profile]);

  async function save() {
    const normalized = phone ? normalizeKePhone(phone) : null;
    if (phone && !normalized) return toast('Enter a valid Kenyan number', 'error');
    setSaving(true);
    const { error } = await supabase.from('users').update({ full_name: name || null, phone_number: normalized }).eq('id', user!.id);
    setSaving(false);
    if (error) toast(friendlyError(error), 'error');
    else {
      toast('Saved', 'success');
      refreshProfile();
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-6 px-4 pt-8">
      <div>
        <h1 className="section-title">Hi{profile?.full_name ? `, ${profile.full_name.split(' ')[0]}` : ''}</h1>
        <p className="text-sm text-brand-500">{user?.email}</p>
      </div>
      <nav className="divide-y divide-brand-100 rounded-2xl border border-brand-100">
        <Link href="/orders/" className="flex items-center gap-3 p-4">
          <ReceiptIcon className="h-5 w-5" /> <span className="flex-1">My orders &amp; pickup passes</span> <ChevronRight className="h-4 w-4 text-brand-300" />
        </Link>
        {isAdmin && (
          <Link href="/admin/" className="flex items-center gap-3 p-4">
            <SettingsIcon className="h-5 w-5" /> <span className="flex-1">Store admin</span> <ChevronRight className="h-4 w-4 text-brand-300" />
          </Link>
        )}
      </nav>
      <section className="space-y-4">
        <h2 className="font-semibold">Profile</h2>
        <Field label="Full name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Phone (M-Pesa)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" />
        <Button onClick={save} loading={saving} variant="secondary" className="w-full">
          Save
        </Button>
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Change password</h2>
        <Field label="New password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
        <Button
          variant="secondary"
          className="w-full"
          disabled={newPassword.length < 8}
          onClick={async () => {
            const { error } = await supabase.auth.updateUser({ password: newPassword });
            if (error) toast(friendlyError(error), 'error');
            else {
              toast('Password updated', 'success');
              setNewPassword('');
            }
          }}
        >
          Update password
        </Button>
      </section>
      <Button variant="ghost" className="w-full" onClick={signOut}>
        Sign out
      </Button>
    </div>
  );
}

export default function AccountPage() {
  const { ready, user, isGuest } = useAuth();
  if (!ready) return <PageLoader />;
  return !user || isGuest ? <AuthForms /> : <Profile />;
}
