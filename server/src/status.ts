import type { Collection } from "./check";

export interface Article {
  id: string;
  title: string;
  live: boolean;
  updatedAt: string;
}

/** What `GET /blogfast/status` answers, and the settings page shows. */
export interface Status {
  address: string;
  /** Whether the Content-Type Builder can change schemas here (`strapi develop`). */
  canEditSchema: boolean;
  collections: Collection[];
  token: { uid: string | null; lastUsedAt: string | null } | null;
  articles: Article[];
}
