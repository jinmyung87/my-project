import type { JsonLd as JsonLdData } from "@/lib/seo";

/** Renders one or more JSON-LD objects. Safe for Server Components. */
export function JsonLd({ data }: { data: JsonLdData | JsonLdData[] }) {
  const list = Array.isArray(data) ? data : [data];
  return (
    <>
      {list.map((d, i) => (
        <script
          key={i}
          type="application/ld+json"
          // JSON.stringify output is safe here; escape "<" to avoid breaking out of the script tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(d).replace(/</g, "\\u003c") }}
        />
      ))}
    </>
  );
}
