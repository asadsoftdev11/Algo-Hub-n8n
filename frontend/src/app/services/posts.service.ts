import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../core/supabase';
import { AuthService } from './auth.service';
import { ContentType, contentInfo } from '../shared/content-types';

export type Platform = 'TikTok' | 'Instagram' | 'Facebook' | 'LinkedIn' | 'YouTube' | 'X';
export type PublishMode = 'now' | 'schedule';
export type PostStatus = 'Draft' | 'Scheduled' | 'Processing' | 'Published' | 'Failed';
export type PostFilter = 'All' | PostStatus;

export interface PostRequest {
  title: string;
  caption: string;
  platforms: Platform[];
  publishMode: PublishMode;
  scheduledAt: string | null;
  contentType: ContentType;
  timezone: string;
}

export interface PreviewResult {
  contentType: ContentType;
  mediaUrl: string | null;
  caption: string;
}

export interface PostRecord {
  id: string;
  title: string;
  platforms: Platform[];
  status: PostStatus;
  contentType: ContentType;
  when: string;
  error?: string;
  request?: PostRequest;
  mediaUrl?: string | null;
  links?: { platform: Platform; url: string }[];
}

export interface PendingEdit {
  request: PostRequest;
  mediaUrl: string | null;
  startAt: 'form' | 'preview';
  replaceId: string | null;
}

export interface SaveOptions {
  replaceId?: string | null;
  mediaUrl?: string | null;
  mediaPath?: string | null;
  slot?: number;
}

interface TargetRow {
  platform: Platform;
  status: PostStatus;
  error: string | null;
  external_url: string | null;
}

interface PostRow {
  id: string;
  title: string;
  caption: string;
  content_type: ContentType;
  publish_mode: PublishMode;
  scheduled_at: string | null;
  timezone: string;
  status: PostStatus;
  error: string | null;
  created_at: string;
  post_targets: TargetRow[];
}

const PAGE_SIZE = 20;
const STATUSES: PostStatus[] = ['Draft', 'Scheduled', 'Processing', 'Published', 'Failed'];
const COLUMNS =
  'id, title, caption, content_type, publish_mode, scheduled_at, timezone, status, error, created_at, post_targets(platform, status, error, external_url)';

function emptyCounts(): Record<PostStatus, number> {
  return { Draft: 0, Scheduled: 0, Processing: 0, Published: 0, Failed: 0 };
}

@Injectable({ providedIn: 'root' })
export class PostsService {
  readonly posts = signal<PostRecord[]>([]);
  readonly recent = signal<PostRecord[]>([]);
  readonly scheduled = signal<PostRecord[]>([]);
  readonly counts = signal<Record<PostStatus, number>>(emptyCounts());
  readonly total = computed(() => STATUSES.reduce((sum, s) => sum + this.counts()[s], 0));
  readonly loading = signal(false);
  readonly hasMore = signal(false);
  readonly failed = signal(false);

  private auth = inject(AuthService);
  private owner = computed(() => this.auth.user()?.tenantId ?? null);
  private filter: PostFilter = 'All';
  private loadRun = 0;
  private keys = new Map<string, string>();
  private pendingEdit: PendingEdit | null = null;
  private poller: ReturnType<typeof setInterval> | null = null;
  private pollEvery = 0;
  private quiet = false;
  private term = '';

  constructor() {
    effect(() => {
      const owner = this.owner();
      untracked(() => {
        this.reset();
        if (owner) void this.refresh();
      });
    });
    effect(() => {
      const counts = this.counts();
      const every = counts.Processing > 0 ? 5000 : counts.Scheduled > 0 ? 30000 : 0;
      untracked(() => this.watch(every));
    });
  }

  async refresh(): Promise<void> {
    await Promise.all([this.load(this.filter), this.loadCounts(), this.loadSide()]);
  }

  async load(filter: PostFilter = this.filter, more = false): Promise<void> {
    const run = ++this.loadRun;
    this.filter = filter;
    this.loading.set(true);
    this.failed.set(false);
    try {
      const from = more ? this.posts().length : 0;
      const rows = await this.fetchRows(filter, from, PAGE_SIZE, 'created_at', this.term);
      if (run !== this.loadRun) return;
      this.posts.set(more ? [...this.posts(), ...rows] : rows);
      this.hasMore.set(rows.length === PAGE_SIZE);
    } catch {
      if (run === this.loadRun) this.failed.set(true);
    } finally {
      if (run === this.loadRun) this.loading.set(false);
    }
  }

  async search(text: string): Promise<void> {
    this.term = text;
    await this.load(this.filter);
  }

  clearSearch(): void {
    this.term = '';
  }

  generationStagesFor(type: ContentType): string[] {
    return contentInfo(type).stages;
  }

