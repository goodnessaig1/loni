import { useMutation, useQuery } from '@tanstack/react-query';
import { partnerApi, type PartnerPrefs } from '../api/partner';
import { queryClient } from '../lib/queryClient';
import { useAuth } from './useAuth';

/** Query keys of everything a support partner sees (lib/partnerEvents.ts refreshes them on live events). */
export const partnerKeys = {
  dashboard: ['partner', 'dashboard'] as const,
  connection: ['partner', 'connection'] as const,
  updates: ['partner', 'updates'] as const,
  settings: ['partner', 'settings'] as const,
  support: ['partner', 'support'] as const,
};

const usePartnerEnabled = () => useAuth().user?.user_type === 'partner';

/**
 * Live-updated over the WebSocket / push (lib/partnerEvents.ts). The interval is only a safety net for
 * a dropped socket.
 */
export const usePartnerDashboard = () =>
  useQuery({
    queryKey: partnerKeys.dashboard,
    queryFn: partnerApi.getDashboard,
    enabled: usePartnerEnabled(),
    refetchInterval: 5 * 60_000,
  });

export const usePartnerConnection = () =>
  useQuery({
    queryKey: partnerKeys.connection,
    queryFn: partnerApi.getConnection,
    enabled: usePartnerEnabled(),
  });

export const usePartnerUpdates = () =>
  useQuery({
    queryKey: partnerKeys.updates,
    queryFn: partnerApi.getUpdates,
    enabled: usePartnerEnabled(),
  });

export const usePartnerSettings = () =>
  useQuery({
    queryKey: partnerKeys.settings,
    queryFn: partnerApi.getSettings,
    enabled: usePartnerEnabled(),
  });

export const useUpdatePartnerSetting = () =>
  useMutation({
    mutationFn: (prefs: PartnerPrefs) => partnerApi.updateSettings(prefs),
    // Flip the switch straight away; put it back if the server refuses.
    onMutate: async (prefs) => {
      await queryClient.cancelQueries({ queryKey: partnerKeys.settings });
      const previous = queryClient.getQueryData<PartnerPrefs>(partnerKeys.settings);
      queryClient.setQueryData<PartnerPrefs>(partnerKeys.settings, (p) => ({ ...(p ?? {}), ...prefs }));
      return { previous };
    },
    onError: (_e, _prefs, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(partnerKeys.settings, ctx.previous);
    },
    onSuccess: (prefs) => queryClient.setQueryData(partnerKeys.settings, prefs),
  });

export const usePartnerSupportInfo = () =>
  useQuery({
    queryKey: partnerKeys.support,
    queryFn: partnerApi.supportInfo,
    staleTime: 60 * 60_000,
  });
