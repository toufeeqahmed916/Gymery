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
  /** Shown on the profile of members who referred someone (Phase 8). */
  referral_reward: string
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
  /** Agreed with the founder; months null = one-time (lifetime). */
  fee_amount: number | null
  fee_months: number | null
}

export type ClientRequestRow = {
  id: string
  gym_name: string
  slug: string
  city: string | null
  address: string | null
  gym_phone: string | null
  owner_name: string
  owner_email: string
  owner_phone: string
  fee_amount: number
  fee_months: number | null
  method: PaymentMethod
  note: string | null
  status: 'pending' | 'approved' | 'rejected'
  created_gym_id: string | null
  decided_at: string | null
  created_by: string | null
  created_at: string
}

type ClientRequestInput = Omit<
  ClientRequestRow,
  'id' | 'status' | 'created_gym_id' | 'decided_at' | 'created_by' | 'created_at'
>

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

export type MemberStatus = 'active' | 'expiring' | 'expired' | 'frozen'
export type Gender = 'male' | 'female' | 'other'
export type MembershipStatus = 'upcoming' | 'active' | 'expired' | 'cancelled'
export type InvoiceType = 'membership' | 'admission' | 'pt' | 'product' | 'other'
export type InvoiceStatus = 'pending' | 'partial' | 'paid' | 'overdue'
export type LeadSource = 'walk_in' | 'call' | 'instagram' | 'facebook' | 'referral' | 'other'
export type PlanTag = 'popular' | 'best_value'

type GymOwned = Timestamps & { id: string; gym_id: string; created_by: string | null }

export type LeadStage = 'new' | 'contacted' | 'trial' | 'joined' | 'lost'
export type ExpenseCategory =
  'rent' | 'electricity' | 'salaries' | 'equipment' | 'maintenance' | 'marketing' | 'other'

export type LeadRow = GymOwned & {
  name: string
  phone: string | null
  source: LeadSource
  interest: string | null
  budget: number | null
  stage: LeadStage
  next_follow_up: string | null
  trial_start: string | null
  trial_end: string | null
  converted_member_id: string | null
  notes: string | null
}

export type ExpenseRow = GymOwned & {
  category: ExpenseCategory
  amount: number
  spent_on: string
  note: string | null
  receipt_url: string | null
}

export type AddonRow = GymOwned & {
  name: string
  price: number
  active: boolean
}

export type PtPackageRow = GymOwned & {
  name: string
  sessions: number
  price: number
  validity_days: number
  active: boolean
}

export type PtSaleRow = GymOwned & {
  member_id: string
  package_id: string | null
  trainer_id: string | null
  invoice_id: string | null
  sessions_total: number
  sessions_used: number
  price: number
  start_date: string
  end_date: string | null
}

export type PtSessionRow = GymOwned & {
  pt_sale_id: string
  trainer_id: string | null
  session_at: string
  note: string | null
}

/** One day / meal of a plan: a title and one line per exercise or food. */
export type PlanBlock = { title: string; items: string[] }

export type WorkoutPlanRow = GymOwned & {
  member_id: string | null
  name: string
  days: Json
  active: boolean
}

export type DietPlanRow = GymOwned & {
  member_id: string | null
  name: string
  calories: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  meals: Json
  active: boolean
}

export type MeasurementRow = GymOwned & {
  member_id: string
  measured_on: string
  weight_kg: number | null
  body_fat: number | null
  chest: number | null
  waist: number | null
  arms: number | null
  photo_url: string | null
  note: string | null
}

type TrainerRow = GymOwned & {
  name: string
  phone: string | null
  salary: number
  commission_pct: number
  active: boolean
}

type PlanRow = GymOwned & {
  name: string
  duration_days: number
  price: number
  admission_fee: number
  perks: string[]
  tag: PlanTag | null
  freeze_max_days: number
  active: boolean
  sort: number
}

type MemberRow = GymOwned & {
  member_code: string
  full_name: string
  phone: string | null
  gender: Gender | null
  dob: string | null
  cnic: string | null
  photo_url: string | null
  emergency_contact: string | null
  goal: string | null
  health_notes: string | null
  notes: string | null
  trainer_id: string | null
  join_date: string
  status: MemberStatus
  is_inactive: boolean
  last_checkin_at: string | null
  last_checkin_date: string | null
  streak: number
  pay_by: string | null
  source: LeadSource | null
  referred_by: string | null
  card_token: string
  active: boolean
}

type MembershipRow = GymOwned & {
  member_id: string
  plan_id: string
  start_date: string
  end_date: string
  price: number
  discount: number
  discount_reason: string | null
  status: MembershipStatus
}

type FreezeRow = GymOwned & {
  membership_id: string
  from_date: string
  to_date: string
  reason: string | null
}

type InvoiceRow = GymOwned & {
  member_id: string
  membership_id: string | null
  type: InvoiceType
  description: string | null
  amount_due: number
  due_date: string
  balance: number
  status: InvoiceStatus
}

