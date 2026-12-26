export interface Attribute {
  type: string;
  required?: boolean;
  multiple?: boolean;
  allowedTypes?: string[] | null;
  maxLength?: number;
  private?: boolean;
  default?: unknown;
}

/** One entry of `GET /api/content-type-builder/content-types`. */
export interface ContentType {
  uid: string;
  schema: {
    kind: string;
    displayName: string;
    pluralName: string;
    draftAndPublish?: boolean;
    attributes: Record<string, Attribute>;
  };
}

/** "string", "blocks", "media" (one file), "media[]" (several): the type a rule matches on. */
const kindOf = (a: Attribute) => (a.type === "media" && a.multiple ? "media[]" : a.type);
const imageOk = (a: Attribute) => !a.allowedTypes || a.allowedTypes.includes("images");

/** Two key marks and a stamp: 35 + 36 + 23 characters. */
const KEY_LENGTH = 94;
/** Strapi refuses to filter on a private field, so `find` could never see a key kept in one. */
export const canHoldKey = (a: Attribute) => !a.private && (a.maxLength ?? 255) >= KEY_LENGTH;

/**
 * A collection BlogFast can write into: one of the project's own (`api::`) collection types with
 * Draft & Publish on, so a post can be published and taken down on its own, and a long text field.
 */
export const isTarget = (t: ContentType) =>
  t.uid.startsWith("api::") &&
  t.schema.kind === "collectionType" &&
  t.schema.draftAndPublish === true &&
  Object.values(t.schema.attributes).some((a) => a.type === "blocks" || a.type === "richtext");

/**
 * fieldMap keys: title, slug, body, excerpt, cover, seoTitle, seoDescription, publishedAt, and
 * key (a text field holding the delivery key). A key is absent when the schema does not settle it.
 * Order matters: SEO fields claim theirs before the excerpt rule sees "description".
 */
const RULES: {
  key: string;
  kinds: string[];
  match: RegExp;
  not?: RegExp;
  prefer?: RegExp;
  lone?: boolean;
}[] = [
  { key: "key", kinds: ["string", "text"], match: /blogfast|delivery.?key/ },
  { key: "title", kinds: ["string"], match: /title|headline|name/, not: /seo|meta/ },
  { key: "slug", kinds: ["uid"], match: /./, lone: true },
  { key: "slug", kinds: ["string"], match: /slug|permalink|handle/ },
  { key: "body", kinds: ["blocks"], match: /body|content|article|post|text/, lone: true },
  {
    key: "body",
    kinds: ["richtext"],
    match: /body|content|article|post|text|markdown/,
    lone: true,
  },
  { key: "seoTitle", kinds: ["string"], match: /(seo|meta).*title|title.?tag/ },
  { key: "seoDescription", kinds: ["string", "text"], match: /(seo|meta).*desc/ },
  {
    key: "excerpt",
    kinds: ["string", "text"],
    match: /summary|excerpt|teaser|intro|description|short|lede|subtitle/,
    not: /seo|meta|alt/,
  },
  {
    key: "cover",
    kinds: ["media"],
    match: /cover|thumb|hero|featured|main|image|photo/,
    prefer: /cover|hero|featured|main/,
    lone: true,
  },
  {
    key: "publishedAt",
    kinds: ["datetime", "date"],
    // Named after the publish date itself: "updatedAt" and "expirationDate" also hold "date".
    match: /publi(sh|cation)|^date$|(post|article|blog|release|display)_?(date|on|at)/,
    not: /unpubli|expir|until|end/,
  },
];

export function inferFieldMap(type: ContentType): Record<string, string> {
  const fields = Object.entries(type.schema.attributes).filter(
    ([, a]) => a.type !== "media" || imageOk(a),
  );
  const map: Record<string, string> = {};
  for (const rule of RULES) {
    if (map[rule.key]) continue;
    const taken = new Set(Object.values(map));
    const typed = fields.filter(
      ([name, a]) =>
        rule.kinds.includes(kindOf(a)) && !taken.has(name) && (rule.key !== "key" || canHoldKey(a)),
    );
    const named = typed.filter(
      ([name]) => rule.match.test(name.toLowerCase()) && !rule.not?.test(name.toLowerCase()),
    );
    const preferred = rule.prefer
      ? named.filter(([name]) => rule.prefer?.test(name.toLowerCase()))
      : [];
    // A lone field of a distinctive type is unambiguous even with an odd name.
    const pool =
      preferred.length === 1 ? preferred : rule.lone && typed.length === 1 ? typed : named;
    if (pool.length === 1 && pool[0]) map[rule.key] = pool[0][0];
  }
  return map;
}
