import crypto from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../lib/prisma';
import { conflictError, validationError } from '../errors/AppError';

export type PrismaTx = Prisma.TransactionClient;

let writeChain: Promise<unknown> = Promise.resolve();

function serializeSqliteWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeChain.then(task, task);
  writeChain = next.catch(() => undefined);
  return next;
}

function isTransientSqliteBusy(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('sqlite_busy') || msg.includes('database is locked');
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a database unit of work inside a single atomic Prisma transaction,
 * serialized for SQLite single-writer consistency with bounded busy retries.
 */
export async function runInTransaction<T>(
  work: (tx: PrismaTx) => Promise<T>,
  client: PrismaClient = defaultPrisma,
): Promise<T> {
  return serializeSqliteWrite(async () => {
    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await client.$transaction(async (tx) => work(tx), {
          maxWait: 5000,
          timeout: 15000,
        });
      } catch (err) {
        if (attempt < maxRetries && isTransientSqliteBusy(err)) {
          await sleep(50 * attempt);
          continue;
        }
        throw err;
      }
    }
    throw new Error('Transaction failed after retries');
  });
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    const sorted: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      sorted[k] = canonicalize(v);
    }
    return sorted;
  }
  return value;
}

export function computePayloadHash(operation: string, payload: unknown): string {
  const canonical = JSON.stringify({ operation, payload: canonicalize(payload) });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export interface IdempotentExecutionOptions<T> {
  requestId?: string;
  actorUserId?: string | null;
  operation: string;
  payload: unknown;
  statusCode?: number;
  client?: PrismaClient;
  handler: (tx: PrismaTx) => Promise<T>;
}

export interface IdempotentExecutionResult<T> {
  replayed: boolean;
  statusCode: number;
  data: T;
}

/**
 * Atomically executes a mutating command with requestId idempotency protection:
 * - Same requestId + same payloadHash -> replays prior response without re-executing
 * - Same requestId + different payloadHash -> rejects with 409 CONFLICT
 */
export async function executeIdempotentCommand<T>(
  opts: IdempotentExecutionOptions<T>,
): Promise<IdempotentExecutionResult<T>> {
  const client = opts.client ?? defaultPrisma;
  const reqId = opts.requestId?.trim();
  const successStatus = opts.statusCode ?? 200;

  return runInTransaction(async (tx) => {
    if (!reqId) {
      const data = await opts.handler(tx);
      return { replayed: false, statusCode: successStatus, data };
    }

    const payloadHash = computePayloadHash(opts.operation, opts.payload);
    const existing = await tx.idempotencyRecord.findUnique({
      where: { requestId: reqId },
    });

    if (existing) {
      if (existing.operation !== opts.operation || existing.payloadHash !== payloadHash) {
        throw conflictError('Duplicate request ID conflict');
      }
      return {
        replayed: true,
        statusCode: existing.statusCode,
        data: JSON.parse(existing.responseJson) as T,
      };
    }

    const data = await opts.handler(tx);

    await tx.idempotencyRecord.create({
      data: {
        requestId: reqId,
        actorUserId: opts.actorUserId ?? null,
        operation: opts.operation,
        payloadHash,
        statusCode: successStatus,
        responseJson: JSON.stringify(data),
      },
    });

    return {
      replayed: false,
      statusCode: successStatus,
      data,
    };
  }, client);
}

/**
 * Atomically increments and formats a workspace-wide sequential reference code.
 */
export async function allocateNextSequence(
  tx: PrismaTx,
  key: string,
  prefix: string,
  padLength = 4,
): Promise<{ seq: number; ref: string }> {
  const row = await tx.sequenceCounter.upsert({
    where: { key },
    update: { currentValue: { increment: 1 } },
    create: { key, currentValue: 1 },
  });
  return {
    seq: row.currentValue,
    ref: `${prefix}-${String(row.currentValue).padStart(padLength, '0')}`,
  };
}

/**
 * Validates YYYY-MM-DD business date against workspace open business date
 * (rejects invalid or future dates; closed-day hook ready for D1 DayClosing model).
 */
export async function assertOpenBusinessDate(tx: PrismaTx, dateStr: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw validationError('validation.invalidDate');
  }
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== dateStr) {
    throw validationError('validation.invalidDate');
  }
  const config = await tx.workspaceConfig.findUnique({ where: { id: 'ws_default' } });
  if (config && dateStr > config.businessDate) {
    throw validationError('validation.futureDateNotAllowed');
  }
}
