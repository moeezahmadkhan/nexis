import { Injectable, Inject, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FxRate } from './fx-rate.entity';
import { isSupportedCurrency } from './supported-currencies';

export type FxLookup = {
  usd_per_unit: number;
  as_of_date: string; // YYYY-MM-DD
  source: 'frankfurter';
  fetched_at: Date;
};

type FetchFn = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<any>;
}>;

const FRANKFURTER_BASE = 'https://api.frankfurter.dev/v1';

function fmtDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class FxService {
  private inFlight = new Map<string, Promise<FxLookup>>();

  constructor(
    @InjectRepository(FxRate) private readonly repo: Repository<FxRate>,
    @Optional() @Inject('FX_FETCH') private readonly fetchFn: FetchFn = fetch as unknown as FetchFn,
  ) {}

  async getRate(currency: string, asOfDate: Date): Promise<FxLookup> {
    if (!isSupportedCurrency(currency)) {
      throw new Error(`Unsupported currency: ${currency}`);
    }

    if (currency === 'USD') {
      return {
        usd_per_unit: 1,
        as_of_date: fmtDate(asOfDate),
        source: 'frankfurter',
        fetched_at: new Date(),
      };
    }

    const requestedDate = fmtDate(asOfDate);
    const dedupeKey = `${currency}|${requestedDate}`;

    const existing = this.inFlight.get(dedupeKey);
    if (existing) return existing;

    const promise = this.fetchOrLookup(currency, requestedDate)
      .finally(() => this.inFlight.delete(dedupeKey));

    this.inFlight.set(dedupeKey, promise);
    return promise;
  }

  private async fetchOrLookup(currency: string, requestedDate: string): Promise<FxLookup> {
    const cached = await this.repo.findOne({
      where: { currency, as_of_date: requestedDate },
    });
    if (cached) {
      return {
        usd_per_unit: Number(cached.usd_per_unit),
        as_of_date: cached.as_of_date,
        source: 'frankfurter',
        fetched_at: cached.fetched_at,
      };
    }

    const url = `${FRANKFURTER_BASE}/${requestedDate}?from=${currency}&to=USD`;
    let body: any;
    try {
      const resp = await this.fetchFn(url);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      body = await resp.json();
    } catch (err: any) {
      throw new Error(`FX rate unavailable for ${currency} on ${requestedDate}: ${err?.message ?? err}`);
    }

    const rate = body?.rates?.USD;
    const returnedDate: string | undefined = body?.date;
    if (typeof rate !== 'number' || typeof returnedDate !== 'string') {
      throw new Error(`FX rate unavailable for ${currency} on ${requestedDate}: malformed response`);
    }

    // Re-check cache against the returned date — Frankfurter may snap to an earlier business day.
    const cachedAtReturned = await this.repo.findOne({
      where: { currency, as_of_date: returnedDate },
    });
    if (cachedAtReturned) {
      return {
        usd_per_unit: Number(cachedAtReturned.usd_per_unit),
        as_of_date: cachedAtReturned.as_of_date,
        source: 'frankfurter',
        fetched_at: cachedAtReturned.fetched_at,
      };
    }

    const fetched_at = new Date();
    const row: FxRate = {
      currency,
      as_of_date: returnedDate,
      usd_per_unit: String(rate),
      source: 'frankfurter',
      fetched_at,
    };
    await this.repo.save(row);

    return {
      usd_per_unit: rate,
      as_of_date: returnedDate,
      source: 'frankfurter',
      fetched_at,
    };
  }
}
