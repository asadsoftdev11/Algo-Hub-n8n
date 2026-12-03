import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { ContentType, contentInfo } from '../shared/content-types';

export type Platform = 'TikTok' | 'Instagram' | 'Facebook' | 'LinkedIn';
export type PublishMode = 'now' | 'schedule';
export type PostStatus = 'Draft' | 'Scheduled' | 'Processing' | 'Published' | 'Failed';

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
  id: number;
  title: string;
  platforms: Platform[];
  status: PostStatus;
  contentType: ContentType;
  when: string;
  error?: string;
  request?: PostRequest;
  mediaUrl?: string | null;
}

export interface PendingEdit {
  request: PostRequest;
  mediaUrl: string | null;
  startAt: 'form' | 'preview';
  replaceId: number | null;
}

export interface SaveOptions {
  replaceId?: number | null;
  mediaUrl?: string | null;
}

@Injectable({ providedIn: 'root' })
export class PostsService {
  readonly posts = signal<PostRecord[]>([
    { id: 1, title: 'Behind the scenes at our office',platforms: ['LinkedIn'], contentType: 'text', status: 'Draft', when: 'Not scheduled' },
    { id: 2, title: 'Weekend offer announcement', platforms: ['Facebook', 'Instagram'], contentType: 'image', status: 'Scheduled',  when: `${new Date(Date.now() + 3 * 86400000).toLocaleDateString('en-CA')} 10:00 (Asia/Karachi)` },
    { id: 3, title: 'Three tips for better customer service', platforms: ['TikTok'], contentType: 'video', status: 'Processing', when: 'Publishing now' },
    { id: 4, title: '5 daily habits for a productive morning', platforms: ['TikTok', 'Instagram'], contentType: 'video', status: 'Published', when: 'Nov 8, 2026' },
    {
      id: 5,
      title: 'How to start a small online business',
      platforms: ['LinkedIn', 'Facebook'],
      contentType: 'text',
      status: 'Failed',
      when: 'Nov 7, 2026',
      error: 'LinkedIn login expired. Reconnect your account, then retry.',
    },
  ]);

  private nextId = 100;
  private auth = inject(AuthService);
  private owner = computed(() => this.auth.user()?.email ?? null);
  private readonly initialPosts = this.posts();

  constructor() {
    effect(() => {
      this.owner();
      untracked(() => {
        this.posts.set(this.initialPosts);
        this.pendingEdit = null;
      });
    });
  }
  private pendingEdit: PendingEdit | null = null;

  generationStagesFor(type: ContentType): string[] {
    return contentInfo(type).stages;
  }

  publishStagesFor(mode: PublishMode): string[] {
    return mode === 'schedule'
      ? ['Saving your post', 'Adding it to the schedule']
      : ['Sending to your accounts', 'Confirming with each platform'];
  }

  async generatePreview(request: PostRequest, onStage: (index: number) => void): Promise<PreviewResult> {
    const stages = this.generationStagesFor(request.contentType);
    for (let i = 0; i < stages.length; i++) {
      onStage(i);
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    return {
      contentType: request.contentType,
      mediaUrl: null,
      caption: request.caption || this.sampleCaption(request),
    };
  }

  async generateQuickPreview(request: PostRequest): Promise<PreviewResult> {
    await new Promise((resolve) => setTimeout(resolve, 700));
    return {
      contentType: request.contentType,
      mediaUrl: null,
      caption: request.caption || this.sampleCaption(request),
    };
  }

  async publish(request: PostRequest, onStage: (index: number) => void, options: SaveOptions = {}): Promise<void> {
    const stages = this.publishStagesFor(request.publishMode);
    for (let i = 0; i < stages.length; i++) {
      onStage(i);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    const isNow = request.publishMode === 'now';
    this.store(request, isNow ? 'Published' : 'Scheduled', isNow ? 'Just now' : this.scheduleLabel(request), options);
  }

  async scheduleMany(requests: PostRequest[]): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 800));
    [...requests].reverse().forEach((request) => this.store(request, 'Scheduled', this.scheduleLabel(request)));
  }

  saveDraft(request: PostRequest, options: SaveOptions = {}): void {
    this.store(request, 'Draft', 'Not scheduled', options);
  }

  startEdit(id: number, asCopy = false): boolean {
    const post = this.posts().find((p) => p.id === id);
    if (!post) return false;

    const saved = post.request ?? this.fallbackRequest(post);
    this.pendingEdit = {
      request: asCopy ? { ...saved, publishMode: 'now', scheduledAt: null } : saved,
      mediaUrl: asCopy ? null : (post.mediaUrl ?? null),
      startAt: !asCopy && post.request ? 'preview' : 'form',
      replaceId: asCopy ? null : id,
    };
    return true;
  }

  takePendingEdit(): PendingEdit | null {
    const edit = this.pendingEdit;
    this.pendingEdit = null;
    return edit;
  }

  deletePost(id: number): void {
    this.posts.update((list) => list.filter((p) => p.id !== id));
  }

  cancelSchedule(id: number): void {
    this.posts.update((list) =>
      list.map((p) => (p.id === id ? { ...p, status: 'Draft', when: 'Not scheduled' } : p)),
    );
  }

  async retry(id: number): Promise<void> {
    this.setStatus(id, 'Processing');
    await new Promise((resolve) => setTimeout(resolve, 1500));
    this.setStatus(id, 'Published');
  }

  private store(request: PostRequest, status: PostStatus, when: string, options: SaveOptions = {}) {
    const record: PostRecord = {
      id: this.nextId++,
      title: request.title,
      platforms: request.platforms,
      contentType: request.contentType,
      status,
      when,
      request,
      mediaUrl: options.mediaUrl ?? null,
    };
    this.posts.update((list) => [record, ...list.filter((p) => p.id !== options.replaceId)]);
  }

  private scheduleLabel(request: PostRequest) {
    return `${request.scheduledAt?.replace('T', ' ')} (${request.timezone})`;
  }

  private sampleCaption(request: PostRequest) {
    if (request.contentType === 'text') {
      return `${request.title}\n\n1. Start with one clear goal.\n2. Keep it short and simple.\n3. Review it before you share.`;
    }
    return `A short post about ${request.title}.`;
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

  private setStatus(id: number, status: PostStatus) {
    this.posts.update((list) =>
      list.map((p) => (p.id === id ? { ...p, status, error: undefined } : p)),
    );
  }
}