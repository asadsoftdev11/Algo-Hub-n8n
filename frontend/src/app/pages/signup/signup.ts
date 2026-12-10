import { authMessage } from '../../core/auth-error';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PasswordField } from '../../shared/password-field';
import { AuthService } from '../../services/auth.service';
import { AuthPanel } from '../../shared/auth-panel';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-signup',
  imports: [FormsModule, RouterLink, AuthPanel, PasswordField],
  templateUrl: './signup.html',
})
export class Signup {
  private router = inject(Router);
  private auth = inject(AuthService);
  private toast = inject(ToastService);

  fullName = '';
  company = '';
  email = '';
  password = '';
  confirm = '';
  agree = false;
  errorMessage = signal('');

  get mismatch() {
    return this.confirm !== '' && this.password !== this.confirm;
  }

  busy = signal(false);

  async submit() {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorMessage.set('');
    try {
      await this.auth.signUp(
        this.fullName.trim(),
        this.email.trim(),
        this.password,
        this.company.trim(),
      );
      this.toast.success('Account created. Check your email to verify it.');
      await this.router.navigate(['/verify-email']);
    } catch (error) {
      this.errorMessage.set(
        authMessage(error, 'We could not create your account. Please try again.'),
      );
    } finally {
      this.busy.set(false);
    }
  }
}
