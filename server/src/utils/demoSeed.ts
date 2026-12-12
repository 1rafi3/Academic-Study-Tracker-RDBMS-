import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { prisma } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface SeedDemoResult {
  seeded: boolean;
  reason: string;
  statementsExecuted: number;
}

function resolveSeedSqlPath(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../../database_docs/seed.sql'),
    path.resolve(__dirname, '../../database_docs/seed.sql'),
    path.resolve(process.cwd(), '../database_docs/seed.sql'),
    path.resolve(process.cwd(), 'database_docs/seed.sql'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Splits a SQL script into individual statements while respecting single-quoted string literals
 * and `--` line comments so semicolons inside text values never split mid-statement.
 */
function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inSingleQuote && ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        i++;
      }
      continue;
    }

    if (ch === '\\' && inSingleQuote && i + 1 < sql.length) {
      current += ch + next;
      i += 2;
      continue;
    }

    if (ch === "'") {
      if (inSingleQuote && next === "'") {
        current += "''";
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      current += ch;
      i++;
      continue;
    }

    if (!inSingleQuote && ch === ';') {
      const trimmed = current.trim();
      if (trimmed) {
        statements.push(trimmed);
      }
      current = '';
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  const tail = current.trim();
  if (tail) {
    statements.push(tail);
  }
  return statements;
}

/**
 * Seeds the 4 demo MySQL student profiles from `database_docs/seed.sql` into the currently
 * connected database (`DATABASE_URL`). Unless `force` is true, this is a safe no-op whenever
 * at least one user already exists in the `users` table.
 */
export const seedDemoDataIfEmpty = async (options?: {
  force?: boolean;
}): Promise<SeedDemoResult> => {
  const force = Boolean(options?.force);

  if (!force) {
    const existingUsers = await prisma.user.count();
    if (existingUsers > 0) {
      return {
        seeded: false,
        reason: `Skipped demo seed: database already has ${existingUsers} user(s).`,
        statementsExecuted: 0,
      };
    }
  }

  const seedPath = resolveSeedSqlPath();
  if (!seedPath) {
    return {
      seeded: false,
      reason: 'database_docs/seed.sql not found in runtime filesystem.',
      statementsExecuted: 0,
    };
  }

  const rawSql = fs.readFileSync(seedPath, 'utf8');
  const statements = splitSqlStatements(rawSql)
    .map((stmt) => stmt.trim())
    .filter((stmt) => {
      const upper = stmt.toUpperCase();
      // Never hard-switch databases so Cloud MySQL schemas (e.g. defaultdb/railway/test) work
      if (upper.startsWith('USE ')) return false;
      if (!force && (upper.startsWith('TRUNCATE ') || upper.startsWith('SET '))) return false;
      return true;
    })
    .map((stmt) => {
      if (!force && /^INSERT\s+INTO\s+/i.test(stmt)) {
        return stmt.replace(/^INSERT\s+INTO\s+/i, 'INSERT IGNORE INTO ');
      }
      return stmt;
    });

  let executed = 0;
  for (const stmt of statements) {
    await prisma.$executeRawUnsafe(stmt);
    executed++;
  }

  return {
    seeded: true,
    reason: `Demo seed completed from ${path.basename(seedPath)} (${executed} statements).`,
    statementsExecuted: executed,
  };
};
