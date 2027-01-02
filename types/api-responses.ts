/**
 * API Response Types
 *
 * These define the HTTP API contract with clean, camelCase field names
 * independent of SharePoint column names and internal domain types.
 */

import type { SessionLimits } from '../backend/services/data-layer';
import type { TemplateContext } from './email-template';

export type MediaStatus = 'none' | 'allPrivate' | 'noCover' | 'coverPrivate' | 'public'

export interface SessionStats {
  count: number
  hours: number
  new?: number
  child?: number
  regular?: number
  cancelledRegular?: number
  eventbrite?: number
  media?: number
  /** Pre-computed from media folder privacy and cover selection — used by sessions list Media filter. */
  mediaStatus?: MediaStatus
}

export interface GroupRegularResponse {
  profileId: number;
  name: string;
  slug: string;
  hours: number;       // rolling-year hours for this group
  isRegular: boolean;
  regularId?: number;           // present if isRegular is true
  accompanyingAdultId?: number; // present if this regular is a child (profile ID of the adult)
}

export interface GroupResponse {
  id: number;
  key: string;
  displayName?: string;
  description?: string;
  eventbriteSeriesId?: string;
  regularsCount: number;
  regulars: GroupRegularResponse[];
  isCurrentUserRegular?: boolean;
}

export interface ProjectResponse {
  id: number;
  key: string;
  displayName?: string;
  description?: string;
  /** One of the Projects list's Status choices; absent when not set */
  status?: string;
  metadata?: Array<{ label: string; termGuid: string }>;
}

export interface ProjectDetailResponse extends ProjectResponse {
  stats: { sessions: number; hours: number };
  sessions: SessionResponse[];
  /** Open the Projects list item in SharePoint (metadata). */
  sharePointItemUrl: string;
  /** Open Projects/{key}/ in the Documents library when the folder exists. */
  sharePointFolderUrl?: string;
}

export interface ProjectAttachmentResponse {
  id: string;
  name: string;
  /** Stable app URL — served via /projects/:key/docs/{slug-path} (no SharePoint login). */
  url: string;
}

export interface SessionResponse {
  id: number;
  displayName?: string;
  description?: string;
  date: string;
  groupId?: number;
  groupKey?: string;
  groupName?: string;
  groupDescription?: string;
  limits: SessionLimits;
  stats: SessionStats;
  regularsCount?: number;
  mediaCount?: number;
  coverUrl?: string;
  financialYear: string;
  isBookable: boolean;
  eventbriteEventId?: string;
  metadata?: Array<{ label: string; termGuid: string }>;
  projectId?: number;
  projectKey?: string;
  projectTitle?: string;
}

/** Microsoft Tracker role implied by Profile User + TRACKER_ADMIN_USERS — only on trusted responses. */
export type TrackerAccess = 'none' | 'checkin' | 'admin';

/** GET /api/profiles: the profiles, and the financial years any Profile has hours or sessions in. */
export interface ProfileListResponse {
  success: boolean;
  count: number;
  data: ProfileResponse[];
  /** FY keys (e.g. FY2024) from Profile Stats, plus the current FY, oldest first. */
  financialYears: string[];
}

export interface ProfileResponse {
  id: number;
  slug: string;
  name?: string;
  email?: string;
  user?: string;
  /** Present for admin/check-in callers only — who has Microsoft Tracker access for this volunteer. */
  trackerAccess?: TrackerAccess;
  isGroup: boolean;
  isMember: boolean;
  cardStatus?: string;
  hoursLastFY: number;
  hoursThisFY: number;
  hoursAll: number;
  sessionsLastFY: number;
  sessionsThisFY: number;
  sessionsAll: number;
  records?: Array<{ type: string; state: string }>;
  warnings?: Array<{ text: string; url?: string }>;
}

export interface ProfileEntryResponse {
  isMember?: boolean;
  cardStatus?: string;
  isDofE?: boolean;
  isFirstAiderAvailable?: boolean;
  noPhoto?: boolean;
  id: number;
  date: string;
  groupKey?: string;
  groupName?: string;
  sessionName?: string;
  count: number;
  hours: number;
  checkedIn: boolean;
  notes?: string;
  accompanyingAdultId?: number;
  financialYear: string;
  cancelled?: string;
  labels?: string[];
  isNew?: boolean;
  eventbriteAttendeeId?: string;
}

export interface ProfileGroupHours {
  groupId: number;
  groupKey: string;
  groupName: string;
  hoursThisFY: number;
  hoursLastFY: number;
  hoursAll: number;
  hoursRolling: number; // rolling year (today − 1 year) hours for this group
  isRegular: boolean;
  regularId?: number;
}

