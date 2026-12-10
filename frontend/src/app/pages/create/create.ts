import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AccountsService } from '../../services/accounts.service';
import { AuthService } from '../../services/auth.service';
import { CreateDraftService } from '../../services/create-draft.service';
import {
  PendingEdit,
  Platform,
  PostRequest,
  PostsService,
  PreviewResult,
  PublishMode,
} from '../../services/posts.service';
import { PlatformIcon } from '../../shared/platform-icon';
import { Icon } from '../../shared/icon';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../services/confirm.service';
import { LimitsService } from '../../services/limits.service';
import { CONTENT_TYPES, ContentType, contentInfo } from '../../shared/content-types';

type Step = 'form' | 'generating' | 'preview' | 'publishing' | 'done';
type Outcome = 'sent' | 'scheduled' | 'draft';

@Component({
  selector: 'app-create',
  imports: [FormsModule, RouterLink, PlatformIcon, Icon],
  templateUrl: './create.html',
})
export class Create implements OnDestroy {
  private router = inject(Router);
  private postsService = inject(PostsService);
  private accountsService = inject(AccountsService);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private dialog = inject(ConfirmService);
  readonly limits = inject(LimitsService);
  private drafts = inject(CreateDraftService);

  readonly stepLabels = ['Create', 'Review', 'Publish'];
  readonly contentTypes = CONTENT_TYPES;
  contentType: ContentType = 'video';
  get today() {
    return this.nowInZone().slice(0, 10);
  }

  get isPast() {
    if (this.publishMode !== 'schedule' || !this.scheduleDate || !this.scheduleTime) return false;
    return `${this.scheduleDate}T${this.scheduleTime}` <= this.nowInZone();
  }
  readonly timezones = Intl.supportedValuesOf('timeZone');

  title = '';
  caption = '';
  finalCaption = '';
  publishMode: PublishMode = 'now';
  scheduleDate = '';
  scheduleTime = '';
  timezone = this.auth.user()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  platforms: { name: Platform; selected: boolean }[] = [
    { name: 'TikTok', selected: false },
    { name: 'Instagram', selected: false },
    { name: 'Facebook', selected: false },
    { name: 'LinkedIn', selected: false },
    { name: 'YouTube', selected: false },
    { name: 'X', selected: false },
  ];

  step = signal<Step>('form');
  outcome = signal<Outcome>('sent');
  preview = signal<PreviewResult | null>(null);
  stages = signal<string[]>([]);
  currentStage = signal(0);
  errorMessage = signal('');

  private editingId: string | null = null;
  private runId = 0;
  private ideaAtPreview = '';

  constructor() {
    const pending = this.postsService.takePendingEdit();
    if (pending) this.loadEdit(pending);
    else this.restoreWork();
  }

  get editing() {
    return this.editingId !== null;
  }

  get info() {
    return contentInfo(this.contentType);
  }

  get progressPercent() {
    const total = this.stages().length;
    return total ? Math.round(((this.currentStage() + 0.5) / total) * 100) : 0;
  }

  get stepIndex() {
    if (this.step() === 'form') return 0;
    if (this.step() === 'generating' || this.step() === 'preview') return 1;
    return 2;
  }

  get selectedPlatforms(): Platform[] {
    return this.platforms
      .filter((p) => p.selected && this.isConnected(p.name) && this.isAllowed(p.name))
      .map((p) => p.name);
  }

  get isValid() {
    const hasIdea = this.title.trim().length >= 5;
    const hasPlatform = this.selectedPlatforms.length > 0;
    const hasSchedule = this.publishMode === 'now' || (!!this.scheduleDate && !!this.scheduleTime);
    return hasIdea && hasPlatform && hasSchedule && !this.isPast;
  }

  isAllowed(name: Platform) {
    return this.info.platforms.includes(name);
  }

  setType(type: ContentType) {
    this.contentType = type;
    const removed = this.platforms.filter((p) => p.selected && !this.isAllowed(p.name));
    if (removed.length > 0) {
      this.toast.info(
        `${new Intl.ListFormat('en').format(removed.map((p) => p.name))} removed. A ${this.info.label.toLowerCase()} cannot go there.`,
      );
    }
    this.platforms.forEach((p) => {
      if (!this.isAllowed(p.name)) p.selected = false;
    });
  }

  isConnected(name: Platform) {
    return this.accountsService.isConnected(name);
  }