type PaymentRow = GymOwned & {
  member_id: string
  invoice_id: string | null
  amount: number
  method: PaymentMethod
  paid_at: string
  receipt_no: string
  screenshot_url: string | null
  note: string | null
  voided: boolean
  void_reason: string | null
  voided_at: string | null
  voided_by: string | null
}

type CheckinRow = GymOwned & {
  member_id: string
  checked_at: string
  checkin_date: string
  source: 'qr' | 'manual' | 'offline_sync'
}

type MessageTemplateRow = GymOwned & { key: string; language: 'en' | 'ur'; body: string }

export type MessageReason =
  | 'renewal'
  | 'overdue'
  | 'due_fee'
  | 'inactive'
  | 'win_back'
  | 'birthday'
  | 'lead_follow_up'
  | 'trial_ending'
  | 'welcome'
  | 'receipt'

type MessageQueueRow = GymOwned & {
  member_id: string | null
  lead_id: string | null
  reason: MessageReason
  template_key: string
  text: string
  due_date: string
  status: 'pending' | 'sent' | 'skipped'
  sent_at: string | null
  sent_by: string | null
}

export type MemberStatusRow = {
  id: string
  gym_id: string
  member_code: string
  full_name: string
  phone: string | null
  photo_url: string | null
  gender: Gender | null
  status: MemberStatus
  is_inactive: boolean
  streak: number
  last_checkin_at: string | null
  join_date: string
  trainer_id: string | null
  active: boolean
  membership_id: string | null
  plan_name: string | null
  start_date: string | null
  end_date: string | null
  days_left: number | null
  dues: number
  card_token: string
  /** "I will pay on 1 Jan" */
  pay_by: string | null
}

/** Insert shape for a gym table: server fills ids, timestamps, gym defaults. */
type InsertOf<R, Required extends keyof R> = Pick<R, Required> &
  Partial<Omit<R, Required | 'id' | 'created_at' | 'updated_at' | 'created_by'>> & { id?: string }

