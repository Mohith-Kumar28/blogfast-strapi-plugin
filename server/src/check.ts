import { type ContentType, canHoldKey, inferFieldMap, isTarget } from "./schema";

export interface Check {
  /** "fix" stops BlogFast from publishing; "advice" does not. */
  state: "ok" | "fix" | "advice";
  label: string;
  detail: string;
}

export interface Collection {
  uid: string;
  name: string;
  ready: boolean;
  checks: Check[];
  /** The field BlogFast keeps its reference in, null while it is missing or unusable. */
  keyField: string | null;
  needsKeyField: boolean;
  titleField: string | null;
}

/** The API token permissions BlogFast needs to publish to a collection. */
export const permissionsFor = (uid: string) => [
  ...["find", "findOne", "create", "update"].map((action) => `${uid}.${action}`),
  "plugin::upload.content-api.find",
  "plugin::upload.content-api.upload",
  "plugin::content-type-builder.content-types.getContentTypes",
  "plugin::content-type-builder.content-types.getContentType",
];

/** `actions` are the Content API actions this Strapi has, to spot a collection without REST routes. */
export function checkCollection(type: ContentType, actions: readonly string[]): Collection {
  const map = inferFieldMap(type);
  const fields = Object.entries(type.schema.attributes);
  const has = (...types: string[]) => fields.some(([, a]) => types.includes(a.type));
  const checks: Check[] = [];
  const check = (ok: boolean, state: "fix" | "advice", label: string, good: string, bad: string) =>
    checks.push({ state: ok ? "ok" : state, label, detail: ok ? good : bad });

  check(
    type.schema.draftAndPublish === true,
    "fix",
    "Draft & Publish",
    "On",
    "Turn on Draft & Publish in the collection's advanced settings.",
  );
  check(
    has("string"),
    "fix",
    "Title",
    map.title ?? "BlogFast asks which field to use",
    "Add a Short text field named title.",
  );
  check(
    has("blocks", "richtext"),
    "fix",
    "Article text",
    map.body ?? "BlogFast asks which field to use",
    "Add a Rich text (Blocks) or Rich text (Markdown) field.",
  );
  check(
    permissionsFor(type.uid).every((action) => actions.includes(action)),
    "fix",
    "REST API",
    "Available",
    "This collection has no REST routes for find, findOne, create and update. Restore its core router.",
  );
  const mapped = new Set(Object.values(map));
  // The fields BlogFast may still ask the owner to pick: they count as fillable.
  const asked = [
    ...(map.title ? [] : ["string"]),
    ...(map.body ? [] : ["blocks", "richtext"]),
    ...(map.cover ? [] : ["media"]),
  ];
  const unfilled = fields
    .filter(([name, a]) => a.required && a.default == null && !mapped.has(name))
    .filter(([, a]) => !asked.includes(a.type))
    .map(([name]) => name);
  if (unfilled.length)
    checks.push({
      state: "fix",
      label: "Required fields",
      detail: `BlogFast cannot fill ${unfilled.join(", ")}. Make them optional or give them a default.`,
    });
  check(
    Boolean(map.slug),
    "advice",
    "Slug",
    map.slug ?? "",
    "Without a UID field named slug, BlogFast cannot link to the live article.",
  );
  const unusable = fields.find(([name, a]) => /blogfast/i.test(name) && !canHoldKey(a));
  check(
    Boolean(map.key),
    "advice",
    "BlogFast reference",
    map.key ?? "",
    unusable
      ? `Turn off Private field on ${unusable[0]} and let it hold at least 94 characters.`
      : "Add a Short text field named blogfastKey.",
  );

  return {
    uid: type.uid,
    name: type.schema.displayName,
    ready: isTarget(type) && !checks.some((c) => c.state === "fix"),
    checks,
    keyField: map.key ?? null,
    needsKeyField: !map.key && !unusable,
    titleField: map.title ?? null,
  };
}
