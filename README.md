# BlogFast for Strapi

Connect your Strapi 5 blog collection to [BlogFast](https://getblogfast.com), a service that writes and publishes blog articles. The plugin checks that your collection has the fields BlogFast needs, and makes an access token that is limited to that collection.

**You need a BlogFast account.** The plugin itself is free, open source under the MIT license, and has no locked features. BlogFast is a separate service with its own plans.

## What it does

- Checks your blog collection: Draft & Publish, title, article text, slug, REST routes, and required fields BlogFast cannot fill.
- Creates a custom API token that can only find, read, create and update entries in that one collection, find and upload media, and read your content types. It cannot delete anything.
- Shows the token once, next to your Strapi address, so you can paste both in BlogFast.
- Lists the latest articles BlogFast wrote, with their Draft or Published state.
- Revokes the token when you disconnect.

## Requirements

- Strapi 5. Tested with 5.67.
- A public https address for Strapi, so BlogFast can reach it.
- A super admin account. Other roles cannot open the page.

## Install

```bash
npm install @blogfast/strapi-plugin
npm run build
```

Restart Strapi. You do not need to change `config/plugins`.

## Connect

1. Open **Settings**, then **BlogFast**.
2. Pick your blog collection. Fix anything marked in red.
3. Recommended: add a **Short text** field named `blogfastKey`. BlogFast stores its reference to each article there, so a dropped connection never leaves an article twice. The Content-Type Builder works only in development mode. On a live server, add `"blogfastKey": { "type": "string" }` to the collection's `schema.json` and deploy.
4. Select **Create token** and copy the address and the token.
5. In BlogFast, open **Integrations**, select **Connect** on the Strapi card, and paste them.

The full guide is at [getblogfast.com/docs/integrations/strapi](https://getblogfast.com/docs/integrations/strapi).

### Let BlogFast unpublish articles (optional)

Strapi's API tokens cannot unpublish an entry. To allow it, open **Settings**, then **Admin Tokens**, and create a token with **Read** and **Publish** on your blog collection under **Content Manager**. Paste it in BlogFast's **Admin token** field. The plugin does not create or revoke this token.

## Disconnect

Select **Disconnect** on the plugin's page before you uninstall the plugin. This revokes the token. Your articles stay in Strapi.

The plugin finds its token by the name **BlogFast plugin**. If you rename the token, revoke it yourself in **Settings**, then **API Tokens**.

## Privacy and security

- The plugin sends nothing anywhere. It has no tracking and makes no external requests. You copy the token yourself.
- It does not store the token. Strapi keeps a hash of it, and an encrypted copy if you set `admin.secrets.encryptionKey`, as it does for every API token.
- Its three routes accept only a super admin who is signed in to the admin panel. API tokens and admin tokens are refused.

## Get help or report an issue

Open an issue on [GitHub](https://github.com/Mohith-Kumar28/blogfast-strapi-plugin/issues) or write to [support@getblogfast.com](mailto:support@getblogfast.com) with your Strapi version and what you saw. Do not send your token.

BlogFast is not affiliated with or endorsed by Strapi.