  publishStagesFor(mode: PublishMode): string[] {
    return mode === 'schedule'
      ? ['Saving your post', 'Adding it to the schedule']
      : ['Sending to your accounts', 'Confirming with each platform'];
  }

  async generatePreview(
    request: PostRequest,
    onStage: (index: number) => void,
  ): Promise<PreviewResult> {
    onStage(Math.max(this.generationStagesFor(request.contentType).length - 1, 0));
    return this.draftPreview(request);
  }

  async generateQuickPreview(request: PostRequest): Promise<PreviewResult> {
    return this.draftPreview(request);
  }

  async publish(
    request: PostRequest,
    onStage: (index: number) => void,
    options: SaveOptions = {},
  ): Promise<void> {
    onStage(0);
    await this.submit(options.replaceId ? 'save' : 'create', request, options, false);
    onStage(this.publishStagesFor(request.publishMode).length - 1);
  }

  async scheduleMany(requests: PostRequest[]): Promise<void> {
    for (const [slot, request] of requests.entries()) {
      await this.submit('create', request, { slot }, true);
    }
  }

  forgetKeys(): void {
    this.keys.clear();
  }

  async saveDraft(request: PostRequest, options: SaveOptions = {}): Promise<void> {
    await this.submit('draft', request, options, false);
  }

  startEdit(id: string, asCopy = false): boolean {
    const post = this.posts().find((p) => p.id === id);
    if (!post) return false;
    const saved = post.request ?? this.fallbackRequest(post);
    this.pendingEdit = {
      request: asCopy ? { ...saved, publishMode: 'now', scheduledAt: null } : saved,
      mediaUrl: asCopy ? null : (post.mediaUrl ?? null),
      startAt: 'form',
      replaceId: asCopy ? null : id,
    };
    return true;
  }

  takePendingEdit(): PendingEdit | null {
    const edit = this.pendingEdit;
    this.pendingEdit = null;
    return edit;
  }

  async deletePost(id: string): Promise<void> {
    await this.act('delete', id);
  }

  async cancelSchedule(id: string): Promise<void> {
    await this.act('cancel', id);
  }

  async retry(id: string): Promise<void> {
    await this.act('retry', id);
  }

  private watch(every: number) {
    if (every === this.pollEvery) return;
    if (this.poller) clearInterval(this.poller);
    this.poller = null;
    this.pollEvery = every;
    if (!every) return;
    this.poller = setInterval(() => {
      if (!document.hidden) void this.quietRefresh();
    }, every);
  }

  private async quietRefresh(): Promise<void> {
    if (this.quiet || this.loading() || !this.owner()) return;
    this.quiet = true;
    const run = this.loadRun;
    try {
      const size = Math.min(Math.max(this.posts().length, PAGE_SIZE), 100);
      const rows = await this.fetchRows(this.filter, 0, size, 'created_at', this.term);
      if (run !== this.loadRun) return;
      this.posts.set(rows);
      await Promise.all([this.loadCounts(), this.loadSide()]);
    } catch {
      return;
    } finally {
      this.quiet = false;
    }
  }

  private reset() {
    this.loadRun++;
    this.posts.set([]);
    this.recent.set([]);
    this.scheduled.set([]);
    this.counts.set(emptyCounts());
    this.hasMore.set(false);
    this.loading.set(false);
    this.filter = 'All';
    this.term = '';
    this.pendingEdit = null;
    this.keys.clear();
  }

  private async fetchRows(
    filter: PostFilter,
    from: number,
    size: number,
    ascendingBy: 'created_at' | 'scheduled_at' = 'created_at',
    search = '',
  ): Promise<PostRecord[]> {
    let query = supabase.from('posts').select(COLUMNS);
    if (filter !== 'All') query = query.eq('status', filter);
    const term = search
      .trim()
      .slice(0, 100)
      .replace(/[\\%_]/g, '\\$&');
    if (term) query = query.ilike('title', `%${term}%`);
    const ascending = ascendingBy === 'scheduled_at';
    const { data, error } = await query
      .order(ascendingBy, { ascending })
      .order('id', { ascending })
      .range(from, from + size - 1);
    if (error) throw error;
    return ((data ?? []) as unknown as PostRow[]).map((row) => this.toRecord(row));
  }

  private async loadCounts(): Promise<void> {
    try {
      const results = await Promise.all(
        STATUSES.map(async (status) => {
          const { count } = await supabase
            .from('posts')
            .select('id', { count: 'exact', head: true })
            .eq('status', status);
          return [status, count ?? 0] as const;
        }),
      );
      this.counts.set(Object.fromEntries(results) as Record<PostStatus, number>);
    } catch {
      this.counts.set(emptyCounts());
    }
  }