/** A Record as the app shows it. */
export interface RecordResponse {
  id: number;
  /** The Record's Type, from its State. */
  type: string;
  /** The States list item (absent if the Record has no State). */
  stateId?: number;
  /** The State's Name: what Add and Edit offer, filters list and the rules match on. */
  stateName: string;
  /** What the Record shows on the day it's read: the configured label. */
  label: string;
  /** The style for that label; absent = Default (sand). */
  style?: import('./record-state').RecordStateStyle;
  /** The Record's date (YYYY-MM-DD). */
  date: string;
  /** Milliseconds used to order decisions on the same day. */
  decisionTime?: number;
  displayDate?: string;
  start?: string;
  end?: string;
  subtype?: string;
  notes?: string;
}

/** A Record on the Records page, with the Profile it belongs to. */
export interface RecordListItemResponse extends RecordResponse {
  profileEmail?: string;
  profileId?: number;
  profileName?: string;
  profileSlug?: string;
}

/** GET /api/records: every Record. */
export interface RecordListResponse {
  success: boolean;
  count: number;
  data: RecordListItemResponse[];
}

export interface ProfileDetailResponse {
  id: number;
  slug: string;
  name?: string;
  emails: string[];
  consentEmails: string[];
  matchName?: string;
  user?: string;
  /** Trusted Microsoft callers only. */
  trackerAccess?: TrackerAccess;
  isGroup: boolean;
  isMember?: boolean;
  cardStatus?: string;
  /** The Profile's current DofE Record is Active (record-rules.ts); shown as an icon on its entries. */
  isDofE?: boolean;
  hoursLastFY: number;
  hoursThisFY: number;
  hoursAll: number;
  groupHours: ProfileGroupHours[];
  regularCount: number;
  entries: ProfileEntryResponse[];
  wrapTrailHours?: TagHoursItem[];
  records?: RecordResponse[];
  linkedProfiles?: Array<{ id: number; slug: string; name: string }>;
  warnings?: Array<{ text: string; url?: string }>;
}

export interface GroupDetailResponse {
  id: number;
  key: string;
  displayName?: string;
  description?: string;
  eventbriteSeriesId?: string;
  regulars: GroupRegularResponse[];
  isCurrentUserRegular?: boolean;
  financialYear: string;
  stats: {
    sessions: number;
    hours: number;
    newVolunteers: number;
    children: number;
    totalVolunteers: number;
  };
  sessions: SessionResponse[];
}

export interface EntryResponse {
  id: number;
  profileId?: number;
  volunteerName?: string;
  volunteerSlug?: string;
  isGroup: boolean;
  isMember: boolean;
  cardStatus?: string;
  profileWarning?: boolean;
  count: number;
  hours: number;
  checkedIn: boolean;
  notes?: string;
  accompanyingAdultId?: number;
  cancelled?: string;          // ISO datetime if booking was cancelled
  email?: string;              // only present for check-in tier users (admin/check-in)
  /** Trusted Microsoft callers only. */
  trackerAccess?: TrackerAccess;
  labels?: string[];
  isNew?: boolean;             // profile.stats.sessionIds[0] === this session
  noPhoto?: boolean;
  isFirstAiderAvailable?: boolean;
  isDofE?: boolean;
  eventbriteAttendeeId?: string; // present when entry originated from Eventbrite
}

export interface SessionDetailResponse {
  id: number;
  displayName?: string;
  description?: string;
  date: string;
  /** Start time HH:MM (24-hour clock); defaults to 09:30 when SharePoint Time is unset */
  time: string;
  /** Session duration in hours; defaults to 3 when SharePoint Length is unset */
  length: number;
  groupId?: number;
  groupName?: string;
  groupDescription?: string;
  projectId?: number;
  projectKey?: string;
  projectTitle?: string;
  limits: SessionLimits;
  storedLimits: SessionLimits;
  stats: SessionStats;
  financialYear: string;
  isBookable: boolean;
  eventbriteEventId?: string;
  groupEventbriteSeriesId?: string;
  metadata?: Array<{ label: string; termGuid: string }>;
  regularsCount?: number;
  coverMediaId: number | null;
  statsRaw: string | null;
  entries: EntryResponse[];
  nextSession?: string;
  // Per-user status — only present when request is authenticated and user has a profile
  isRegistered?: boolean;
  isAttended?: boolean;
  isRegular?: boolean;
  isRepeat?: boolean;         // has attended DTV before and is not a regular for this group
  userIsNew?: boolean;        // #New tag present on the user's entry for this session
  userEntryId?: number;       // entry ID for this user on this session (when isRegistered or cancelled)
  userProfileId?: number;     // profile ID of the authenticated viewer (needed for self-service Book POST)
}

