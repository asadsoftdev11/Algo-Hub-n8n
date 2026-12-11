import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { SupportService } from '../../services/support.service';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-contact',
  imports: [FormsModule, RouterLink],
  templateUrl: './contact.html',
})
export class Contact {
  private route = inject(ActivatedRoute);
  private auth = inject(AuthService);
  private support = inject(SupportService);
  private toast = inject(ToastService);

  readonly embedded = this.route.snapshot.data['embedded'] === true;
  readonly contactEmail = 'support@algohub.com';
  readonly topics = [
    'General question',
    'Billing and plans',
    'Technical problem',
    'Account and data',
  ];

  name = this.auth.user()?.name ?? '';
  email = this.auth.user()?.email ?? '';
  topic = this.topics[0];
  message = '';

  sending = signal(false);
  sent = signal(false);
  errorMessage = signal('');

  faqs = [
    {
      question: 'What can I create?',
      answer:
        'Short AI videos, image posts such as quote cards, and readable text posts such as tips. You choose the type for each post and review it before anything is published.',
    },
    {
      question: 'What counts as a creation?',
      answer:
        'Each video, image post, or text post you create counts as one creation. Creating a new version counts again. Your dashboard shows how many you have left this month.',
    },
    {
      question: 'Which platforms can I publish to?',
      answer:
        'TikTok, LinkedIn, Facebook, Instagram, YouTube (Shorts), and X. You connect each one from the Accounts page. Videos can go to all six, image posts to Instagram, Facebook, LinkedIn, and X, and text posts to Facebook, LinkedIn, and X.',
    },
    {
      question: 'Do you store my social media password?',
      answer: 'No. You sign in on each platform’s own page, so we never see your password.',
    },
    {
      question: 'What does the free trial include?',
      answer:
        'The trial lets you watch the demo and see the plans. Creating, scheduling, and publishing posts needs a subscription.',
    },
    {
      question: 'Why did my post fail?',
      answer:
        'The most common reason is an expired connection. Reconnect the account on the Accounts page, then press Retry on the Posts page.',
    },
    {
      question: 'Can I change my plan later?',
      answer: 'Yes. Open Plans in the menu and choose a different plan.',
    },
  ];

  async submit() {
    this.errorMessage.set('');
    this.sending.set(true);
    try {
      await this.support.sendMessage({
        name: this.name.trim(),
        email: this.email.trim(),
        topic: this.topic,
        message: this.message.trim(),
      });
      this.sent.set(true);
      this.toast.success('Message sent. We will reply by email.');
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error
          ? error.message
          : 'We could not send your message. Please try again, or email us directly.',
      );
    } finally {
      this.sending.set(false);
    }
  }

  sendAnother() {
    this.message = '';
    this.sent.set(false);
  }
}
