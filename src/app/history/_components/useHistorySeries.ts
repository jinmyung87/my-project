"use client";

import { useEffect, useState } from "react";
import { decodeSeries, type PackedHistory } from "@/lib/analysis/history/packed";
import type { Point } from "@/lib/types";

export interface ClientSeries {
  id: string;
  asOf: number;
  display: Point[];
  krw: Point[];
}

const cache = new Map<string, Promise<ClientSeries>>();

/** Fetch /api/history/<id> once per page session (shared across components). */
export function loadHistorySeries(id: string): Promise<ClientSeries> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`/api/history/${encodeURIComponent(id)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<PackedHistory>;
      })
      .then((j) => ({ id: j.id, asOf: j.asOf, display: decodeSeries(j.display), krw: decodeSeries(j.krw) }));
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

export type SeriesState = { status: "loading" } | { status: "error" } | { status: "ready"; data: Record<string, ClientSeries> };

/** Loads every id in `ids`; status "ready" once all have arrived. */
export function useHistorySeries(ids: string[]): SeriesState & { retry: () => void } {
  const key = ids.join(",");
  const [state, setState] = useState<SeriesState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const list = key ? key.split(",") : [];
    Promise.all(list.map(loadHistorySeries))
      .then((arr) => {
        if (alive) setState({ status: "ready", data: Object.fromEntries(arr.map((s) => [s.id, s])) });
      })
      .catch(() => {
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [key, attempt]);
  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
