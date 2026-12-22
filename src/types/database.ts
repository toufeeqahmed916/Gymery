/**
 * Database types in the shape `supabase gen types typescript` produces.
 *
 * Hand-maintained for the tables/functions the client uses so far. Once the
 * Supabase CLI is installed, `npm run db:types` regenerates this whole file
 * (same shape, so nothing else changes).
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type Timestamps = { created_at: string; updated_at: string }

export type GymStatus = 'active' | 'read_only' | 'suspended'
export type PlanTier = 'starter' | 'growth' | 'pro'
export type PaymentMethod = 'cash' | 'jazzcash' | 'easypaisa' | 'bank' | 'raast' | 'other'

export type GymSettings = {
  expiring_days: number
  inactive_days: number
  reminder_days: number[]
  block_expired_checkin: boolean
  digit_grouping: 'lakh' | 'international'
  payment_accounts: string
  language: 'en' | 'ur'
}

type ProfileRow = Timestamps & {
  id: string
  full_name: string | null
  phone: string | null
  language: 'en' | 'ur'
  theme: 'light' | 'dark'
  must_change_password: boolean
  is_super_admin: boolean
}

type GymRow = Timestamps & {
  id: string
  owner_id: string
  name: string
  slug: string
  logo_url: string | null
  city: string | null
  address: string | null
  phone: string | null
  whatsapp_phone: string | null
  timings: Json
  weekly_off: number[]
  receipt_prefix: string
  receipt_footer: string | null
  timezone: string
  settings: Json
  plan_tier: PlanTier
  subscription_end: string
  status: GymStatus
  setup_done: boolean
  is_demo: boolean
  last_active_at: string | null
}

type PlatformPaymentRow = {
  id: string
  gym_id: string
  amount: number
  method: PaymentMethod
  period_from: string
  period_to: string
  note: string | null
  created_at: string
  created_by: string | null
}

type AdminActionRow = {
  id: string
  actor_id: string
  gym_id: string | null
  action: string
  details: Json
  created_at: string
}

export type AdminGymRow = {
  id: string
  name: string
  slug: string
  city: string | null
  address: string | null
  phone: string | null
  whatsapp_phone: string | null
  logo_url: string | null
  plan_tier: PlanTier
  subscription_end: string
  status: GymStatus
  is_demo: boolean
  setup_done: boolean
  last_active_at: string | null
  created_at: string
  owner_id: string
  owner_name: string | null
  owner_email: string
  owner_phone: string | null
  owner_must_change_password: boolean
  members_count: number
  last_payment_at: string | null
  last_payment_amount: number | null
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow
        Insert: never
        Update: Partial<Pick<ProfileRow, 'full_name' | 'phone' | 'language' | 'theme'>>
        Relationships: []
      }
      gyms: {
        Row: GymRow
        Insert: never
        Update: Partial<
          Pick<
            GymRow,
            | 'name'
            | 'logo_url'
            | 'city'
            | 'address'
            | 'phone'
            | 'whatsapp_phone'
            | 'timings'
            | 'weekly_off'
            | 'receipt_prefix'
            | 'receipt_footer'
            | 'settings'
            | 'setup_done'
            | 'last_active_at'
          >
        >
        Relationships: []
      }
      platform_payments: {
        Row: PlatformPaymentRow
        Insert: never
        Update: never
        Relationships: []
      }
      admin_actions: {
        Row: AdminActionRow
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      is_super_admin: { Args: never; Returns: boolean }
      rpc_password_changed: { Args: never; Returns: undefined }
      admin_list_gyms: { Args: never; Returns: AdminGymRow[] }
      admin_platform_stats: { Args: never; Returns: Json }
      admin_gym_payments: { Args: { p_gym_id: string }; Returns: PlatformPaymentRow[] }
      admin_export_gym: { Args: { p_gym_id: string }; Returns: Json }
      admin_set_gym_status: {
        Args: { p_gym_id: string; p_status: GymStatus; p_note?: string }
        Returns: GymRow
      }
      admin_record_subscription: {
        Args: {
          p_gym_id: string
          p_amount: number
          p_method: PaymentMethod
          p_period_from: string
          p_period_to: string
          p_note?: string
        }
        Returns: GymRow
      }
      admin_update_gym: {
        Args: {
          p_gym_id: string
          p_name: string
          p_slug: string
          p_city: string
          p_address: string
          p_phone: string
          p_whatsapp_phone: string
          p_plan_tier: PlanTier
          p_subscription_end: string
          p_owner_name: string
          p_owner_phone: string
        }
        Returns: GymRow
      }
    }
    Enums: {
      gym_status: GymStatus
      plan_tier: PlanTier
      payment_method: PaymentMethod
    }
    CompositeTypes: { [_ in never]: never }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
