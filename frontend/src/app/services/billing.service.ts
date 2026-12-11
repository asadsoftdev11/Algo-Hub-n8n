import { Injectable } from '@angular/core';
import { PaidPlan } from './auth.service';

export interface CheckoutResult {
  url: string;
}

@Injectable({ providedIn: 'root' })
export class BillingService {
  async startCheckout(_plan: PaidPlan): Promise<CheckoutResult> {
    throw new Error('Online payments open soon. Contact us and we will activate your plan.');
  }
}
