import { createRouter, createWebHistory } from 'vue-router'
import { ensureAuth, user } from '../composables/useAuth'
import { can, type Permission } from '../../../types/permissions'
import { WRAP_PATH } from '../../../types/wrap'

declare module 'vue-router' {
  interface RouteMeta {
    requiresTrusted?: boolean  // Microsoft trusted: Admin or Check-In
    requiresAdmin?: boolean    // Admin only
    requiresAuth?: boolean     // Any authenticated user (self-service included)
    permission?: Permission    // Roles with this permission (types/permissions.ts)
  }
}
import HomePage from '../pages/HomePage.vue'
import GroupListPage from '../pages/GroupListPage.vue'
import PrivacyPage from '../pages/PrivacyPage.vue'
import TermsPage from '../pages/TermsPage.vue'
import LoginPage from '../pages/LoginPage.vue'
import GroupDetailPage from '../pages/GroupDetailPage.vue'
import SessionDetailPage from '../pages/SessionDetailPage.vue'
import SessionListPage from '../pages/SessionListPage.vue'
import AdminPage from '../pages/AdminPage.vue'
import EntriesPage from '../pages/EntriesPage.vue'
import ProfileListPage from '../pages/ProfileListPage.vue'
import ProfileDetailPage from '../pages/ProfileDetailPage.vue'
import ProjectListPage from '../pages/ProjectListPage.vue'
import ProjectDetailPage from '../pages/ProjectDetailPage.vue'
import DocsPage from '../pages/DocsPage.vue'
import TemplateListPage from '../pages/TemplateListPage.vue'
import TemplateDetailPage from '../pages/TemplateDetailPage.vue'

// Path builders — colocated with route definitions so URL structure has one home.
// Import these wherever a link to an entity is needed; never construct URLs inline.
export const sessionPath = (groupKey: string, date: string) => `/sessions/${groupKey}/${date}`
export const groupsPath = () => '/groups'
export const groupPath = (key: string) => `/groups/${key}`
export const templatesPath = () => '/templates'
/**
 * The Records page; with a Profile, filtered to that Profile's Records (its name shows in the
 * filter chip), and with a type too, to that Profile's Records of the Type (its archive).
 */
export const recordsPath = (profile?: { id: number; name?: string; type?: string }) => {
  if (!profile) return '/records'
  const type = profile.type ? `&type=${encodeURIComponent(profile.type)}` : ''
  return `/records?profileId=${profile.id}&profileName=${encodeURIComponent(profile.name ?? '')}${type}`
}
export const templatePath = (id: number) => `/templates/${id}`
export const projectsPath = () => '/projects'
export const projectPath = (key: string) => `/projects/${key}`
export const projectUploadPath = (key: string) => `/projects/${key}/upload`
export const projectDocPath = (projectKey: string, ...slugSegments: string[]) =>
  `/projects/${projectKey}/docs/${slugSegments.join('/')}`