  async createPreview() {
    if (!this.isValid) return;
    if (this.limits.creationsLeft() < 1) {
      this.toast.error(
        'You have used all your creations this month. Upgrade your plan to create more.',
      );
      return;
    }
    const ok = await this.dialog.ask({
      title: `Create this ${this.info.label.toLowerCase()}?`,
      message: `${this.info.label} for ${this.platformList()}. This uses 1 creation (${this.limits.creationsLeft()} left this month). Creating a new version later uses another.`,
      confirmText: `Create ${this.info.label.toLowerCase()}`,
      cancelText: 'Go back',
    });
    if (!ok) return;
    this.limits.useCreations();
    const run = ++this.runId;
    this.errorMessage.set('');
    this.preview.set(null);
    this.stages.set(this.postsService.generationStagesFor(this.contentType));
    this.currentStage.set(0);
    this.step.set('generating');

    try {
      const result = await this.postsService.generatePreview(
        this.buildRequest(this.caption.trim()),
        (i) => {
          if (run === this.runId) this.currentStage.set(i);
        },
      );
      if (run !== this.runId) return;
      this.preview.set(result);
      this.ideaAtPreview = this.title.trim();
      this.finalCaption = result.caption;
      this.toast.success(`Your ${this.info.label.toLowerCase()} is ready to review`);
      this.step.set('preview');
    } catch {
      if (run !== this.runId) return;
      this.limits.refundCreations();
      this.errorMessage.set(
        `We could not create your ${this.info.label.toLowerCase()}. Please try again.`,
      );
      this.step.set('form');
    }
  }

  async cancelGeneration() {
    const run = this.runId;
    const ok = await this.dialog.ask({
      title: 'Cancel this creation?',
      message: 'It has already started, so it still counts as 1 creation.',
      confirmText: 'Cancel creation',
      cancelText: 'Keep waiting',
      danger: true,
    });
    if (!ok || run !== this.runId || this.step() !== 'generating') return;
    this.runId++;
    this.step.set('form');
    this.toast.info('Creation cancelled');
  }

