import { authMessage } from '../../core/auth-error';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PasswordField } from '../../shared/password-field';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { ConfirmService } from '../../services/confirm.service';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, RouterLink, PasswordField],
  templateUrl: './settings.html',
})
export class Settings {
  auth = inject(AuthService);
  private toast = inject(ToastService);
  private dialog = inject(ConfirmService);
  private router = inject(Router);

  readonly timezones = Intl.supportedValuesOf('timeZone');

  name = this.auth.user()?.name ?? '';
  company = this.auth.user()?.company ?? '';
  timezone = this.auth.user()?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  avatar = this.auth.user()?.avatar ?? '';
  photoError = signal('');

  newEmail = '';
  emailPassword = '';

  currentPassword = '';
  newPassword = '';
  confirmPassword = '';

  profileSaved = signal(false);
  emailChanged = signal(false);
  emailError = signal('');
  passwordChanged = signal(false);
  passwordError = signal('');
  deleteOpen = signal(false);
  deleting = signal(false);
  deleteError = signal('');
  deletePassword = '';
  deleteConfirm = '';

  get planLabel() {
    const plan = this.auth.user()?.plan ?? 'trial';
    return plan === 'trial' ? 'Free trial' : `${plan[0].toUpperCase()}${plan.slice(1)} plan`;
  }

  get canDelete() {
    return this.deletePassword !== '' && this.deleteConfirm === 'DELETE' && !this.deleting();
  }

  get canChangeEmail() {
    return this.newEmail.includes('@') && this.emailPassword !== '';
  }

  get passwordMismatch() {
    return this.confirmPassword !== '' && this.newPassword !== this.confirmPassword;
  }

  get canChangePassword() {
    return (
      this.currentPassword !== '' &&
      this.newPassword.length >= 8 &&
      this.confirmPassword !== '' &&
      !this.passwordMismatch
    );
  }

  onPhotoSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.photoError.set('');
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
      this.photoError.set('Please choose an image smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const crop = Math.min(image.width, image.height);
        const sx = (image.width - crop) / 2;
        const sy = (image.height - crop) / 2;
        canvas.getContext('2d')?.drawImage(image, sx, sy, crop, crop, 0, 0, size, size);
        this.avatar = canvas.toDataURL('image/jpeg', 0.85);
        this.profileSaved.set(false);
      };
      image.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  }

  removePhoto() {
    this.avatar = '';
    this.profileSaved.set(false);
  }

  async saveProfile() {
    await this.auth.updateProfile({
      name: this.name.trim(),
      company: this.company.trim(),
      avatar: this.avatar,
      timezone: this.timezone,
    });
    this.profileSaved.set(true);
    this.toast.success('Profile saved');
  }

  async changeEmail() {
    this.emailError.set('');
    this.emailChanged.set(false);
    try {
      await this.auth.changeEmail(this.newEmail, this.emailPassword);
      this.newEmail = '';
      this.emailPassword = '';
      this.emailChanged.set(true);
      this.toast.success('Confirmation sent. Check your old and new email.');
    } catch (error) {
      this.emailError.set(
        authMessage(
          error,
          'We could not change your email. Make sure the new address is not already in use.',
        ),
      );
    }
  }

  async changePassword() {
    this.passwordError.set('');
    this.passwordChanged.set(false);
    try {
      await this.auth.changePassword(this.currentPassword, this.newPassword);
      this.currentPassword = '';
      this.newPassword = '';
      this.confirmPassword = '';
      this.passwordChanged.set(true);
      this.toast.success('Password updated');
    } catch (error) {
      this.passwordError.set(
        authMessage(error, 'We could not change your password. Please try again.'),
      );
    }
  }

  async cancelPlan() {
    const ok = await this.dialog.ask({
      title: 'Cancel your plan?',
      message: 'You will go back to the free trial and lose access to publishing.',
      confirmText: 'Cancel plan',
      cancelText: 'Keep my plan',
      danger: true,
    });
    if (!ok) return;
    this.toast.info('Plan changes open soon. Please contact support to cancel.');
  }

  openDeletion() {
    this.deleteError.set('');
    this.deleteOpen.set(true);
  }

  closeDeletion() {
    this.deletePassword = '';
    this.deleteConfirm = '';
    this.deleteError.set('');
    this.deleteOpen.set(false);
  }

  async deleteAccount() {
    if (!this.canDelete) return;
    const ok = await this.dialog.ask({
      title: 'Delete your account and data?',
      message:
        'Your posts, connected accounts and settings will be removed. This cannot be undone.',
      confirmText: 'Delete everything',
      cancelText: 'Keep my account',
      danger: true,
    });
    if (!ok) return;
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      await this.auth.deleteAccount(this.deletePassword);
      this.toast.success('Your account was deleted.');
      await this.router.navigate(['/']);
    } catch (error) {
      this.deleteError.set(
        authMessage(
          error,
          error instanceof Error ? error.message : 'We could not delete your account.',
        ),
      );
    } finally {
      this.deleting.set(false);
    }
  }
}
