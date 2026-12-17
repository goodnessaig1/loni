import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useAuth } from './useAuth';
import { format, isToday, isYesterday, formatDistanceToNow } from 'date-fns';

export type CallStatus = 'completed' | 'missed' | 'not_connected';

export type CallRecord = {
  id: string;
  name: string;
  trimester: string;
  durationFormatted: string; // e.g. "1 min", "20 secs"
  timeLabel: string; // "Today" | "Yesterday"
  relativeTime: string; // "2 mins ago"
  date: string;    // e.g. "Friday, June 5, 2026"
  time: string;    // e.g. "02:30 PM"
  duration: string; // e.g. "12:34" or "20s"
  status: CallStatus;
  img?: string;
};

export const useCallHistory = (limit: number = 50) => {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['callHistory', user?.id, limit],
    queryFn: async () => {
      // The backend accepts limit 1..100.
      const res = await apiClient.get(`/calls/history?limit=${Math.min(Math.max(Math.floor(limit), 1), 100)}`);
      const formatted: CallRecord[] = res.data.map((call: any): CallRecord => {
        const isCaller = call.caller_id === user?.id;
        const otherUser = isCaller ? call.receiver : call.caller;

        const dateObj = new Date(call.created_at);
        let timeLabel = '';
        if (isToday(dateObj)) timeLabel = 'Today';
        else if (isYesterday(dateObj)) timeLabel = 'Yesterday';
        else timeLabel = format(dateObj, 'MMM d, yyyy');

        const durationSeconds = call.duration_seconds || 0;
        // Talked = completed. Answered but nobody got into the room = not_connected (it was not missed:
        // she picked up). Rung but never answered (rejected, timed out, cancelled) = missed.
        const st = String(call.status).toUpperCase();
        const isCompleted = durationSeconds > 0 || ['CONNECTED', 'CONNECTING', 'ACCEPTED', 'RECONNECTING'].includes(st);
        const statusLabel: CallStatus = isCompleted ? 'completed' : call.answered_at ? 'not_connected' : 'missed';
        
        let durationStr = '';
        let durationFormatted = '';
        if (durationSeconds < 60) {
            durationStr = `00:${String(durationSeconds).padStart(2, '0')}`;
            durationFormatted = `${durationSeconds} secs`;
        } else {
            const m = Math.floor(durationSeconds / 60);
            const s = durationSeconds % 60;
            durationStr = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
            durationFormatted = `${m} min${m !== 1 ? 's' : ''}`;
        }
        
        let relativeTime = 'Just now';
        try { relativeTime = formatDistanceToNow(dateObj, { addSuffix: true }); } catch {}
        
        return {
          id: String(call.id),
          name: otherUser?.name || (isCaller ? 'A Nurse' : 'A Mother'),
          trimester: otherUser?.trimester || 'Unknown',
          durationFormatted,
          timeLabel,
          relativeTime,
          date: format(dateObj, 'EEEE, MMMM d, yyyy'),
          time: format(dateObj, 'hh:mm a'),
          duration: durationStr,
          status: statusLabel,
          img: otherUser?.profile_picture || undefined,
        };
      });
      return formatted;
    },
    enabled: !!user?.id,
  });
};

export interface CallStats {
  total_calls: number;
  total_duration_seconds: number;
  total_duration_formatted: string;
  today_calls: number;
  rating_avg: number | null;
  rating_count: number;
}

/** Calls this user took part in, today's count, and the average rating mothers gave. */
export const useCallStats = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['calls', 'stats', user?.id],
    queryFn: async (): Promise<CallStats> => (await apiClient.get('/calls/stats')).data,
    enabled: !!user?.id,
  });
};
