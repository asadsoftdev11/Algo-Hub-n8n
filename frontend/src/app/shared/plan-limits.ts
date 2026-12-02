import { Plan } from '../services/auth.service';

export interface PlanLimit {
  creations: number;
  scheduled: number;
  accounts: number;
}

export const PLAN_LIMITS: Record<Plan, PlanLimit> = {
  trial: { creations: 0, scheduled: 0, accounts: 0 },
  starter: { creations: 10, scheduled: 5, accounts: 1 },
  creator: { creations: 40, scheduled: 20, accounts: 3 },
  business: { creations: 150, scheduled: 100, accounts: 10 },
};