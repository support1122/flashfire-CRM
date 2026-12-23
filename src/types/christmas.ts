/** The Christmas email campaign (backend Utils/ChristmasEmail.js). */
export type ChristmasSegment = 'hot' | 'warm' | 'cold' | 'noshow' | 'other';

export interface ChristmasSettings {
  enabled: boolean;
  /** Emails a day to no-show and everyone else. Hot, warm and cold are not limited. */
  dailyLimit: number;
  /** 24 hour clock in IST, like 09:00. */
  sendTime: string;
  /** First day a daily send can go out, YYYY-MM-DD. */
  startDay: string;
  /** Last day, YYYY-MM-DD. null = until nobody is left. */
  endDay: string | null;
  /** Who the daily send covers. */
  segments: ChristmasSegment[];
  /** Only bookings made in this range, YYYY-MM. null = no bound. */
  monthFrom: string | null;
  monthTo: string | null;
  /** The Christmas Eve and final-day reminders to hot and warm leads who have not paid. */
  reminders: boolean;
  /** WhatsApp to completed hot, warm and cold leads who have not paid, once, at the send time. */
  whatsapp: boolean;
}

export interface ChristmasTemplateRow {
  key: string;
  number: string;
  subject: string;
  segment: string;
  scheduled: number;
  sent: number;
  failed: number;
  visits: number;
  people: number;
}

export interface ChristmasMonthRow {
  key: string;
  hot: number;
  warm: number;
  cold: number;
  noshow: number;
  other: number;
  /** Already emailed. */
  handled: number;
  waiting: number;
}

export interface ChristmasStatus {
  success: true;
  settings: ChristmasSettings;
  /** Last day of the offer, YYYY-MM-DD. */
  offerEnd: string;
  templates: ChristmasTemplateRow[];
  audience: {
    total: number;
    segments: Record<ChristmasSegment, { audience: number; handled: number; waiting: number }>;
    skipped: { badEmail: number; paid: number; unsubscribed: number };
  };
  /** Waiting to be sent under the current settings. */
  queue: { total: number } & Record<ChristmasSegment, number>;
  months: ChristmasMonthRow[];
  sent: { total: number; scheduled: number; failed: number; today: number };
  /** A batch handed to SendGrid with a future send time. null when nothing is waiting for its time. */
  scheduled: { count: number; sendAt: string } | null;
  /** The WhatsApp send: people it covers, sent, failed, still waiting. */
  whatsapp: { audience: number; sent: number; failed: number; waiting: number };
  results: {
    visits: number;
    people: number;
    booked: number;
    paid: number;
    tagged: number;
    bySegment: Record<ChristmasSegment, { sent: number; booked: number; paid: number }>;
  };
  lastRunDay: string | null;
  /** null when nothing more will go out (paused, finished, or past the last day). */
  nextSend: { day: string; time: string } | null;
}

export type ChristmasSettingsUpdate = Partial<ChristmasSettings>;
