import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { Platform, PreviewResult, PublishMode } from './posts.service';
import { ContentType } from '../shared/content-types';

export interface CreateSnapshot {
  title: string;
  caption: string;
  finalCaption: string;
  publishMode: PublishMode;
  contentType: ContentType;
  scheduleDate: string;
  scheduleTime: string;
  timezone: string;
  selected: Platform[];
  step: 'form' | 'preview';
  preview: PreviewResult | null;
  ideaAtPreview: string;
  editingId: string | null;
}

@Injectable({ providedIn: 'root' })
export class CreateDraftService {
  private auth = inject(AuthService);
  private owner = computed(() => this.auth.user()?.email ?? null);

  snapshot: CreateSnapshot | null = null;

  constructor() {
    effect(() => {
      this.owner();
      untracked(() => (this.snapshot = null));
    });
  }
}
