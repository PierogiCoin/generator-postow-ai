import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useUIStore } from '../stores/uiStore';
import { estimateGenerationCredits } from '@/config/creditCosts';
import { videoCapForUser } from '@/config/subscriptionPlans';
import { NotificationType, FormData, GenerationType, UserPlan } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface UseUsageLimiterProps {
  credits: number;
  addToast: (message: string, type: NotificationType, duration?: number) => void;
}

export const useUsageLimiter = ({ credits, addToast }: UseUsageLimiterProps) => {
  const { t } = useTranslation();
  const uiActions = useUIStore.getState();
  const { user } = useAuth();

  const canGenerate = useCallback(
    (formData: FormData): boolean => {
      if (formData.generationType === GenerationType.Video) {
        const cap = videoCapForUser(
          user?.plan ?? UserPlan.Free,
          user?.dealSource,
          user?.dealTier
        );
        if (cap <= 0) {
          addToast(
            t('errors.video_not_in_plan', {
              defaultValue: 'Wideo AI nie jest dostępne w Twoim planie. Ulepsz plan, żeby odblokować.',
            }),
            NotificationType.Error
          );
          uiActions.setIsPricingModalOpen(true);
          return false;
        }
      }

      const cost = estimateGenerationCredits(formData);

      if (credits >= cost) {
        return true;
      }

      const message = t('errors.insufficient_credits', {
        cost,
        credits,
        defaultValue: `Potrzebujesz ${cost} kredytów (masz ${credits}). Ulepsz plan lub dokup pakiet.`,
      });

      addToast(message, NotificationType.Error);
      uiActions.setIsPricingModalOpen(true);
      return false;
    },
    [credits, addToast, t, uiActions, user?.plan, user?.dealSource, user?.dealTier]
  );

  return {
    canGenerate,
    estimateCost: estimateGenerationCredits,
  };
};
