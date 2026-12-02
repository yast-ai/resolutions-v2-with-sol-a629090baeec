import type { Answer, Result, Sources, Store } from './app.contract.d.ts';
import { appRequest, authGrants, authSources } from './auth';
import { applyChange,  seedJournal, type Change, type Journal, type Pillar } from './journal';
import { languages } from './locales.generated';

declare global {
  function submitMcpConsent(request: string, decision: string, userCode: string): void;
}

const journalKey = 'daymark.journal.local';
const deviceKey = 'daymark.device';
export const grants = `${authGrants}\nsecret.keep ${journalKey}\nsecret.keep ${deviceKey}\nnet.fetch https://itunes.apple.com`;

function deviceId(store: Store) {
  const existing = store.get(deviceKey);
  if (existing) return existing;
  const created = crypto.randomUUID().slice(0, 19);
  store.set(deviceKey, created);
  return created;
}

const localJournal = (store: Store): Journal => {
  const saved = store.get(journalKey);
  return saved ? JSON.parse(saved) : seedJournal();
};

function project(data: Journal, today: string, device: string, error = ''): Result<'readJournal'> {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 6 + i);
    const key = date.toISOString().slice(0, 10);
    const total = data.goals.filter((goal) => goal.days.includes(key)).length;
    return { id: key, label: new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(date), total };
  });
  const peak = Math.max(1, ...days.map(({ total }) => total));
  const goals = data.goals.map((g) => ({
    id: g.id, title: g.title, note: g.note, pillar: g.pillar,
    done: g.days.includes(today), total: g.days.length, markers: g.milestones,
  }));
  function percent(pillar: Pillar) {
    const group = goals.filter((g) => g.pillar === pillar);
    return group.length ? Math.round(100 * group.filter((g) => g.done).length / group.length) : 0;
  }
  const counts = days.map((day) => day.total);
  const cumulative = counts.map((_, i) => counts.slice(0, i + 1).reduce((sum, n) => sum + n, 0));
  const reached = goals.reduce((sum, goal) => sum + goal.markers.filter((marker) => marker.done).length, 0);
  const flat = (value: number) => Array<number>(7).fill(value);
  const points = (values: number[], max: number) => values.map((n, i) =>
    `${2 + 12 * i},${22 - Math.round(18 * n / Math.max(1, max))}`,
  ).join(' ');
  return {
    ready: true, error, today, goals, device,
    todayPlot: points(counts, goals.length),
    weekPlot: points(cumulative, goals.length * 7),
    goalsPlot: points(flat(goals.length), 24),
    milestonesPlot: points(flat(reached), goals.reduce((sum, goal) => sum + goal.markers.length, 0)),
    week: days.map((day) => ({ ...day, height: 7 + Math.round(46 * day.total / peak) })),
    health: percent('health'), wealth: percent('wealth'), relationships: percent('relationships'),
    completed: goals.filter((g) => g.done).length,
    weekly: days.reduce((sum, day) => sum + day.total, 0),
    reached,
  };
}

function readError(error: unknown) {
  const code = error instanceof Error ? error.message : '';
  return code === 'NOT_FOUND' ? 'not-found' : code === 'LIMIT' ? 'limit' : code === 'INVALID' ? 'invalid' : 'unavailable';
}

async function journalRequest<T>(body: object, store: Store): Promise<T> {
  try {
    return await appRequest<T>(body, store, undefined, 'journal');
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'SIGN_IN_REQUIRED') throw error;
    const session = await authSources.restoreSession([], store);
    if (!session.signedIn) throw error;
    return appRequest<T>(body, store, undefined, 'journal');
  }
}

function webRequest(path: string, body?: object) {
  if (exactHost() !== 'web') throw new Error('Requires the web app');
  const headers = new Headers({ 'X-Exact-Auth': '1' });
  if (body) headers.set('Content-Type', 'application/json');
  return fetch(new URL(path, authCallback()).href, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    credentials: 'include', redirect: 'error',
  });
}

const keysPath = '/api/dashboard/api-keys';
async function keyChange(body: object) {
  const response = await webRequest(keysPath, body);
  if (!response.ok) throw new Error('Could not update credentials');
  const result = await response.json();
  return { key: result.key ?? '' };
}

const sources: Sources = {
  ...authSources,
  streakLength: ([marks, today]) => {
    const marked = new Set(marks);
    const date = new Date(`${today}T12:00:00Z`);
    if (!Number.isFinite(+date)) return 0;
    if (!marked.has(today)) date.setUTCDate(date.getUTCDate() - 1);
    let count = 0;
    while (marked.has(date.toISOString().slice(0, 10))) {
      count++;
      date.setUTCDate(date.getUTCDate() - 1);
    }
    return count;
  },
  locales: () => ({ choices: languages }),
  readJournal: async ([signedIn, today], store) => {
    try {
      const data = signedIn ? await journalRequest<Journal>({ kind: 'read' }, store) : localJournal(store);
      return project(data, today, deviceId(store));
    } catch (error) {
      return project({ goals: [] }, today, '', readError(error));
    }
  },
  changeJournal: async ([signedIn, kind, id, marker, title, note, pillar, done, day], store) => {
    const input: Change = kind === 'goal' ? { kind, id, title, note, pillar: pillar as Pillar }
      : kind === 'milestone' ? { kind, id, marker, title, done }
      : kind === 'removeMilestone' ? { kind, id, marker }
      : kind === 'check' ? { kind, id, day, done }
      : kind === 'remove' ? { kind, id }
      : { kind: 'reset' as const };
    try {
      if (signedIn) return project(await journalRequest<Journal>(input, store), day, deviceId(store));
      const data = applyChange(localJournal(store), input);
      store.set(journalKey, JSON.stringify(data));
      return project(data, day, deviceId(store));
    } catch (error) {
      return project({ goals: [] }, day, '', readError(error));
    }
  },
  removeAccount: async (_args, store) => {
    try {
      const data = await journalRequest<{ deleted: boolean }>({ kind: 'deleteAccount' }, store);
      if (!data.deleted) return { error: 'delete' };
      if (exactHost() === 'native') store.forget('exact.auth.session');
      return { error: '' };
    } catch {
      return { error: 'delete' };
    }
  },
  loadMcpConsent: async ([id]) => {
    const response = await webRequest(`/api/mcp/consent?request=${encodeURIComponent(id)}`);
    if (!response.ok) throw new Error('Could not load consent');
    return response.json();
  },
  decideMcpConsent: ([id, decision, code]) => {
    if (exactHost() !== 'web' || typeof submitMcpConsent !== 'function') throw new Error('Requires the web app');
    submitMcpConsent(id, decision, code);
    return { ok: true };
  },
  listCredentials: async () => {
    const response = await webRequest(keysPath);
    if (!response.ok) throw new Error('Could not load credentials');
    return response.json();
  },
  createKey: ([name, write]) => keyChange({ operation: 'create', name, write }),
  revokeConnection: ([id]) => keyChange({ operation: 'revoke', id }),
};
export const answer: Answer = (source, args, store, storage, native) =>
  sources[source](args, store, storage, native);
