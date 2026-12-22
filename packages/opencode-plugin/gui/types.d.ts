// The shapes the Desktop page reads; only the type check uses this file.

export type CatalogEntry = { name: string; title: string; description: string | null; keywords: string[]; category: string;
  owner: string | null; avatar?: string | null; version: string | null; stars: number; downloadsMonth: number | null;
  score: number; opencode: "v1" | "v2" | "both" | null; surfaces?: string[]; desktop?: boolean;
  health: "ok" | "warn" | "danger"; official?: boolean; deprecated?: boolean; archived?: boolean;
  updatedAt?: string | null; installable: "yes" | "unknown" | "no" };
export type Category = { id: string; name: string; count: number };
export type Catalog = { categories: Category[]; plugins: CatalogEntry[] };
export type PluginDetail = Omit<CatalogEntry, "category"> & { category: { id: string; name: string }; url: string;
  npm?: string | null; repository?: string | null; homepage?: string | null; license: string | null;
  forks?: number | null; openIssues?: number | null; createdAt?: string | null;
  healthLabel: string; healthReasons: string[]; install: { spec: string; compatibility: string } | null;
  recentVersions?: { version: string; published: string }[];
  readme?: { html: string; language: string | null } | null };
export type AuthorDetail = { login: string; avatar: string | null; github: boolean; profileUrl: string; url: string;
  name: string | null; bio: string | null; company: string | null; location: string | null; website: string | null;
  stars: number; downloadsMonth: number; plugins: CatalogEntry[] };
export type InstalledPlugin = { name: string; target: string; version: string | null; outdated: boolean;
  status: "active" | "failed" | "configured"; error: string | null; project: boolean;
  file?: string; cli?: boolean; unlisted?: boolean };
export type Filter = "all" | "installed" | "updates";
export type Compat = "all" | "v2" | "v1" | "desktop";
export type Sort = "score" | "downloads" | "stars" | "updated" | "name";
export type Layout = "list" | "grid";
export type View = { kind: "plugin"; name: string } | { kind: "author"; login: string };
export type ReadmeImage = { src: string; alt: string; href: string | null; width: number | null; height: number | null };
export type ReadmePart = { markdown: string } | { images: ReadmeImage[] };
/** A change to what is installed: `versions` is what an update started from. */
export type Change = { kind: "install" | "remove" | "update"; names: string[]; scope?: "global" | "project"; versions?: Record<string, string | null> };
/** What is on screen, to come back to after a reload. */
export type Place = { at: "market" | "installed"; market: View[]; installed: View[]; filter: Filter; category: string; compat: Compat; page: number; words: string };
export type Resume = { at: number; place: Place; change: Change | null; said: string | null };
