import { Component, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { Reveal } from '../../shared/reveal.directive';
import { PlatformIcon } from '../../shared/platform-icon';
import { MiniCalendar } from '../../shared/mini-calendar';
import { Icon } from '../../shared/icon';
import { CONTENT_TYPES } from '../../shared/content-types';
import { PLAN_LIMITS } from '../../shared/plan-limits';

@Component({
  selector: 'app-home',
  imports: [RouterLink, Reveal, PlatformIcon, MiniCalendar, Icon],
  templateUrl: './home.html',
})
export class Home {
  platforms = [
    { name: 'TikTok', url: 'https://www.tiktok.com', color: 'bg-slate-900' },
    { name: 'LinkedIn', url: 'https://www.linkedin.com', color: 'bg-sky-700' },
    { name: 'Facebook', url: 'https://www.facebook.com', color: 'bg-blue-600' },
    { name: 'Instagram', url: 'https://www.instagram.com', color: 'bg-pink-500' },
    { name: 'YouTube', url: 'https://www.youtube.com', color: 'bg-red-600' },
    { name: 'X', url: 'https://x.com', color: 'bg-slate-900' },
  ];

  progress = [
    { label: 'Content written', icon: '✓', badge: 'bg-emerald-600 text-white' },
    { label: 'Post created', icon: '✓', badge: 'bg-emerald-600 text-white' },
    {
      label: 'Waiting for your approval',
      icon: '…',
      badge: 'bg-amber-100 text-amber-700 motion-safe:animate-pulse',
    },
  ];

  steps = [
    { title: 'Type one idea', text: 'Write a topic or title in one simple box.' },
    {
      title: 'AI writes the content',
      text: 'Your idea is turned into a ready-to-use script or post text.',
    },
    {
      title: 'Your post is created',
      text: 'A video, an image, or a text post is made, as you choose.',
    },
    {
      title: 'Published on schedule',
      text: 'Your post goes live on the platforms you pick, at the time you choose.',
    },
  ];

  featureImages = ['images/prism.webp', 'images/review.webp', 'images/pipeline.webp'];

  features = [
    {
      title: 'Less manual work',
      text: 'No separate writing, downloading, and uploading. One idea starts the whole process.',
    },
    { title: 'Stay consistent', text: 'Keep posting every day without spending hours on it.' },
    {
      title: 'Made for everyone',
      text: 'Built for businesses, creators, agencies, and personal brands.',
    },
  ];

  plans = [
    {
      name: 'Starter',
      price: '$9',
      popular: false,
      icon: 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z',
      tint: 'bg-sky-100 text-sky-700',
      surface: 'from-amber-100 via-amber-50 to-white',
      features: [
        'Video, image, and text posts',
        `${PLAN_LIMITS.starter.accounts} connected account`,
        `${PLAN_LIMITS.starter.creations} creations per month, ${PLAN_LIMITS.starter.scheduled} scheduled at a time`,
        'Email support',
      ],
    },
    {
      name: 'Creator',
      price: '$19',
      popular: true,
      icon: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z',
      tint: 'bg-emerald-100 text-emerald-700',
      surface: 'from-emerald-100 via-emerald-50 to-lime-50',
      features: [
        'Video, image, and text posts',
        `${PLAN_LIMITS.creator.accounts} connected accounts`,
        `${PLAN_LIMITS.creator.creations} creations per month, ${PLAN_LIMITS.creator.scheduled} scheduled at a time`,
        'Email support',
      ],
    },
    {
      name: 'Business',
      price: '$49',
      popular: false,
      icon: 'M20 7H4a2 2 0 00-2 2v10a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2zM16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16',
      tint: 'bg-violet-100 text-violet-700',
      surface: 'from-sky-100 via-sky-50 to-blue-100',
      features: [
        'Video, image, and text posts',
        `${PLAN_LIMITS.business.accounts} connected accounts`,
        'Bulk scheduling from spreadsheets',
        `${PLAN_LIMITS.business.creations} creations per month, ${PLAN_LIMITS.business.scheduled} scheduled at a time`,
        'Priority support',
      ],
    },
  ];
  marquee = Array.from({ length: 8 }, () => this.platforms).flat();
  menuOpen = signal(false);
  contentTypes = CONTENT_TYPES;
  auth = inject(AuthService);
  calendarMarks = [2, 4, 8, 11, 15].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  bulkRows = [
    {
      topic: '5 daily habits for a productive morning',
      when: 'Mon, 10:30',
      platforms: 'TikTok, Instagram',
    },
    {
      topic: 'Three tips for better customer service',
      when: 'Tue, 14:00',
      platforms: 'LinkedIn, Facebook',
    },
    { topic: 'How to start a small online business', when: 'Thu, 09:00', platforms: 'Facebook' },
  ];
  scrolled = signal(false);

  @HostListener('window:scroll')
  onScroll() {
    this.scrolled.set(window.scrollY > 24);
  }
}