  async approve() {
    const request = this.buildRequest(this.finalCaption.trim());
    this.errorMessage.set('');
    if (this.isPast) {
      this.toast.error('That date and time has passed. Choose a later one.');
      return;
    }
    const alreadyScheduled = this.postsService
      .posts()
      .some((p) => p.id === this.editingId && p.status === 'Scheduled');
    if (
      request.publishMode === 'schedule' &&
      !alreadyScheduled &&
      this.limits.scheduledLeft() < 1
    ) {
      this.toast.error(
        'You have reached the scheduled posts limit for your plan. Upgrade to schedule more.',
      );
      return;
    }
    const label = this.info.label.toLowerCase();
    const now = request.publishMode === 'now';
    const confirmed = await this.dialog.ask({
      title: now ? `Publish this ${label} now?` : `Schedule this ${label}?`,
      message: now
        ? `It will go live on ${this.platformList()} right away.`
        : `It will go out on ${this.scheduleDate} at ${this.scheduleTime} (${this.timezone}) on ${this.platformList()}. You can cancel the schedule later in Posts.`,
      confirmText: now ? 'Publish now' : 'Schedule',
      cancelText: 'Not yet',
    });
    if (!confirmed) return;
    this.stages.set(this.postsService.publishStagesFor(request.publishMode));
    this.currentStage.set(0);
    this.step.set('publishing');

    try {
      await this.postsService.publish(request, (i) => this.currentStage.set(i), this.saveOptions());
      this.outcome.set(request.publishMode === 'now' ? 'sent' : 'scheduled');
      this.toast.success(
        now ? `Your ${label} was sent to ${this.platformList()}` : `Your ${label} was scheduled`,
      );
      this.step.set('done');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'We could not send your post. Please try again.',
      );
      this.step.set('preview');
    }
  }

  async saveDraft() {
    try {
      await this.postsService.saveDraft(
        this.buildRequest(this.finalCaption.trim()),
        this.saveOptions(),
      );
      this.outcome.set('draft');
      this.toast.success('Draft saved');
      this.step.set('done');
    } catch (error) {
      this.toast.error(
        error instanceof Error ? error.message : 'We could not save your draft. Please try again.',
      );
    }
  }

  editDetails() {
    this.caption = this.finalCaption;
    this.errorMessage.set('');
    this.step.set('form');
  }

  get canKeepResult() {
    return (
      this.preview() !== null &&
      this.preview()?.contentType === this.contentType &&
      this.title.trim() === this.ideaAtPreview
    );
  }

  keepResult() {
    if (!this.isValid || !this.canKeepResult) return;
    const typed = this.caption.trim();
    if (typed) this.finalCaption = typed;
    this.errorMessage.set('');
    this.step.set('preview');
  }

  async discard() {
    const message = this.editing
      ? 'Leave without saving? The saved post stays as it was.'
      : `Discard this ${this.info.label.toLowerCase()}? It will not be saved or published.`;
    const ok = await this.dialog.ask({
      title: this.editing
        ? 'Leave without saving?'
        : `Discard this ${this.info.label.toLowerCase()}?`,
      message,
      confirmText: this.editing ? 'Leave' : 'Discard',
      cancelText: 'Keep working',
      danger: true,
    });
    if (!ok) return;

    const wasEditing = this.editing;
    this.createAnother();
    this.toast.info('Discarded');
    if (wasEditing) this.router.navigate(['/app/posts']);
  }

  createAnother() {
    this.runId++;
    this.editingId = null;
    this.contentType = 'video';
    this.title = '';
    this.caption = '';
    this.finalCaption = '';
    this.publishMode = 'now';
    this.scheduleDate = '';
    this.scheduleTime = '';
    this.platforms.forEach((p) => (p.selected = false));
    this.preview.set(null);
    this.ideaAtPreview = '';
    this.errorMessage.set('');
    this.step.set('form');
  }

  badge(i: number) {
    if (i < this.currentStage()) return 'bg-emerald-600 text-white';
    if (i === this.currentStage()) return 'bg-amber-100 text-amber-700';
    return 'bg-slate-100 text-slate-400';
  }
  ngOnDestroy() {
    const hasWork = this.title.trim() !== '' || this.caption.trim() !== '';
    const canKeep = this.step() === 'form' || this.step() === 'preview';

    if (!this.auth.user() || !hasWork || !canKeep) {
      this.drafts.snapshot = null;
      return;
    }

    this.drafts.snapshot = {
      title: this.title,
      caption: this.caption,
      finalCaption: this.finalCaption,
      publishMode: this.publishMode,
      scheduleDate: this.scheduleDate,
      scheduleTime: this.scheduleTime,
      timezone: this.timezone,
      contentType: this.contentType,
      selected: this.platforms.filter((p) => p.selected).map((p) => p.name),
      step: this.step() === 'preview' ? 'preview' : 'form',
      preview: this.preview(),
      ideaAtPreview: this.ideaAtPreview,
      editingId: this.editingId,
    };
  }

  private restoreWork() {
    const saved = this.drafts.snapshot;
    if (!saved) return;

    this.title = saved.title;
    this.caption = saved.caption;
    this.finalCaption = saved.finalCaption;
    this.publishMode = saved.publishMode;
    this.scheduleDate = saved.scheduleDate;
    this.scheduleTime = saved.scheduleTime;
    this.timezone = saved.timezone;
    this.contentType = saved.contentType;
    this.platforms.forEach((p) => (p.selected = saved.selected.includes(p.name)));
    this.preview.set(saved.preview);
    this.ideaAtPreview = saved.ideaAtPreview;
    this.editingId = saved.editingId;
    this.step.set(saved.step);
    this.drafts.snapshot = null;
    this.toast.info('Your unfinished post was kept');
  }

  private loadEdit(edit: PendingEdit) {
    const { request } = edit;
    const [date = '', time = ''] = (request.scheduledAt ?? '').split('T');

    this.contentType = request.contentType;
    this.title = request.title;
    this.caption = request.caption;
    this.finalCaption = request.caption;
    this.publishMode = request.publishMode;
    this.scheduleDate = date;
    this.scheduleTime = time;
    this.timezone = request.timezone;
    this.platforms.forEach((p) => (p.selected = request.platforms.includes(p.name)));
    this.editingId = edit.replaceId;
    this.ideaAtPreview = request.title;
    this.step.set(edit.startAt);
  }

  private nowInZone() {
    return new Date()
      .toLocaleString('sv-SE', { timeZone: this.timezone })
      .replace(' ', 'T')
      .slice(0, 16);
  }

  private platformList() {
    return new Intl.ListFormat('en').format(this.selectedPlatforms);
  }

  private saveOptions() {
    return { replaceId: this.editingId, mediaUrl: this.preview()?.mediaUrl ?? null };
  }

  private buildRequest(caption: string): PostRequest {
    return {
      title: this.title.trim(),
      caption,
      platforms: this.selectedPlatforms,
      contentType: this.contentType,
      publishMode: this.publishMode,
      scheduledAt:
        this.publishMode === 'schedule' ? `${this.scheduleDate}T${this.scheduleTime}` : null,
      timezone: this.timezone,
    };
  }
}
