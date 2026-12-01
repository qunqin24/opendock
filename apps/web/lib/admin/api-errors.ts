import { useTranslations } from 'next-intl'
import type { AdminMessages } from '@/i18n/admin'
import { ApiError } from '@/lib/admin/api'

/** English texts the API sends (`fail(status, text)` in app/api) -> message key. */
type ServerKey = keyof AdminMessages['errors']['server']

const SERVER_ERRORS: Record<string, ServerKey> = {
  'The database is not configured.': 'databaseNotConfigured',
  'Sign in required.': 'signInRequired',
  'Admins only.': 'adminsOnly',
  'Change your password first.': 'changePasswordFirst',
  'Too many attempts. Try again in 15 minutes.': 'tooManyAttempts',
  'Username and password are required.': 'credentialsRequired',
  'Wrong username or password.': 'wrongCredentials',
  'Current and new password are required.': 'passwordsRequired',
  'The new password needs at least 10 characters.': 'passwordTooShort',
  'The new password must differ from the current one.': 'passwordSame',
  'The current password is wrong.': 'currentPasswordWrong',
  'Expected a JSON body.': 'jsonBodyExpected',
  'No such plugin.': 'noSuchPlugin',
  'Unknown category.': 'unknownCategory',
  'Missing plugin name.': 'missingPluginName',
  'Select between 1 and 500 plugins.': 'bulkSelectionSize',
  'Unknown action.': 'unknownAction',
  'A run is already in progress.': 'jevRunInProgress',
  'No run in progress.': 'jevNoRun',
  'Set a Jev API key first.': 'jevKeyMissing',
  'The API key does not look valid.': 'jevKeyInvalid',
  'The endpoint must use https.': 'jevEndpointHttps',
  'The endpoint is not a valid URL.': 'jevEndpointInvalid',
  'The model id is not valid.': 'jevModelInvalid',
  'Concurrency must be a whole number from 1 to 32.': 'jevConcurrency',
  'Thresholds must be between 0 and 1.': 'jevThresholdRange',
  'A refresh is already running.': 'refreshRunning',
  'No refresh is running.': 'refreshNotRunning',
  'The hour must be from 0 to 23.': 'refreshHour',
  'The minute must be from 0 to 59.': 'refreshMinute',
  'The GitHub token does not look valid.': 'githubTokenInvalid',
  'Set a GitHub token first.': 'githubTokenMissing',
  'Translations are already running.': 'translationsRunning',
  'Wait for the data refresh to finish.': 'translationsWaitRefresh',
  'Wait for the description translation to finish.': 'refreshWaitTranslations',
  'No translation is running.': 'translationsNotRunning',
  'Unknown language.': 'unknownLanguage',
  'No such report.': 'noSuchReport',
  'This report was already handled.': 'reportHandled',
  'Give the key a name.': 'apiKeyName',
  'No such key.': 'noSuchApiKey',
  'Unknown scope.': 'apiKeyScope',
  'This needs a signed-in admin, not an API key.': 'keyNotAllowed',
  'The admin who created this key no longer exists.': 'keyOwnerGone',
  'The script URL is not valid.': 'analyticsUrl',
  'The script URL must use https.': 'analyticsHttps',
  'The website ID must be the UUID Umami shows.': 'analyticsId',
  'Domains must be host names separated by commas.': 'analyticsDomains',
  'No such request.': 'noSuchRequest',
  'No such submission.': 'noSuchSubmission',
  'This submission was already decided.': 'submissionDecided',
  'This request was already decided.': 'requestDecided',
  'No such refresh run.': 'noSuchRefreshRun',
  'The "not a plugin" threshold must not be above the "review" threshold.': 'jevThresholdOrder',
}

export type ErrorTranslator = ReturnType<typeof useTranslations<'admin.errors'>>

/**
 * Text for an error in the admin's language. API errors are mapped from the
 * server's English text; anything else falls back to `fallback` (a message key)
 * or the generic message.
 */
export function describeError(
  t: ErrorTranslator,
  error: unknown,
  fallback: 'generic' | 'signInFailed' | 'unknown' = 'generic'
): string {
  if (error instanceof ApiError) {
    if (error.kind === 'network') return t('network')
    if (error.kind === 'http') return t('http', { status: error.status })
    const key = SERVER_ERRORS[error.message]
    if (key) return t(`server.${key}`)
    return error.message
  }
  return t(fallback)
}

/** Hook form of `describeError` for components. */
export function useDescribeError() {
  const t = useTranslations('admin.errors')
  return (error: unknown, fallback?: 'generic' | 'signInFailed' | 'unknown') =>
    describeError(t, error, fallback)
}
