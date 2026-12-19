import { categoryNumbers } from "@/lib/work-categories";
import {
  createLoader,
  createSerializer,
  parseAsArrayOf,
  parseAsBoolean,
  parseAsInteger,
  parseAsNumberLiteral,
  parseAsIsoDate,
  parseAsString,
  parseAsStringLiteral,
  type inferParserType,
} from "nuqs/server";
import { STATUSES, SUBMISSION_TYPES } from "@/lib/forms/definitions";

export const VIEWS = ["all", ...SUBMISSION_TYPES] as const;
export type View = (typeof VIEWS)[number];

export const SORTS = ["newest", "oldest", "waiting", "follow_up"] as const;

/**
 * Everything about the inbox lives in the URL — the view, filters, search, page and the open record —
 * so any view can be bookmarked, shared, or reopened after a refresh. One definition serves the
 * server (page loading) and the browser (filter controls).
 */
export const inboxParams = {
  view: parseAsStringLiteral(VIEWS).withDefault("all"),
  status: parseAsArrayOf(parseAsStringLiteral(STATUSES)).withDefault([]),
  /** "me", "unassigned", or a user id. */
  assignee: parseAsString,
  q: parseAsString.withDefault(""),
  from: parseAsIsoDate,
  to: parseAsIsoDate,
  location: parseAsString,
  sector: parseAsString,
  categories: parseAsArrayOf(parseAsNumberLiteral(categoryNumbers)).withDefault([]),
  ready: parseAsBoolean.withDefault(false),
  cv: parseAsBoolean.withDefault(false),
  due: parseAsBoolean.withDefault(false),
  sort: parseAsStringLiteral(SORTS).withDefault("newest"),
  page: parseAsInteger.withDefault(1),
  /** The open record. */
  id: parseAsString,
};

export type InboxFilters = inferParserType<typeof inboxParams>;

export const loadInboxParams = createLoader(inboxParams);
export const serializeInbox = createSerializer(inboxParams);
