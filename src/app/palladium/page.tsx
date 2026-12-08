import type { Metadata } from "next";
import { PgmPage, pgmMetadata } from "../precious-metals/_components/PgmPage";

export function generateMetadata(): Promise<Metadata> {
  return pgmMetadata("palladium");
}

export default function PalladiumPage() {
  return <PgmPage metal="palladium" />;
}
