"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { formatAmountInput } from "../calc";

/**
 * Calculator inputs kept in the URL query (shareable links) without making the page dynamic:
 * the server snapshot is "" (defaults), the client reads `window.location.search` after hydration,
 * and edits are written back with `history.replaceState` (no navigation, no re-render of the page).
 */

export type FieldSpec =
  /** numeric text field; `dec` = decimals allowed, `neg` = allow a leading minus */
  | { kind: "num"; def: string; dec?: number; neg?: boolean }
  /** one of a fixed set of values */
  | { kind: "choice"; def: string; options: readonly string[] }
  /** free-form compact text validated by a regex (e.g. buy rows "70000x10_56000x10") */
  | { kind: "raw"; def: string; pattern: RegExp };

export type FieldSpecs<K extends string> = Record<K, FieldSpec>;

function subscribe(cb: () => void) {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}
const getSearch = () => window.location.search;
const getServerSearch = () => "";

/** Format a numeric field (keeps an optional leading minus). */
export function formatNumField(raw: string, dec = 0, neg = false): string {
  const t = raw.trim();
  const minus = neg && t.startsWith("-");
  const body = formatAmountInput(minus ? t.slice(1) : t, dec);
  return minus ? `-${body}` : body;
}

function sanitize(spec: FieldSpec, v: string): string | null {
  if (spec.kind === "num") return formatNumField(v, spec.dec ?? 0, spec.neg ?? false);
  if (spec.kind === "choice") return spec.options.includes(v) ? v : null;
  return v.length <= 400 && spec.pattern.test(v) ? v : null;
}

function defaultsOf<K extends string>(specs: FieldSpecs<K>): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const k of Object.keys(specs) as K[]) out[k] = specs[k].def;
  return out;
}

function parse<K extends string>(search: string, specs: FieldSpecs<K>): Record<K, string> {
  const out = defaultsOf(specs);
  if (!search) return out;
  const p = new URLSearchParams(search);
  for (const k of Object.keys(specs) as K[]) {
    const v = p.get(k);
    if (v === null) continue;
    const s = sanitize(specs[k], v);
    if (s !== null) out[k] = s;
  }
  return out;
}

function writeUrl<K extends string>(values: Record<K, string>, specs: FieldSpecs<K>) {
  const p = new URLSearchParams(window.location.search);
  for (const k of Object.keys(specs) as K[]) {
    const spec = specs[k];
    const v = spec.kind === "num" ? values[k].replace(/,/g, "") : values[k];
    const d = spec.kind === "num" ? spec.def.replace(/,/g, "") : spec.def;
    if (v === d || v === "") p.delete(k);
    else p.set(k, v);
  }
  const qs = p.toString();
  const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", url);
}

/**
 * `specs` must be a module-level constant (stable identity).
 * Returns the current values (formatted strings), a setter and a reset.
 */
export function useUrlState<K extends string>(specs: FieldSpecs<K>) {
  const search = useSyncExternalStore(subscribe, getSearch, getServerSearch);
  const [edits, setEdits] = useState<Record<K, string> | null>(null);
  const fromUrl = useMemo(() => parse(search, specs), [search, specs]);
  const values = edits ?? fromUrl;

  function update(patch: Partial<Record<K, string>>) {
    const next = { ...values, ...patch } as Record<K, string>;
    setEdits(next);
    writeUrl(next, specs);
  }

  function set(key: K, value: string) {
    update({ [key]: value } as Partial<Record<K, string>>);
  }

  function reset() {
    const d = defaultsOf(specs);
    setEdits(d);
    writeUrl(d, specs);
  }

  return { values, set, update, reset };
}
