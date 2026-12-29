import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PostFilter, PostRecord, PostStatus, PostsService } from '../../services/posts.service';
import { PlatformIcon } from '../../shared/platform-icon';
import { Icon } from '../../shared/icon';
import { contentInfo } from '../../shared/content-types';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-posts',
  imports: [RouterLink, PlatformIcon, Icon],
  templateUrl: './posts.html',
})
export class Posts {
  private postsService = inject(PostsService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private dialog = inject(ConfirmService);

  readonly filters: PostFilter[] = [
    'All',
    'Draft',
    'Scheduled',
    'Processing',
    'Published',
    'Failed',
  ];
  activeFilter = signal<PostFilter>('All');
  query = signal('');
  loading = this.postsService.loading;
  hasMore = this.postsService.hasMore;
  failed = this.postsService.failed;

  shownPosts = computed(() => {
    const list = this.postsService.posts();
    return list;
  });

  readonly info = contentInfo;

  statusStyle: Record<PostStatus, string> = {
    Draft: 'bg-slate-100 text-slate-700',
    Scheduled: 'bg-sky-100 text-sky-800',
    Processing: 'bg-amber-100 text-amber-800',
    Published: 'bg-emerald-100 text-emerald-800',
    Failed: 'bg-red-100 text-red-700',
  };

  constructor() {
    this.postsService.clearSearch();
    void this.postsService.refresh();
  }

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  onSearch(text: string) {
    this.query.set(text);
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => void this.postsService.search(text), 300);
  }

  select(filter: PostFilter) {
    this.activeFilter.set(filter);
    void this.postsService.load(filter);
  }

  loadMore() {
    void this.postsService.load(this.activeFilter(), true);
  }

  retryLoad() {
    void this.postsService.load(this.activeFilter());
  }

  count(filter: PostFilter) {
    return filter === 'All' ? this.postsService.total() : this.postsService.counts()[filter];
  }

  edit(post: PostRecord) {
    if (this.postsService.startEdit(post.id)) {
      this.router.navigate(['/app/create']);
    }
  }

  duplicate(post: PostRecord) {
    if (this.postsService.startEdit(post.id, true)) {
      this.router.navigate(['/app/create']);
    }
  }

  async remove(post: PostRecord) {
    const note =
      post.status === 'Published' ? ' Posts already published stay on the platform.' : '';
    const ok = await this.dialog.ask({
      title: 'Delete post?',
      message: `"${post.title}" will be removed from AutoSocial AI. This cannot be undone.${note}`,
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    await this.run(() => this.postsService.deletePost(post.id), 'Post deleted');
  }

  async cancelSchedule(post: PostRecord) {
    const ok = await this.dialog.ask({
      title: 'Cancel schedule?',
      message: 'The post will be kept as a draft and will not be published.',
      confirmText: 'Cancel schedule',
      cancelText: 'Keep schedule',
    });
    if (!ok) return;
    await this.run(
      () => this.postsService.cancelSchedule(post.id),
      'Schedule cancelled. The post was kept as a draft.',
    );
  }

  async retry(post: PostRecord) {
    await this.run(() => this.postsService.retry(post.id), 'Retrying your post');
  }

  private async run(action: () => Promise<void>, success: string) {
    try {
      await action();
      this.toast.success(success);
    } catch (error) {
      this.toast.error(
        error instanceof Error ? error.message : 'Something went wrong. Please try again.',
      );
    }
  }
}
