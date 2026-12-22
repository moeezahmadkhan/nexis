import { FxService } from './fx.service';
import { Repository } from 'typeorm';
import { FxRate } from './fx-rate.entity';

type FetchFn = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}>;

function makeRepo(initial: FxRate[] = []) {
  const store = new Map(initial.map(r => [`${r.currency}|${r.as_of_date}`, r]));
  return {
    findOne: jest.fn(async ({ where }: any) => {
      return store.get(`${where.currency}|${where.as_of_date}`) ?? null;
    }),
    save: jest.fn(async (row: FxRate) => {
      store.set(`${row.currency}|${row.as_of_date}`, row);
      return row;
    }),
    _store: store,
  } as unknown as Repository<FxRate> & { _store: Map<string, FxRate> };
}

function makeFetch(responses: Record<string, any>): FetchFn {
  return async (url: string) => {
    const body = responses[url];
    if (!body) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
}

describe('FxService', () => {
  test('USD short-circuits to 1.0 with no DB or network access', async () => {
    const repo = makeRepo();
    const fetch = jest.fn() as unknown as FetchFn;
    const fx = new FxService(repo, fetch);

    const result = await fx.getRate('USD', new Date('2026-04-27'));

    expect(result.usd_per_unit).toBe(1);
    expect(repo.findOne).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  test('cache hit returns stored row without calling Frankfurter', async () => {
    const stored: FxRate = {
      currency: 'GBP',
      as_of_date: '2026-04-27',
      usd_per_unit: '1.26',
      source: 'frankfurter',
      fetched_at: new Date('2026-04-27T10:00:00Z'),
    };
    const repo = makeRepo([stored]);
    const fetch = jest.fn() as unknown as FetchFn;
    const fx = new FxService(repo, fetch);

    const result = await fx.getRate('GBP', new Date('2026-04-27'));

    expect(result.usd_per_unit).toBe(1.26);
    expect(result.as_of_date).toBe('2026-04-27');
    expect(fetch).not.toHaveBeenCalled();
  });

  test('cache miss fetches Frankfurter and stores the row', async () => {
    const repo = makeRepo();
    const fetch = makeFetch({
      'https://api.frankfurter.dev/v1/2026-04-27?from=GBP&to=USD': {
        amount: 1, base: 'GBP', date: '2026-04-27', rates: { USD: 1.26 },
      },
    });
    const fx = new FxService(repo, fetch);

    const result = await fx.getRate('GBP', new Date('2026-04-27'));

    expect(result.usd_per_unit).toBe(1.26);
    expect(result.as_of_date).toBe('2026-04-27');
    expect((repo as any)._store.get('GBP|2026-04-27')).toBeTruthy();
  });

  test('weekend request: stored as_of_date matches Frankfurter response date', async () => {
    const repo = makeRepo();
    // Sat 2026-04-25 → Frankfurter returns Fri 2026-04-24
    const fetch = makeFetch({
      'https://api.frankfurter.dev/v1/2026-04-25?from=EUR&to=USD': {
        amount: 1, base: 'EUR', date: '2026-04-24', rates: { USD: 1.08 },
      },
    });
    const fx = new FxService(repo, fetch);

    const result = await fx.getRate('EUR', new Date('2026-04-25'));

    expect(result.as_of_date).toBe('2026-04-24');
    expect((repo as any)._store.get('EUR|2026-04-24')).toBeTruthy();
    expect((repo as any)._store.has('EUR|2026-04-25')).toBe(false);
  });

  test('API failure throws', async () => {
    const repo = makeRepo();
    const fetch: FetchFn = async () => ({
      ok: false, status: 500, json: async () => ({}),
    });
    const fx = new FxService(repo, fetch);

    await expect(fx.getRate('GBP', new Date('2026-04-27')))
      .rejects.toThrow(/FX rate unavailable/);
  });

  test('per-instance dedup: parallel lookups for same key call Frankfurter once', async () => {
    const repo = makeRepo();
    let calls = 0;
    const fetch: FetchFn = async () => {
      calls += 1;
      await new Promise(r => setTimeout(r, 10));
      return {
        ok: true, status: 200,
        json: async () => ({ amount: 1, base: 'GBP', date: '2026-04-27', rates: { USD: 1.26 } }),
      };
    };
    const fx = new FxService(repo, fetch);

    const [a, b] = await Promise.all([
      fx.getRate('GBP', new Date('2026-04-27')),
      fx.getRate('GBP', new Date('2026-04-27')),
    ]);

    expect(a.usd_per_unit).toBe(1.26);
    expect(b.usd_per_unit).toBe(1.26);
    expect(calls).toBe(1);
  });
});