export const sessionsPath = () => '/sessions'
export const profilesPath = () => '/profiles'
export const profilePath = (slug: string) => `/profiles/${slug}`
export const addEntryPath = (groupKey: string, date: string) => `/sessions/${groupKey}/${date}/add-entry`
export const entryPath = (id: number) => `/entries/${id}`
export const entriesPath = () => '/entries'
export const toolsPath = () => '/tools'
export const consentPath = (slug: string) => `/profiles/${slug}/consent`
export const uploadPath  = (entryId: number) => `/upload?entryId=${entryId}`
export const docsPath = () => '/docs'
export const docsSectionPath = (...segments: string[]) =>
  segments.length ? `/docs/${segments.join('/')}` : '/docs'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior: (to, from) => to.path === from.path ? false : { top: 0 },
  routes: [
    { path: '/', component: HomePage },
    { path: '/groups', component: GroupListPage },
    { path: '/groups/:key', component: GroupDetailPage },
    { path: '/projects', component: ProjectListPage },
    { path: '/projects/:key', component: ProjectDetailPage },
    {
      path: '/projects/:key/upload',
      component: () => import('../pages/ProjectUploadPage.vue'),
      meta: { permission: 'uploadProjects' },
    },
    { path: '/sessions', component: SessionListPage },
    { path: '/sessions/:groupKey/:date', component: SessionDetailPage },
    { path: '/privacy', component: PrivacyPage },
    { path: '/terms', component: TermsPage },
    { path: '/docs', component: DocsPage },
    { path: '/docs/:pathMatch(.*)*', component: DocsPage },
    { path: '/login', component: LoginPage },
    { path: WRAP_PATH, component: () => import('../pages/WrapPage.vue') },
    { path: '/entries', component: EntriesPage, meta: { requiresAdmin: true } },
    { path: '/records', component: () => import('../pages/RecordsPage.vue'), meta: { permission: 'viewRecords' } },
    { path: '/admin', redirect: '/tools' },
    { path: '/tools', component: AdminPage },
    { path: '/not-found', component: () => import('../pages/NotFoundPage.vue') },
    { path: '/forbidden', component: () => import('../pages/ForbiddenPage.vue') },
    { path: '/profiles', component: ProfileListPage, meta: { requiresTrusted: true } },
    { path: '/templates', component: TemplateListPage, meta: { permission: 'viewTemplates' } },
    { path: '/templates/:id', component: TemplateDetailPage, meta: { permission: 'viewTemplates' } },
    { path: '/profiles/:slug', component: ProfileDetailPage, meta: { requiresAuth: true } },
    { path: '/profiles/:slug/consent', component: () => import('../pages/ConsentPage.vue'), meta: { requiresAuth: true } },
    { path: '/upload', component: () => import('../pages/UploadPage.vue') },
    { path: '/sandbox', component: () => import('../pages/sandbox/SandboxIndex.vue') },
    { path: '/sandbox/app-button', component: () => import('../pages/sandbox/SandboxAppButton.vue') },
    { path: '/sandbox/action-bars', component: () => import('../pages/sandbox/SandboxActionBars.vue') },
    { path: '/sandbox/modals', component: () => import('../pages/sandbox/SandboxModals.vue') },
    { path: '/sandbox/modal-layout', component: () => import('../pages/sandbox/SandboxModalLayout.vue') },
    { path: '/sandbox/colour-palette', component: () => import('../pages/sandbox/SandboxColourPalette.vue') },
    { path: '/sandbox/icons', component: () => import('../pages/sandbox/SandboxIcons.vue') },
    { path: '/sandbox/font-stack', component: () => import('../pages/sandbox/SandboxFontStack.vue') },
    { path: '/sandbox/form-components', component: () => import('../pages/sandbox/SandboxFormComponents.vue') },
    { path: '/sandbox/calendar-widget', component: () => import('../pages/sandbox/SandboxCalendarWidget.vue') },
    { path: '/sandbox/layout-columns', component: () => import('../pages/sandbox/SandboxLayoutColumns.vue') },
    { path: '/sandbox/concertina-layout', component: () => import('../pages/sandbox/SandboxConcertinaLayout.vue') },
    { path: '/sandbox/fy-bar-chart', component: () => import('../pages/sandbox/SandboxFyBarChart.vue') },
    { path: '/sandbox/term-cloud', component: () => import('../pages/sandbox/SandboxTermCloud.vue') },
    { path: '/sandbox/media-card', component: () => import('../pages/sandbox/SandboxMediaCard.vue') },
    { path: '/sandbox/media-carousel', component: () => import('../pages/sandbox/SandboxMediaCarousel.vue') },
    { path: '/sandbox/session-card', component: () => import('../pages/sandbox/SandboxSessionCard.vue') },
    { path: '/sandbox/session-next-action', component: () => import('../pages/sandbox/SandboxSessionNextAction.vue') },
    { path: '/sandbox/group-card', component: () => import('../pages/sandbox/SandboxGroupCard.vue') },
    { path: '/sandbox/entry-card', component: () => import('../pages/sandbox/SandboxEntryCard.vue') },
    { path: '/sandbox/entry-list', component: () => import('../pages/sandbox/SandboxEntryList.vue') },
    { path: '/sandbox/entry-icon-picker', component: () => import('../pages/sandbox/SandboxEntryIconPicker.vue') },
    { path: '/sandbox/filter-components', component: () => import('../pages/sandbox/SandboxFilterComponents.vue') },
    { path: '/sandbox/session-term-list', component: () => import('../pages/sandbox/SandboxSessionTermList.vue') },
    { path: '/sandbox/profile-record-list', component: () => import('../pages/sandbox/SandboxProfileRecordList.vue') },
    { path: '/sandbox/profile-warnings', component: () => import('../pages/sandbox/SandboxProfileWarnings.vue') },
    { path: '/sandbox/profile-linked-accounts', component: () => import('../pages/sandbox/SandboxProfileLinkedAccounts.vue') },
    { path: '/sandbox/profile-list-item', component: () => import('../pages/sandbox/SandboxProfileListItem.vue') },
    { path: '/sandbox/record-list-item', component: () => import('../pages/sandbox/SandboxRecordListItem.vue') },
    { path: '/sandbox/record-chip', component: () => import('../pages/sandbox/SandboxRecordChip.vue') },
    { path: '/sandbox/record-list-results', component: () => import('../pages/sandbox/SandboxRecordListResults.vue') },
    { path: '/sandbox/filter-chip', component: () => import('../pages/sandbox/SandboxFilterChip.vue') },
    { path: '/sandbox/profile-list-results', component: () => import('../pages/sandbox/SandboxProfileListResults.vue') },
    { path: '/sandbox/entry-list-item', component: () => import('../pages/sandbox/SandboxEntryListItem.vue') },
    { path: '/sandbox/entry-list-results', component: () => import('../pages/sandbox/SandboxEntryListResults.vue') },
    { path: '/sandbox/regular-list', component: () => import('../pages/sandbox/SandboxRegularList.vue') },
    { path: '/sandbox/regular-item', component: () => import('../pages/sandbox/SandboxRegularItem.vue') },
    { path: '/sandbox/flash-message', component: () => import('../pages/sandbox/SandboxFlashMessage.vue') },
    { path: '/sandbox/personal-prompt', component: () => import('../pages/sandbox/SandboxPersonalPrompt.vue') },
    { path: '/sandbox/personal-contribution', component: () => import('../pages/sandbox/SandboxPersonalContribution.vue') },
    { path: '/sandbox/login-page', component: () => import('../pages/sandbox/SandboxLoginPage.vue') },
    { path: '/sandbox/consent-page', component: () => import('../pages/sandbox/SandboxConsentPage.vue') },
    { path: '/sandbox/upload-page', component: () => import('../pages/sandbox/SandboxUploadPage.vue') },
    { path: '/sandbox/error-pages', component: () => import('../pages/sandbox/SandboxErrorPages.vue') },
    { path: '/:pathMatch(.*)*', component: () => import('../pages/NotFoundPage.vue') },
  ]
})

export async function authGuard(to: { path: string; meta: { requiresTrusted?: boolean; requiresAdmin?: boolean; requiresAuth?: boolean; permission?: Permission } }) {
  if (to.meta.permission) {
    await ensureAuth()
    if (!user.value) return '/not-found'
    if (!can(user.value.role, to.meta.permission)) return '/forbidden'
    return
  }

  if (to.meta.requiresTrusted || to.meta.requiresAdmin || to.meta.requiresAuth) {
    await ensureAuth()
    if (!user.value) return '/not-found'
    if (to.meta.requiresAdmin && user.value.role !== 'admin') return '/forbidden'
    if (to.meta.requiresTrusted && user.value.role === 'selfservice') return '/forbidden'
    return
  }

  if (!to.path.startsWith('/sandbox')) return
  if (import.meta.env.DEV) return
  await ensureAuth()
  if (user.value?.role !== 'admin') return '/'
}

router.beforeEach(authGuard)

