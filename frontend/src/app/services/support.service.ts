import { Injectable } from '@angular/core';
import { functionMessage } from '../core/function-error';
import { supabase } from '../core/supabase';

export interface SupportMessage {
  name: string;
  email: string;
  topic: string;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class SupportService {
  async sendMessage(message: SupportMessage): Promise<void> {
    const { error } = await supabase.functions.invoke('contact', { body: message });
    if (error) {
      throw new Error(
        await functionMessage(
          error,
          'We could not send your message. Please try again, or email us directly.',
        ),
      );
    }
  }
}
