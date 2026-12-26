import type { StrapiApp } from "@strapi/strapi/admin";

const plugin: StrapiApp["appPlugins"][string] = {
  register(app) {
    app.addSettingsLink("global", {
      id: "blogfast",
      to: "blogfast",
      intlLabel: { id: "blogfast.name", defaultMessage: "BlogFast" },
      Component: () => import("./SettingsPage"),
      // Hides the link from roles that cannot make tokens; the server itself allows only super admins.
      permissions: [{ action: "admin::api-tokens.create", subject: null }],
    });
    app.registerPlugin({ id: "blogfast", name: "BlogFast" });
  },
};

export default plugin;
