import { apiClient } from './client';
import type { User } from '../context/AuthContext';

export type SetupMethod = 'single' | 'range' | 'weeks' | 'lmp';

export interface PregnancySummary {
  status: string | null;
  setup_complete: boolean;
  method: SetupMethod | 'legacy' | null;
  edd: string | null;
  edd_latest: string | null;
  week?: number;
  day?: number;
  trimester?: 1 | 2 | 3;
  completed_weeks?: number;
  remaining_weeks?: number;
  days_to_due?: number;
  progress_pct?: number;
  fetal?: { length_cm: number | null; weight_g: number | null; size: string };
  readiness_due?: boolean;
}

export interface PregnancySetupInput {
  method: SetupMethod;
  edd?: string;
  edd_latest?: string;
  weeks?: number;
  lmp?: string;
}

export type CheckinSection = 'physical' | 'baby' | 'wellbeing' | 'routine';
export type Level = 'ok' | 'attention' | 'danger';

export interface PostpartumSummary {
  birth_date: string;
  day: number;
  weeks: number;
  recovery_day: number;
  recovery_total: number;
  progress_pct: number;
  recovery_stage: 'early' | 'active' | 'extended';
  period_week: number;
  next_checkin_week: number | null;
  next_checkin_date: string | null;
  sections: { key: CheckinSection; title: string; subtitle: string; done: boolean; level: Level | null }[];
  completed: number;
  total: number;
  level: Level;
  flags: string[];
}

export interface Readiness {
  answers: { antenatal_visit?: 'later' | 'done'; delivery_place?: string; transport_plan?: 'yes' | 'thinking' };
  completed: boolean;
  completed_at: string | null;
}

export interface SavedHospital {
  id: number;
  name: string;
  address: string | null;
  place_id: string | null;
  lat: number | null;
  lng: number | null;
  is_primary: boolean;
}

export interface HospitalResult {
  name: string;
  address: string | null;
  place_id: string | null;
  lat: number;
  lng: number;
  distance_meters: number | null;
}

export interface JournalStyle {
  color: 'default' | 'white' | 'blue' | 'teal' | 'yellow' | 'orange';
  font: 'Nunito' | 'System' | 'Serif';
  weight: 'Regular' | 'Medium' | 'Bold';
  size: number;
  align: 'left' | 'center' | 'right' | 'justify';
}

export interface JournalSummary {
  id: number;
  title: string;
  preview: string;
  created_at: string;
  updated_at: string;
}

export interface JournalEntry extends JournalSummary {
  body: string;
  style: JournalStyle;
}

/** The phone's own calendar day, so "today" matches what she sees, not UTC. */
export const localToday = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export type BirthInput = ({ born_at: string } | { hours_ago: number }) & { utc_offset_minutes?: number };

const data = <T,>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const maternalApi = {
  pregnancy: () => data<PregnancySummary>(apiClient.get('/maternal/pregnancy', { params: { today: localToday() } })),
  setupPregnancy: (input: PregnancySetupInput) =>
    data<{ pregnancy: PregnancySummary; user: User }>(apiClient.put('/maternal/pregnancy', { ...input, today: localToday() })),

  /** utc_offset_minutes: her phone's UTC offset at the birth moment (UTC+1 = 60), so the birthday is her local date. */
  recordBirth: (input: BirthInput) => data<{ user: User }>(apiClient.post('/maternal/birth', input)),
  undoBirth: () => data<{ user: User }>(apiClient.post('/maternal/birth/undo', null, { params: { today: localToday() } })),

  reportConcern: (text: string) =>
    data<{ id: number; level: 'support' | 'danger'; signals: string[] }>(apiClient.post('/maternal/concerns', { text })),

  readiness: () => data<Readiness>(apiClient.get('/maternal/readiness')),
  saveReadiness: (answers: Readiness['answers'] & { done?: boolean }) => data<Readiness>(apiClient.put('/maternal/readiness', answers)),

  postpartum: () => data<PostpartumSummary>(apiClient.get('/maternal/postpartum', { params: { today: localToday() } })),
  saveCheckin: (section: CheckinSection, answers: Record<string, unknown>) =>
    data<{ section: CheckinSection; level: Level; flags: string[]; summary: PostpartumSummary }>(
      apiClient.put(`/maternal/postpartum/checkins/${section}`, { answers, today: localToday() }),
    ),

  hospitals: () => data<{ hospitals: SavedHospital[] }>(apiClient.get('/maternal/hospitals')),
  searchHospitals: (lat: number, lng: number, q?: string) =>
    data<{ hospitals: HospitalResult[] }>(apiClient.get('/maternal/hospitals/search', { params: { lat, lng, q: q || undefined } })),
  addHospital: (h: { name: string; address?: string | null; place_id?: string | null; lat?: number; lng?: number }) =>
    data<{ hospitals: SavedHospital[] }>(apiClient.post('/maternal/hospitals', h)),
  makePrimary: (id: number) => data<{ hospitals: SavedHospital[] }>(apiClient.put(`/maternal/hospitals/${id}/primary`)),
  removeHospital: (id: number) => data<{ hospitals: SavedHospital[] }>(apiClient.delete(`/maternal/hospitals/${id}`)),
};

export const journalApi = {
  list: (params: { q?: string; sort?: 'newest' | 'oldest' } = {}) =>
    data<{ entries: JournalSummary[]; total: number }>(apiClient.get('/journal', { params: { ...params, q: params.q || undefined } })),
  get: (id: number) => data<JournalEntry>(apiClient.get(`/journal/${id}`)),
  create: (input: { title: string; body: string; style?: JournalStyle }) => data<JournalEntry>(apiClient.post('/journal', input)),
  update: (id: number, input: Partial<{ title: string; body: string; style: JournalStyle }>) =>
    data<JournalEntry>(apiClient.patch(`/journal/${id}`, input)),
  remove: (id: number) => apiClient.delete(`/journal/${id}`),
};
