import { Injectable, computed, signal } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { functionMessage } from '../core/function-error';
import { supabase } from '../core/supabase';

export type PaidPlan = 'starter' | 'creator' | 'business';
export type Plan = 'trial' | PaidPlan;

export interface Profile {
  name: string;
  company: string;
  avatar: string;
  timezone: string;
}

export interface User extends Profile {
  email: string;
  plan: Plan;
  tenantId: string;
  creationsUsed: number;
}

interface ProfileRow {
  name: string;
  company: string;
  avatar_url: string;
  timezone: string;
  plan: Plan;
  creations_used: number;
  usage_period_start: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly client = supabase;

  readonly user = signal<User | null>(null);
  readonly pendingEmail = signal('');
  readonly sessionEnded = signal(false);
  private leaving = false;
  readonly recovering = signal(window.location.hash.includes('type=recovery'));
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly isSubscribed = computed(() => (this.user()?.plan ?? 'trial') !== 'trial');
  readonly isBusiness = computed(() => this.user()?.plan === 'business');

  async init(): Promise<void> {
    this.client.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      if (event === 'SIGNED_OUT' && this.user() && !this.leaving) this.sessionEnded.set(true);
      if (event === 'PASSWORD_RECOVERY') this.recovering.set(true);
      setTimeout(() => void this.apply(session), 0);
    });
    const { data } = await this.client.auth.getSession();
    await this.apply(data.session);
  }

  async refresh(): Promise<void> {
    const { data } = await this.client.auth.getSession();
    await this.apply(data.session);
  }

  async signUp(name: string, email: string, password: string, company = ''): Promise<void> {
    const address = this.normalize(email);
    const { data, error } = await this.client.auth.signUp({
      email: address,
      password,
      options: {
        data: { name, company, timezone: this.defaultTimezone() },
        emailRedirectTo: this.redirect('/app'),
      },
    });
    if (error) throw error;
    if (data.user?.identities?.length === 0) {
      throw Object.assign(new Error('Account exists'), { code: 'user_already_exists' });
    }
    this.pendingEmail.set(address);
  }

  async signIn(email: string, password: string): Promise<void> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email: this.normalize(email),
      password,
    });
    if (error) throw error;
    await this.apply(data.session);
  }

  isUnverified(error: unknown): boolean {
    return (error as { code?: string } | null)?.code === 'email_not_confirmed';
  }

  async resendVerification(email: string): Promise<void> {
    const { error } = await this.client.auth.resend({
      type: 'signup',
      email: this.normalize(email),
      options: { emailRedirectTo: this.redirect('/app') },
    });
    if (error) throw error;
  }

  async requestPasswordReset(email: string): Promise<void> {
    await this.client.auth.resetPasswordForEmail(this.normalize(email), {
      redirectTo: this.redirect('/reset-password'),
    });
  }

  async resetPassword(newPassword: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ password: newPassword });
    if (error) throw error;
    this.recovering.set(false);
    this.signOut();
  }

  async updateProfile(profile: Profile): Promise<void> {
    const current = this.requireUser();
    const { error } = await this.client
      .from('profiles')
      .update({
        name: profile.name,
        company: profile.company,
        avatar_url: profile.avatar,
        timezone: profile.timezone,
      })
      .eq('id', current.tenantId);
    if (error) throw error;
    this.user.set({ ...current, ...profile });
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.confirmPassword(currentPassword);
    const { error } = await this.client.auth.updateUser({ password: newPassword });
    if (error) throw error;
  }

  async changeEmail(newEmail: string, password: string): Promise<void> {
    await this.confirmPassword(password);
    const { error } = await this.client.auth.updateUser(
      { email: this.normalize(newEmail) },
      { emailRedirectTo: this.redirect('/app') },
    );
    if (error) throw error;
  }

  async deleteAccount(password: string): Promise<void> {
    await this.confirmPassword(password);
    const { error } = await this.client.functions.invoke('delete-account', {
      body: { confirm: 'DELETE' },
    });
    if (error) {
      throw new Error(
        await functionMessage(error, 'We could not delete your account. Please try again.'),
      );
    }
    this.leaving = true;
    await this.client.auth.signOut({ scope: 'local' });
    this.user.set(null);
    this.leaving = false;
  }

  signOut(): void {
    this.user.set(null);
    void this.client.auth.signOut();
  }

  private async confirmPassword(password: string) {
    const { error } = await this.client.auth.signInWithPassword({
      email: this.requireUser().email,
      password,
    });
    if (error) throw error;
  }

  private async apply(session: Session | null) {
    if (!session) {
      this.user.set(null);
      return;
    }
    const { data } = await this.client
      .from('profiles')
      .select('name, company, avatar_url, timezone, plan, creations_used, usage_period_start')
      .eq('id', session.user.id)
      .maybeSingle();
    const row = data as ProfileRow | null;
    const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;
    const current = (row?.usage_period_start ?? monthStart) >= monthStart;
    this.user.set({
      name: row?.name ?? '',
      company: row?.company ?? '',
      avatar: row?.avatar_url ?? '',
      timezone: row?.timezone ?? this.defaultTimezone(),
      plan: row?.plan ?? 'trial',
      email: session.user.email ?? '',
      tenantId: session.user.id,
      creationsUsed: current ? (row?.creations_used ?? 0) : 0,
    });
  }

  private requireUser(): User {
    const current = this.user();
    if (!current) throw new Error('Not signed in');
    return current;
  }

  private redirect(path: string) {
    return `${window.location.origin}${path}`;
  }

  private normalize(email: string) {
    return email.trim().toLowerCase();
  }

  private defaultTimezone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
}
