import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckinSection, journalApi, JournalStyle, maternalApi, PregnancySetupInput, Readiness } from '../api/maternal';
import { queryClient } from '../lib/queryClient';
import { useAuth } from './useAuth';
import type { User } from '../context/AuthContext';

export const maternalKeys = {
  pregnancy: ['maternal', 'pregnancy'] as const,
  postpartum: ['maternal', 'postpartum'] as const,
  readiness: ['maternal', 'readiness'] as const,
  hospitals: ['maternal', 'hospitals'] as const,
  hospitalSearch: (lat: number, lng: number, q: string) => ['maternal', 'hospital-search', lat, lng, q] as const,
  journal: (q: string, sort: string) => ['journal', 'list', q, sort] as const,
  entry: (id: number) => ['journal', 'entry', id] as const,
};

/** A stage change (set-up, birth, undo) reshapes almost every screen: refresh the user and stage-bound data. */
function useStageChanged() {
  const { updateUser } = useAuth();
  return (user: User) => {
    updateUser(user);
    queryClient.invalidateQueries({ queryKey: ['maternal'] });
    queryClient.invalidateQueries({ queryKey: ['care'] });
  };
}

export const usePregnancy = (enabled = true) =>
  useQuery({ queryKey: maternalKeys.pregnancy, queryFn: maternalApi.pregnancy, enabled });

export function useSetupPregnancy() {
  const changed = useStageChanged();
  return useMutation({
    mutationFn: (input: PregnancySetupInput) => maternalApi.setupPregnancy(input),
    onSuccess: ({ user, pregnancy }) => {
      queryClient.setQueryData(maternalKeys.pregnancy, pregnancy);
      changed(user);
    },
  });
}

export function useRecordBirth() {
  const changed = useStageChanged();
  return useMutation({
    mutationFn: maternalApi.recordBirth,
    onSuccess: ({ user }) => changed(user),
  });
}

export function useUndoBirth() {
  const changed = useStageChanged();
  return useMutation({ mutationFn: maternalApi.undoBirth, onSuccess: ({ user }) => changed(user) });
}

export const useReportConcern = () => useMutation({ mutationFn: maternalApi.reportConcern });

export const useReadiness = () => useQuery({ queryKey: maternalKeys.readiness, queryFn: maternalApi.readiness });
export const useSaveReadiness = () =>
  useMutation({
    mutationFn: (a: Readiness['answers'] & { done?: boolean }) => maternalApi.saveReadiness(a),
    onSuccess: (r) => queryClient.setQueryData(maternalKeys.readiness, r),
  });

/** 4xx answers (409: not postpartum yet) are final; retrying them only delays the redirect. */
const retryUnlessClientError = (n: number, e: any) => !(e?.response?.status >= 400 && e?.response?.status < 500) && n < 1;

export const usePostpartum = (enabled = true) =>
  useQuery({ queryKey: maternalKeys.postpartum, queryFn: maternalApi.postpartum, enabled, retry: retryUnlessClientError });
export const useSaveCheckin = () =>
  useMutation({
    mutationFn: ({ section, answers }: { section: CheckinSection; answers: Record<string, unknown> }) =>
      maternalApi.saveCheckin(section, answers),
    onSuccess: (r) => queryClient.setQueryData(maternalKeys.postpartum, r.summary),
  });

export const useHospitals = (enabled = true) => useQuery({ queryKey: maternalKeys.hospitals, queryFn: maternalApi.hospitals, enabled });
export const useHospitalSearch = (pos: { lat: number; lng: number } | null, q: string) =>
  useQuery({
    queryKey: maternalKeys.hospitalSearch(pos?.lat ?? 0, pos?.lng ?? 0, q),
    queryFn: () => maternalApi.searchHospitals(pos!.lat, pos!.lng, q),
    enabled: !!pos && (q.length === 0 || q.length >= 3),
    staleTime: 5 * 60_000,
  });
const hospitalsSaved = (r: { hospitals: unknown }) => queryClient.setQueryData(maternalKeys.hospitals, r);
export const useAddHospital = () => useMutation({ mutationFn: maternalApi.addHospital, onSuccess: hospitalsSaved });
export const useMakePrimaryHospital = () => useMutation({ mutationFn: maternalApi.makePrimary, onSuccess: hospitalsSaved });
export const useRemoveHospital = () => useMutation({ mutationFn: maternalApi.removeHospital, onSuccess: hospitalsSaved });

export const useJournal = (q = '', sort: 'newest' | 'oldest' = 'newest') =>
  useQuery({ queryKey: maternalKeys.journal(q, sort), queryFn: () => journalApi.list({ q, sort }) });
export const useJournalEntry = (id: number | null) =>
  useQuery({ queryKey: maternalKeys.entry(id ?? 0), queryFn: () => journalApi.get(id!), enabled: !!id });

const journalChanged = () => queryClient.invalidateQueries({ queryKey: ['journal', 'list'] });
export const useSaveJournalEntry = () =>
  useMutation({
    mutationFn: ({ id, ...input }: { id?: number; title: string; body: string; style: JournalStyle }) =>
      id ? journalApi.update(id, input) : journalApi.create(input),
    onSuccess: (entry) => {
      queryClient.setQueryData(maternalKeys.entry(entry.id), entry);
      journalChanged();
    },
  });
export const useDeleteJournalEntry = () =>
  useMutation({
    mutationFn: (id: number) => journalApi.remove(id),
    onSuccess: (_r, id) => {
      queryClient.removeQueries({ queryKey: maternalKeys.entry(id) });
      journalChanged();
    },
  });