type GymTable<R, Required extends keyof R, Updatable extends keyof R = never> = {
  Row: R
  Insert: [Updatable] extends [never] ? never : InsertOf<R, Required>
  Update: [Updatable] extends [never] ? never : Partial<Pick<R, Updatable>>
  Relationships: []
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
  fee_amount: number | null
  fee_months: number | null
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
      trainers: GymTable<
        TrainerRow,
        'gym_id' | 'name',
        'name' | 'phone' | 'salary' | 'commission_pct' | 'active'
      >
      plans: GymTable<
        PlanRow,
        'gym_id' | 'name' | 'duration_days' | 'price',
        | 'name'
        | 'duration_days'
        | 'price'
        | 'admission_fee'
        | 'perks'
        | 'tag'
        | 'freeze_max_days'
        | 'active'
        | 'sort'
      >
      members: GymTable<
        MemberRow,
        'gym_id' | 'full_name',
        | 'full_name'
        | 'phone'
        | 'gender'
        | 'dob'
        | 'cnic'
        | 'photo_url'
        | 'emergency_contact'
        | 'goal'
        | 'health_notes'
        | 'notes'
        | 'trainer_id'
        | 'join_date'
        | 'source'
        | 'active'
      >
      leads: GymTable<
        LeadRow,
        'gym_id' | 'name',
        | 'name'
        | 'phone'
        | 'source'
        | 'interest'
        | 'budget'
        | 'stage'
        | 'next_follow_up'
        | 'trial_start'
        | 'trial_end'
        | 'notes'
      >
      expenses: GymTable<
        ExpenseRow,
        'gym_id' | 'category' | 'amount',
        'category' | 'amount' | 'spent_on' | 'note' | 'receipt_url'
      >
      addons: GymTable<AddonRow, 'gym_id' | 'name' | 'price', 'name' | 'price' | 'active'>
      pt_packages: GymTable<
        PtPackageRow,
        'gym_id' | 'name' | 'sessions' | 'price' | 'validity_days',
        'name' | 'sessions' | 'price' | 'validity_days' | 'active'
      >
      pt_sales: GymTable<PtSaleRow, never>
      pt_sessions: GymTable<PtSessionRow, 'gym_id' | 'pt_sale_id', 'note'>
      workout_plans: GymTable<
        WorkoutPlanRow,
        'gym_id' | 'name',
        'name' | 'days' | 'active' | 'member_id'
      >
      diet_plans: GymTable<
        DietPlanRow,
        'gym_id' | 'name',
        'name' | 'calories' | 'protein' | 'carbs' | 'fat' | 'meals' | 'active' | 'member_id'
      >
      measurements: GymTable<
        MeasurementRow,
        'gym_id' | 'member_id',
        'measured_on' | 'weight_kg' | 'body_fat' | 'chest' | 'waist' | 'arms' | 'note'
      >
      memberships: GymTable<MembershipRow, never>
      freezes: GymTable<FreezeRow, never>
      invoices: GymTable<InvoiceRow, never>
      payments: GymTable<PaymentRow, never>
      checkins: GymTable<CheckinRow, never>
      message_templates: GymTable<
        MessageTemplateRow,
        'gym_id' | 'key' | 'language' | 'body',
        'body'
      >
      message_queue: GymTable<
        MessageQueueRow,
        'gym_id' | 'reason' | 'template_key' | 'text',
        'status' | 'sent_at' | 'sent_by'
      >
      platform_payments: {
        Row: PlatformPaymentRow
        Insert: never
        Update: never
        Relationships: []
      }
      client_requests: {
        Row: ClientRequestRow
        Insert: ClientRequestInput
        Update: Partial<Omit<ClientRequestInput, 'slug'> & { status: 'pending' | 'rejected' }>
        Relationships: []
      }
      admin_actions: {
        Row: AdminActionRow
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: {
      v_member_status: { Row: MemberStatusRow; Relationships: [] }
    }
    Functions: {
      is_super_admin: { Args: never; Returns: boolean }
      rpc_add_member: {
        Args: {
          p_id: string
          p_member: Json
          p_plan_id?: string | null
          p_start_date?: string | null
          p_discount?: number
          p_discount_reason?: string | null
          p_admission_fee?: number
          p_payment_amount?: number
          p_payment_method?: PaymentMethod
        }
        Returns: Json
      }
      rpc_import_members: { Args: { p_rows: Json }; Returns: Json }
      rpc_change_plan: {
        Args: {
          p_membership_id: string
          p_plan_id: string
          p_start_date?: string | null
          p_discount?: number
          p_discount_reason?: string | null
        }
        Returns: Json
      }
      rpc_add_membership: {
        Args: {
          p_member_id: string
          p_plan_id: string
          p_start_date?: string | null
          p_price?: number | null
          p_discount?: number
          p_discount_reason?: string | null
          p_admission_fee?: number
          p_id?: string | null
        }
        Returns: Json
      }
      rpc_freeze: {
        Args: { p_membership_id: string; p_from: string; p_to: string; p_reason?: string | null }
        Returns: FreezeRow
      }
      rpc_unfreeze: { Args: { p_freeze_id: string }; Returns: Json }
      rpc_set_pay_by: { Args: { p_member_id: string; p_date: string | null }; Returns: undefined }
      rpc_regenerate_card_token: { Args: { p_member_id: string }; Returns: string }
      rpc_generate_messages: { Args: never; Returns: number }
      rpc_link_new_member: {
        Args: { p_member_id: string; p_referred_by?: string | null; p_lead_id?: string | null }
        Returns: undefined
      }
      rpc_sell_addon: {
        Args: { p_id: string; p_member_id: string; p_addon_id: string; p_price?: number | null }
        Returns: Json
      }
      rpc_cancel_addon: { Args: { p_invoice_id: string }; Returns: undefined }
      rpc_sell_pt: {
        Args: {
          p_id: string
          p_member_id: string
          p_package_id: string
          p_trainer_id?: string | null
          p_price?: number | null
          p_start_date?: string | null
        }
        Returns: Json
      }
      insights: {
        Args: {
          p_from: string
          p_to: string
          p_gym_id?: string | null
          p_prev_from?: string | null
          p_prev_to?: string | null
        }
        Returns: Json
      }
      trainer_stats: {
        Args: { p_from: string; p_to: string; p_gym_id?: string | null }
        Returns: Json
      }
      dashboard_trend: { Args: { p_gym_id?: string | null }; Returns: Json }
      v_today_dashboard: { Args: { p_gym_id?: string | null }; Returns: Json }
      rpc_collect_payment: {
        Args: {
          p_id: string
          p_member_id: string
          p_amount: number
          p_method: PaymentMethod
          p_invoice_id?: string | null
          p_plan_id?: string | null
          p_discount?: number
          p_discount_reason?: string | null
          p_paid_at?: string | null
          p_note?: string | null
          p_screenshot_url?: string | null
          p_start_date?: string | null
        }
        Returns: Json
      }
      rpc_void_payment: { Args: { p_payment_id: string; p_reason: string }; Returns: Json }
      rpc_checkin: {
        Args: {
          p_member_code?: string | null
          p_member_id?: string | null
          p_id?: string | null
          p_checked_at?: string | null
          p_source?: 'qr' | 'manual' | 'offline_sync'
          p_allow_expired?: boolean
        }
        Returns: Json
      }
      admin_open_own_gym: { Args: never; Returns: string }
      admin_set_gym_logo: { Args: { p_gym_id: string; p_logo_url: string }; Returns: undefined }
      rpc_password_changed: { Args: never; Returns: undefined }
      admin_list_gyms: { Args: never; Returns: AdminGymRow[] }
      admin_platform_stats: { Args: never; Returns: Json }
      admin_gym_payments: { Args: { p_gym_id: string }; Returns: PlatformPaymentRow[] }
      admin_set_gym_status: {
        Args: { p_gym_id: string; p_status: GymStatus; p_note?: string }
        Returns: GymRow
      }
      admin_record_payment: {
        Args: {
          p_gym_id: string
          p_amount: number
          p_method: PaymentMethod
          p_months: number | null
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
      member_status: MemberStatus
      gender: Gender
    }
    CompositeTypes: { [_ in never]: never }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']

export type Views<T extends keyof Database['public']['Views']> =
  Database['public']['Views'][T]['Row']

export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update']
