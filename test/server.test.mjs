// Runs the built server code, as Strapi loads it. Build first.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";

const { default: plugin } = createRequire(import.meta.url)("../dist/server/index.js");
const superAdmin = plugin.policies["super-admin"];

const ARTICLE = {
  title: { type: "string", required: true },
  slug: { type: "uid" },
  body: { type: "blocks" },
  blogfastKey: { type: "string" },
};
const type = (name, attributes, draftAndPublish = true) => ({
  uid: `api::${name}.${name}`,
  kind: "collectionType",
  name,
  draftAndPublish,
  attributes,
});

/** Only what the plugin touches, with a token store that behaves like Strapi's (unique names). */
function fakeStrapi(types) {
  const tokens = [];
  const actions = types.flatMap((t) =>
    ["find", "findOne", "create", "update", "delete"].map((a) => `${t.uid}.${a}`),
  );
  actions.push("plugin::upload.content-api.find", "plugin::upload.content-api.upload");
  for (const a of ["getContentTypes", "getContentType"])
    actions.push(`plugin::content-type-builder.content-types.${a}`);
  let id = 0;
  const strapi = {
    contentTypes: Object.fromEntries(types.map((t) => [t.uid, t])),
    contentAPI: { permissions: { providers: { action: { keys: () => actions } } } },
    config: { get: (key) => (key === "server.absoluteUrl" ? "https://cms.example.com" : false) },
    plugin: () => ({
      service: () => ({
        formatContentType: (t) => ({
          uid: t.uid,
          schema: {
            kind: t.kind,
            displayName: t.name,
            pluralName: `${t.name}s`,
            draftAndPublish: t.draftAndPublish,
            attributes: t.attributes,
          },
        }),
      }),
    }),
    service: () => ({
      list: async () => tokens,
      create: async (data) => {
        assert.ok(!tokens.some((t) => t.name === data.name), "token names are unique");
        id += 1;
        tokens.push({ id, lastUsedAt: null, ...data });
        return { id, accessKey: `key-${id}` };
      },
      revoke: async (target) => {
        tokens.splice(
          tokens.findIndex((t) => t.id === target),
          1,
        );
      },
    }),
    documents: () => ({
      findMany: async ({ status }) =>
        status === "draft"
          ? [
              { documentId: "a", title: "Live one", updatedAt: "2026-12-01" },
              { documentId: "b", title: "Draft one", updatedAt: "2026-12-02" },
            ]
          : [{ documentId: "a" }],
    }),
  };
  return { settings: plugin.controllers.settings({ strapi }), tokens };
}
const ctx = (body) => ({
  state: { user: { id: 1 } },
  request: { body },
  set() {},
  badRequest(message) {
    this.refused = message;
  },
});
const collectionsOf = async (...types) => {
  const c = ctx();
  await fakeStrapi(types).settings.status(c);
  return c.body.collections;
};

test("lets in a signed-in super admin only", () => {
  const user = (code) => ({ roles: [{ code }] });
  const as = (name, code) =>
    superAdmin({ state: { auth: { strategy: { name } }, user: user(code) } });
  assert.equal(as("admin", "strapi-super-admin"), true);
  assert.equal(as("admin", "strapi-editor"), false);
  // An admin token acts with its owner's roles, and must not mint itself a wider token.
  assert.equal(as("admin-token", "strapi-super-admin"), false);
  assert.equal(superAdmin({ state: {} }), false);
});

test("every route carries the super admin policy", () => {
  for (const route of plugin.routes.admin.routes)
    assert.ok(route.config.policies.includes("plugin::blogfast.super-admin"), route.path);
});

test("creates one limited token, replaces it, and revokes it", async () => {
  const { settings, tokens } = fakeStrapi([type("article", ARTICLE)]);
  const first = ctx({ uid: "api::article.article" });
  await settings.connect(first);
  assert.deepEqual(first.body, { accessKey: "key-1" });
  assert.equal(tokens[0].type, "custom");
  assert.deepEqual(tokens[0].permissions, [
    "api::article.article.find",
    "api::article.article.findOne",
    "api::article.article.create",
    "api::article.article.update",
    "plugin::upload.content-api.find",
    "plugin::upload.content-api.upload",
    "plugin::content-type-builder.content-types.getContentTypes",
    "plugin::content-type-builder.content-types.getContentType",
  ]);

  await settings.connect(ctx({ uid: "api::article.article" }));
  assert.deepEqual(
    tokens.map((t) => t.id),
    [2],
  );

  const status = ctx();
  await settings.status(status);
  assert.deepEqual(status.body.token, { uid: "api::article.article", lastUsedAt: null });
  assert.deepEqual(
    status.body.articles.map((a) => [a.title, a.live]),
    [
      ["Live one", true],
      ["Draft one", false],
    ],
  );
  assert.ok(!JSON.stringify(status.body).includes("key-"), "status never repeats the token");

  await settings.disconnect(ctx());
  assert.equal(tokens.length, 0);
  await settings.disconnect(ctx());
});

test("makes no token for a collection BlogFast cannot write to", async () => {
  const { settings, tokens } = fakeStrapi([type("page", ARTICLE, false)]);
  for (const uid of ["api::page.page", "api::nope.nope", "admin::user", undefined]) {
    const c = ctx({ uid });
    await settings.connect(c);
    assert.ok(c.refused, String(uid));
  }
  assert.equal(tokens.length, 0);
});

test("says what each collection lacks", async () => {
  const states = (c) => Object.fromEntries(c.checks.map((x) => [x.label, x.state]));
  const [good, bare, hidden, strict] = await collectionsOf(
    type("article", ARTICLE),
    type("tag", { name: { type: "string" } }, false),
    type("note", { ...ARTICLE, blogfastKey: { type: "string", private: true } }),
    type("news", { ...ARTICLE, region: { type: "enumeration", required: true } }),
  );
  assert.equal(good.ready, true);
  assert.ok(good.checks.every((c) => c.state === "ok"));
  assert.equal(bare.ready, false);
  assert.equal(states(bare)["Draft & Publish"], "fix");
  assert.equal(states(bare)["Article text"], "fix");
  // A missing reference field is advice: BlogFast works without it.
  assert.equal(hidden.ready, true);
  assert.equal(hidden.keyField, null);
  assert.equal(hidden.needsKeyField, false);
  assert.equal(bare.needsKeyField, true);
  assert.match(hidden.checks.at(-1).detail, /Private field/);
  assert.equal(strict.ready, false);
  assert.equal(states(strict)["Required fields"], "fix");
});
