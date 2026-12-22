/** Types mirror nag-backend/openapi.json (v1). Timestamps are ISO-8601 strings. */
export interface List<T> { data: T[] }
export interface Account { id: string; email: string; created_at: string }
export interface Credentials { email: string; password: string }
export interface Item { id: string; name: string; kind: string; created_at: string }
export interface ItemInput { name: string; kind?: 'generic' | 'pills' | 'toothbrush' | 'skincare' | 'other' }
export interface Device {
  id: string; name: string; item_id: string | null; created_at: string; last_seen_at: string | null;
  last_state: 'lifted' | 'set_down' | null; last_weight_g: number | null; online: boolean;
}
export interface DeviceCreated extends Device { token: string }
export interface Escalation {
  grace_s: number; initial_interval_s: number; factor: number; min_interval_s: number; max_duration_s: number;
}
export interface Schedule {
  id: string; item_id: string; name: string; times: string[]; days: number[]; timezone: string; enabled: boolean;
  lead_minutes: number; require_return: boolean; min_weight_decrease_g: number | null; accept_external_proof: boolean;
  escalation: Escalation; created_at: string; next_due_at: string | null;
}
export interface ScheduleInput {
  item_id: string; name: string; times: string[]; days?: number[]; timezone?: string; enabled?: boolean;
  lead_minutes?: number; require_return?: boolean; min_weight_decrease_g?: number | null;
  accept_external_proof?: boolean; escalation?: Partial<Escalation>;
}
export type ScheduleUpdate = Partial<Omit<ScheduleInput, 'item_id'>>;
export interface ProofInput {
  item_id?: string; schedule_id?: string; source?: string; note?: string; occurred_at?: string; metadata?: Record<string, unknown>;
}
export interface ProofEvent {
  id: string; type: 'lifted' | 'set_down' | 'weight' | 'proof'; item_id: string | null; device_id: string | null;
  weight_g: number | null; source: string; note: string | null; occurred_at: string; received_at: string;
  metadata: Record<string, unknown> | null;
}
export interface ProofResult { event: ProofEvent; resolved_sessions: string[] }
export type NagReason = 'no_proof' | 'not_returned' | 'weight_unchanged' | 'device_offline';
export interface NagSession {
  id: string; schedule_id: string; item_id: string; due_at: string; status: 'open' | 'resolved' | 'expired';
  resolution: 'proof' | 'late_proof' | null; reason: NagReason | null; started_at: string; expires_at: string;
  notify_count: number; next_notify_at: string | null; resolved_at: string | null; resolved_by_event: string | null;
}
export interface Channel { id: string; type: string; name: string; config: Record<string, unknown>; enabled: boolean; created_at: string }
export interface ChannelInput { type: string; name: string; config?: Record<string, unknown>; enabled?: boolean }
export const EVENT_TYPES = ['nag.started', 'nag.escalated', 'nag.resolved', 'nag.expired', 'proof.received', 'device.offline'] as const;
export type NagEventType = (typeof EVENT_TYPES)[number];
export interface NagEvent { id: string; type: NagEventType; created_at: string; account_id: string; data: Record<string, any> }
export interface Subscription { id: string; url: string; events: NagEventType[]; enabled: boolean; has_secret: boolean; created_at: string }
export interface SubscriptionInput { url: string; secret?: string; events?: NagEventType[]; enabled?: boolean }
/** What a notification channel receives. */
export interface NagNotification {
  session_id: string; schedule_id: string; schedule_name: string; item_id: string; item_name: string; due_at: string;
  level: number; next_in_s: number; reason: NagReason; title: string; message: string; also: string[];
}