export interface EntryDetailResponse {
  id: number;
  volunteerName?: string;
  volunteerSlug?: string;
  volunteerEmail?: string;
  volunteerEmails?: string[];
  volunteerEntryCount: number;
  isGroup: boolean;
  hoursLastFY: number;
  hoursThisFY: number;
  count: number;
  hours: number;
  checkedIn: boolean;
  notes?: string;
  accompanyingAdultId?: number;
  date: string;
  groupKey?: string;
  groupName?: string;
  sessionDisplayName?: string;
  hasPrivacyConsent?: boolean;
  labels?: string[];
}

export interface FYStatsResponse {
  activeGroups: number;
  sessions: number;
  hours: number;
  volunteers: number;
  financialYear: string;
  label: string;
  /** Hours from fully-completed months only (excludes current partial month) */
  completedHours?: number;
  /** Predicted full-year total: completedHours + prev year's remaining months */
  predictedHours?: number;
}

export interface StatsResponse {
  thisFY: FYStatsResponse;
  lastFY: FYStatsResponse;
}

export type StatsHistoryResponse = FYStatsResponse[];

export interface RecentSignupResponse {
  id: number;
  volunteerName: string;
  volunteerSlug?: string;
  date: string;
  groupKey: string;
  groupName: string;
  notes?: string;
  checkedIn: boolean;
  hours: number;
  count: number;
  isGroup?: boolean;
  isMember?: boolean;
  cardStatus?: string;
  hasProfileWarning?: boolean;
  accompanyingAdultId?: number;
  cancelled?: string;
  labels?: string[];
  isNew?: boolean;
  noPhoto?: boolean;
  isFirstAiderAvailable?: boolean;
  isDofE?: boolean;
  eventbriteAttendeeId?: string;
}

export interface EntryListItemResponse {
  isFirstAiderAvailable?: boolean;
  noPhoto?: boolean;
  id: number;
  profileId?: number;
  volunteerName?: string;
  volunteerSlug?: string;
  date: string;
  groupKey: string;
  groupName: string;
  notes?: string;
  checkedIn: boolean;
  hours: number;
  isNew?: boolean;
  count: number;
  isGroup: boolean;
  isMember?: boolean;
  cardStatus?: string;
  isDofE?: boolean;
  hasProfileWarning?: boolean;
  hasAccompanyingAdult: boolean;
  accompanyingAdultId?: number;
  cancelled?: string;
  labels?: string[];
  eventbriteAttendeeId?: string;
  /** Trusted Microsoft callers only (entries list admin page). */
  trackerAccess?: TrackerAccess;
}

export interface TagHoursItem {
  label: string;      // full colon-path e.g. "DH:Corkscrew:Top"
  hours: number;      // aggregated hours (includes all descendant tags)
  depth: number;      // 0 = root, 1 = first child, etc.
  termGuid?: string;  // SharePoint Term Store GUID (used for sessions page ?tag= filter)
}

export type TagHoursResponse = TagHoursItem[];

export interface DocsTreeNode {
  name: string;
  slug: string;
  type: 'folder' | 'file';
  url?: string;
  /** SharePoint drive item id — present on project file nodes (admin delete). */
  id?: string;
  children?: DocsTreeNode[];
}

export interface EntryUploadContextResponse {
  entryId: number;
  sessionId: number;
  sessionName: string;
  date: string;        // YYYY-MM-DD
  groupKey: string;
  groupName: string;
  profileName: string;
  /** True when this uploader's files are saved as public (admin/check-in). */
  uploadsPublicDefault: boolean;
}

/** GET /api/eventbrite/unmatched-events: a live DTV Eventbrite event not linked to a session. */
export interface UnmatchedEventResponse {
  eventId: string
  name: string
  /** YYYY-MM-DD, UK time */
  date: string
  /** HH:MM, UK time */
  time: string
  /** Hours; null if Eventbrite gave no end time */
  length: number | null
  /** Eventbrite's short summary */
  summary: string | null
  /** Set for events with several dates (an Eventbrite series) */
  seriesId: string | null
}

/** GET /api/templates: an email template, as listed. */
export interface TemplateResponse {
  id: number
  title: string
  context: TemplateContext
  /** Handlebars source, as in the Templates list */
  subject: string
  /** Handlebars source of the plain-text version */
  text: string
}

/** GET /api/templates/:id: a template with a preview rendered from made-up data for its context. */
export interface TemplateDetailResponse extends TemplateResponse {
  /** Handlebars source of the HTML version (wrapped in templates/email/base.hbs when sent) */
  html: string
  preview: { subject: string; html: string; text: string }
}
