import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { supabase } from '../core/supabase';
import { AuthService } from './auth.service';
import { Platform } from './posts.service';

export type AccountStatus = 'Connected' | 'Not connected' | 'Expired';

export interface SocialAccount {
  platform: Platform;
  status: AccountStatus;
  id?: string;
  displayName?: string;
}

interface AccountRow {
  id: string;
  platform: Platform;
  status: 'Connected' | 'Expired';
  display_name: string;
}

const PLATFORMS: Platform[] = ['TikTok', 'Instagram', 'Facebook', 'LinkedIn', 'YouTube', 'X'];

function blank(): SocialAccount[] {
  return PLATFORMS.map((platform): SocialAccount => ({ platform, status: 'Not connected' }));
}

@Injectable({ providedIn: 'root' })
export class AccountsService {
  readonly accounts = signal<SocialAccount[]>(blank());

  private auth = inject(AuthService);
  private owner = computed(() => this.auth.user()?.tenantId ?? null);

  constructor() {
    effect(() => {
      const owner = this.owner();
      untracked(() => {
        this.accounts.set(blank());
        if (owner) void this.load();
      });
    });
  }

  isConnected(platform: Platform): boolean {
    return this.accounts().some((a) => a.platform === platform && a.status === 'Connected');
  }

  async load(): Promise<void> {
    const { data, error } = await supabase
      .from('connected_accounts')
      .select('id, platform, status, display_name');
    if (error) return;
    const rows = (data ?? []) as AccountRow[];
    this.accounts.set(
      PLATFORMS.map((platform): SocialAccount => {
        const row = rows.find((r) => r.platform === platform);
        return row
          ? { platform, status: row.status, id: row.id, displayName: row.display_name }
          : { platform, status: 'Not connected' };
      }),
    );
  }

  async connect(platform: Platform): Promise<void> {
    throw new Error(
      `Connecting ${platform} opens once the platform's developer approval is finished.`,
    );
  }

  async disconnect(platform: Platform): Promise<void> {
    const id = this.accounts().find((a) => a.platform === platform)?.id;
    if (!id) return;
    const { error } = await supabase.from('connected_accounts').delete().eq('id', id);
    if (error) throw new Error('We could not disconnect this account. Please try again.');
    await this.load();
  }
}
