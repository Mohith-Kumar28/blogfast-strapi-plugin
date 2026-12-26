import type { Core } from "@strapi/strapi";
import { checkCollection, permissionsFor } from "./check";
import type { ContentType } from "./schema";
import type { Article, Status } from "./status";

// The token is matched by name; if renamed in API Tokens, revoke it there.
const TOKEN_NAME = "BlogFast plugin";

interface Token {
  id: string | number;
  name: string;
  lastUsedAt: string | null;
  permissions?: string[];
}

const tokens = (strapi: Core.Strapi) => strapi.service("admin::api-token");
const findToken = async (strapi: Core.Strapi, user: unknown): Promise<Token | undefined> =>
  ((await tokens(strapi).list(user)) as Token[]).find((t) => t.name === TOKEN_NAME);
const revoke = async (strapi: Core.Strapi, user: unknown) => {
  const token = await findToken(strapi, user);
  if (token) await tokens(strapi).revoke(token.id);
};

/** The project's own collections, in the shape Strapi's REST API gives BlogFast. */
function collections(strapi: Core.Strapi) {
  const { formatContentType } = strapi.plugin("content-type-builder").service("content-types");
  const actions = strapi.contentAPI.permissions.providers.action.keys() as string[];
  return Object.values(strapi.contentTypes)
    .filter((type) => type.uid.startsWith("api::") && type.kind === "collectionType")
    .map((type) => checkCollection(formatContentType(type) as ContentType, actions));
}

/** The entries whose key field holds a BlogFast mark, newest first. */
async function articlesOf(
  strapi: Core.Strapi,
  uid: string,
  keyField: string,
  titleField: string | null,
): Promise<Article[]> {
  const documents = strapi.documents(uid as "api::x.x");
  const drafts = await documents.findMany({
    status: "draft",
    filters: { [keyField]: { $startsWith: "bf-" } },
    ...(titleField && { fields: [titleField, "updatedAt"] as "updatedAt"[] }),
    sort: "updatedAt:desc",
    limit: 20,
  });
  const published = await documents.findMany({
    status: "published",
    filters: { documentId: { $in: drafts.map((d) => d.documentId) } },
    fields: ["documentId"],
  });
  const live = new Set(published.map((d) => d.documentId));
  return drafts.map((d) => ({
    id: d.documentId,
    title: String((titleField && d[titleField as keyof typeof d]) || "Untitled"),
    live: live.has(d.documentId),
    updatedAt: String(d.updatedAt),
  }));
}

const controller = ({ strapi }: { strapi: Core.Strapi }) => ({
  // biome-ignore lint/suspicious/noExplicitAny: Strapi types a controller's Koa context as any
  async status(ctx: any) {
    const all = collections(strapi);
    const token = await findToken(strapi, ctx.state.user);
    const uid = token?.permissions?.find((p) => p.startsWith("api::"))?.replace(/\.[^.]+$/, "");
    const connected = all.find((c) => c.uid === uid);
    ctx.body = {
      address: strapi.config.get("server.absoluteUrl"),
      canEditSchema: strapi.config.get("autoReload") === true,
      collections: all,
      token: token ? { uid: uid ?? null, lastUsedAt: token.lastUsedAt } : null,
      articles: connected?.keyField
        ? await articlesOf(strapi, connected.uid, connected.keyField, connected.titleField)
        : [],
    } satisfies Status;
  },

  /** Replaces the plugin's token; the answer is the only time the plugin shows it. */
  // biome-ignore lint/suspicious/noExplicitAny: as above
  async connect(ctx: any) {
    const collection = collections(strapi).find((c) => c.uid === ctx.request.body?.uid);
    if (!collection?.ready) return ctx.badRequest("BlogFast cannot write to this collection yet.");
    await revoke(strapi, ctx.state.user);
    const { accessKey } = await tokens(strapi).create({
      name: TOKEN_NAME,
      description: `Lets BlogFast publish to ${collection.name}. Keep this name: the BlogFast plugin finds the token by it.`,
      type: "custom",
      lifespan: null,
      permissions: permissionsFor(collection.uid),
    });
    ctx.set("cache-control", "no-store");
    ctx.body = { accessKey };
  },

  // biome-ignore lint/suspicious/noExplicitAny: as above
  async disconnect(ctx: any) {
    await revoke(strapi, ctx.state.user);
    ctx.status = 204;
  },
});

/**
 * Only a super admin signed in to the admin panel. An admin token also carries its owner's roles,
 * and must not be able to make itself a wider token here.
 */
// biome-ignore lint/suspicious/noExplicitAny: Strapi types a policy's Koa context as any
const superAdmin = (ctx: any) =>
  ctx.state.auth?.strategy?.name === "admin" &&
  (ctx.state.user?.roles ?? []).some((r: { code: string }) => r.code === "strapi-super-admin");

const route = (method: string, path: string, handler: string) => ({
  method,
  path,
  handler: `settings.${handler}`,
  config: { policies: ["admin::isAuthenticatedAdmin", "plugin::blogfast.super-admin"] },
});

export default {
  controllers: { settings: controller },
  policies: { "super-admin": superAdmin },
  routes: {
    admin: {
      type: "admin",
      routes: [
        route("GET", "/status", "status"),
        route("POST", "/token", "connect"),
        route("DELETE", "/token", "disconnect"),
      ],
    },
  },
};