  private async loadSide(): Promise<void> {
    try {
      const [recent, scheduled] = await Promise.all([
        this.fetchRows('All', 0, 5),
        this.fetchRows('Scheduled', 0, 50, 'scheduled_at'),
      ]);
      this.recent.set(recent);
      this.scheduled.set(scheduled);
    } catch {
      this.recent.set([]);
      this.scheduled.set([]);
    }
  }

  private async submit(
    action: 'create' | 'save' | 'draft',
    request: PostRequest,
    options: SaveOptions,
    bulk: boolean,
  ): Promise<void> {
    const mediaPath = options.mediaPath ?? null;
    if (action !== 'draft' && request.contentType !== 'text' && !mediaPath) {
      throw new Error(
        'Video and image posts open with the AI workflow connection. Text posts work now.',
      );
    }
    const id = options.replaceId ?? null;
    const fingerprint = JSON.stringify([
      action,
      id,
      request,
      mediaPath,
      bulk,
      options.slot ?? null,
    ]);
    const key = this.keys.get(fingerprint) ?? crypto.randomUUID();
    this.keys.set(fingerprint, key);
    await this.call({
      action,
      id,
      title: request.title,
      caption: request.caption,
      contentType: request.contentType,
      publishMode: request.publishMode,
      scheduledAt: request.scheduledAt
        ? this.zonedToIso(request.scheduledAt, request.timezone)
        : null,
      timezone: request.timezone,
      platforms: request.platforms,
      mediaPath,
      bulk,
      idempotencyKey: key,
    });
    if (options.slot === undefined) this.keys.delete(fingerprint);
    await this.afterChange();
  }

  private async act(action: 'cancel' | 'retry' | 'delete', id: string): Promise<void> {
    await this.call({ action, id });
    await this.afterChange();
  }

  private async call(payload: Record<string, unknown>): Promise<void> {
    const { error } = await supabase.functions.invoke('post-action', { body: payload });
    if (error) throw new Error(await this.messageFrom(error));
  }

  private async afterChange(): Promise<void> {
    await Promise.all([this.refresh(), this.auth.refresh()]);
  }

  private async messageFrom(error: unknown): Promise<string> {
    const fallback = 'We could not complete that. Please try again.';
    if (!(error instanceof FunctionsHttpError)) return fallback;
    try {
      const body = await error.context.json();
      return typeof body?.error === 'string' ? body.error : fallback;
    } catch {
      return fallback;
    }
  }

  private toRecord(row: PostRow): PostRecord {
    const targets = row.post_targets ?? [];
    const platforms = targets.map((t) => t.platform);
    const reason = targets.find((t) => t.error)?.error ?? row.error ?? undefined;
    const scheduledAt = row.scheduled_at ? this.inZone(row.scheduled_at, row.timezone) : null;
    return {
      id: row.id,
      title: row.title,
      platforms,
      status: row.status,
      contentType: row.content_type,
      when: this.whenLabel(row, scheduledAt),
      error: reason,
      mediaUrl: null,
      links: targets
        .filter((t) => t.external_url)
        .map((t) => ({ platform: t.platform, url: t.external_url as string })),
      request: {
        title: row.title,
        caption: row.caption,
        platforms,
        publishMode: row.publish_mode,
        scheduledAt,
        contentType: row.content_type,
        timezone: row.timezone,
      },
    };
  }

  private whenLabel(row: PostRow, scheduledAt: string | null): string {
    if (row.status === 'Scheduled' && scheduledAt) {
      return `${scheduledAt.replace('T', ' ')} (${row.timezone})`;
    }
    if (row.status === 'Draft') return 'Not scheduled';
    if (row.status === 'Processing') return 'Publishing now';
    return new Date(row.created_at).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  private inZone(iso: string, timeZone: string): string {
    return new Date(iso).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T').slice(0, 16);
  }

  private zonedToIso(local: string, timeZone: string): string {
    const [date, time] = local.split('T');
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const wall = Date.UTC(year, month - 1, day, hour, minute);
    const first = this.zoneOffset(wall, timeZone);
    let instant = wall - first;
    const second = this.zoneOffset(instant, timeZone);
    if (second !== first) instant = wall - second;
    return new Date(instant).toISOString();
  }

  private zoneOffset(instant: number, timeZone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(instant));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const shown = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      get('hour'),
      get('minute'),
      get('second'),
    );
    return shown - Math.floor(instant / 1000) * 1000;
  }

  private draftPreview(request: PostRequest): PreviewResult {
    return {
      contentType: request.contentType,
      mediaUrl: null,
      caption: request.caption || request.title,
    };
  }

  private fallbackRequest(post: PostRecord): PostRequest {
    return {
      title: post.title,
      caption: '',
      platforms: post.platforms,
      contentType: post.contentType,
      publishMode: 'now',
      scheduledAt: null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }
}
