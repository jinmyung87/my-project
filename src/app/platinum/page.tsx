import type { Metadata } from "next";
import { PgmPage, pgmMetadata } from "../precious-metals/_components/PgmPage";

export function generateMetadata(): Promise<Metadata> {
  return pgmMetadata("platinum");
}

export default function PlatinumPage() {
  return <PgmPage metal="platinum" />;
}
