import { db } from '../../db/index.ts';
import { auditLogs, notifications } from '../../db/schema.ts';

export async function recordAudit(params: {
  actorUserId?: number | null;
  action: string;
  resourceType: string;
  resourceId?: string | number | null;
  status?: 'SUCCESS' | 'DENIED' | 'FAILED';
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId !== undefined && params.resourceId !== null ? String(params.resourceId) : null,
      status: params.status ?? 'SUCCESS',
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export async function createNotification(params: {
  userId: number;
  category: 'SECURITY' | 'VERIFICATION' | 'EMERGENCY' | 'SYSTEM';
  title: string;
  message: string;
}) {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
    });
  } catch (err) {
    console.error('Notification insert failed:', err);
  }
}

// Non-production verification preview outbox (disabled when SMTP_HOST is configured or NODE_ENV=production)
export interface DevOutboxMessage {
  id: string;
  channel: 'EMAIL' | 'OTP';
  target: string;
  subject: string;
  codeOrToken: string;
  createdAt: string;
}

const devOutbox: DevOutboxMessage[] = [];

export function pushDevOutbox(msg: Omit<DevOutboxMessage, 'id' | 'createdAt'>) {
  if (process.env.NODE_ENV === 'production' || process.env.SMTP_HOST) {
    return;
  }
  devOutbox.unshift({
    ...msg,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  });
  if (devOutbox.length > 25) {
    devOutbox.length = 25;
  }
}

export function getDevOutboxForTarget(target?: string): DevOutboxMessage[] {
  if (process.env.NODE_ENV === 'production' || process.env.SMTP_HOST) {
    return [];
  }
  if (!target) return devOutbox.slice(0, 10);
  return devOutbox.filter((m) => m.target.toLowerCase() === target.toLowerCase()).slice(0, 5);
}
