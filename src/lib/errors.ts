import i18n from './i18n'

type ErrorLike = { message?: string; code?: string; status?: number; name?: string }

/** Turns Supabase / network / Edge Function errors into a human EN/UR sentence (§13). */
export function errorMessage(err: unknown): string {
  const e = (err ?? {}) as ErrorLike
  const code = e.code ?? ''
  const msg = e.message ?? ''

  if (!navigator.onLine || /failed to fetch|networkerror|load failed/i.test(msg)) {
    return i18n.t('errors.network')
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) {
    return i18n.t('errors.invalidLogin')
  }
  if (
    code === 'over_request_rate_limit' ||
    code === 'over_email_send_rate_limit' ||
    e.status === 429
  ) {
    return i18n.t('errors.tooMany')
  }
  if (code === 'weak_password') return i18n.t('errors.weakPassword')
  if (code === 'same_password') return i18n.t('errors.samePassword')
  if (msg === 'gym_read_only') return i18n.t('errors.rpc.gym_read_only')
  if (code === '42501' || /super_admin_only|permission denied|row-level security/i.test(msg)) {
    return i18n.t('errors.notAllowed')
  }
  if (code === 'slug_taken' || /gyms_slug_key/.test(msg)) return i18n.t('errors.slugTaken')
  if (/client_requests_waiting_email/.test(msg)) return i18n.t('errors.clientWaiting')
  if (code === 'email_taken') return i18n.t('errors.emailTaken')
  if (code === 'invalid_input') return i18n.t('errors.invalidInput')
  // PostgREST: the RPC is not in the database yet (a migration was not run)
  if (code === 'PGRST202') return i18n.t('errors.dbUpdateNeeded')
  // RPCs raise short snake_case codes (e.g. freeze_limit_exceeded) → errors.rpc.*
  if (/^[a-z_]+$/.test(msg) && i18n.exists(`errors.rpc.${msg}`)) {
    return i18n.t(`errors.rpc.${msg}` as never)
  }
  if (code === '23514') return i18n.t('errors.invalidInput')
  return i18n.t('errors.generic')
}

/**
 * Rethrows an Edge Function error as a FunctionError carrying the `{ error: code }`
 * from its JSON body, so `functionErrorMessage` can translate it.
 */
export async function readFunctionError(err: unknown, name: string): Promise<never> {
  // By name, not instanceof: importing supabase-js here would weigh on the login page (§12).
  if (err instanceof Error && err.name === 'FunctionsHttpError') {
    const res = (err as Error & { context: Response }).context
    if (res.status === 404) throw new FunctionError('function_missing', name)
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string }
    throw new FunctionError(body.error ?? 'generic', body.message ?? res.statusText)
  }
  // FunctionsFetchError: usually the function is not deployed (CORS on a 404) or offline
  if (err instanceof Error && err.name === 'FunctionsFetchError' && navigator.onLine) {
    throw new FunctionError('function_missing', name)
  }
  throw err
}

export class FunctionError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'FunctionError'
  }
}

export function functionErrorMessage(err: unknown): string {
  if (err instanceof FunctionError && err.code === 'function_missing') {
    return i18n.t('errors.functionMissing', { name: err.message })
  }
  return errorMessage(err)
}
