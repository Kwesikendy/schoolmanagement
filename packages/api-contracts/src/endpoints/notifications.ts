import type { NotificationChannel } from '@school360/shared';

export interface NotificationDto {
  id: string;
  school_id: string;
  recipient_profile_id: string;
  channel: NotificationChannel;
  title: string;
  body: string;
  category: string | null;
  action_url: string | null;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface NotificationsListResponseDto {
  items: NotificationDto[];
  unread_count: number;
}

export interface MarkNotificationReadResponseDto {
  id: string;
  read_at: string;
}
