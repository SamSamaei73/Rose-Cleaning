export type Mode = "demo" | "connected";
export type Role = "customer" | "staff" | "admin" | "super_admin";
export type BookingStatus =
  | "pending_review"
  | "contacting_customer"
  | "awaiting_customer"
  | "in_progress"
  | "declined"
  | "pending_confirmation"
  | "pending"
  | "alternative_proposed"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "rejected";
export type Service = {
  id: string;
  name: string;
  description: string;
  detail: string;
  kind: "service" | "extra";
  active: boolean;
  duration_minutes: number | null;
  team_size: number;
  sort_order: number;
  bookable?: boolean;
  form_config?: {
    propertyTypes?: string[];
    extras?: string[];
    frequencies?: string[];
    allowHours?: boolean;
    minHours?: number;
    maxHours?: number;
  };
};
export type Rate = {
  hourlyPence: number;
  baseMinutes: number;
  bedroomMinutes: number;
  bathroomMinutes: number;
  minimumPence: number;
};
export type Pricing = {
  version: string;
  approved: boolean;
  demo: boolean;
  services: Record<string, Rate>;
  extras: Record<string, { pence: number; minutes: number }>;
  adjustments: { label: string; pence: number }[];
  totalNote: string;
  dateAdjustments?: {
    label: string;
    pence: number;
    weekdays?: number[];
    dates?: string[];
  }[];
  frequencyAdjustments?: Record<string, number>;
};
export type BookingDraft = {
  cleanerId?: string | null;
  addressId?: string;
  frequency?: string;
  hours?: number | null;
  postcode: string;
  serviceId: string;
  propertyType: "flat" | "house" | "other";
  propertyDetails?: string;
  bedrooms: number | null;
  bathrooms: number | null;
  address: string;
  extras: string[];
  date: string;
  windowId: string;
  notes: string;
  pets: string;
  access: string;
};
export type Quote = {
  version: string;
  kind: "demo" | "approved" | "unpriced";
  service: string;
  property: string;
  durationMinutes: number;
  teamSize: number;
  lines: {
    label: string;
    quantity: number;
    unitPence: number | null;
    totalPence: number | null;
  }[];
  totalPence: number | null;
  note: string;
};
export type ArrivalWindow = {
  id: string;
  label: string;
  start: string;
  end: string;
};
export type Availability = {
  configured: boolean;
  workingDays: number[];
  windows: ArrivalWindow[];
  leadHours: number;
  capacity: number;
  horizonDays: number;
  blackoutDates: string[];
  cancellationNoticeHours?: number;
};
export type Catalogue = {
  services: Service[];
  pricing: Pricing;
  availability: Availability;
  policy: { id: string; title: string; content: string } | null;
};
export type Profile = {
  id: string;
  full_name: string;
  email: string;
  phone: string;
};
export type Address = {
  id: string;
  customer_id: string;
  label: string;
  address: string;
  postcode: string;
  line1?: string;
  line2?: string;
  city?: string;
  property_notes?: string;
  is_default?: boolean;
};
export type BookingEvent = {
  id: string;
  booking_id: string;
  actor_id: string;
  status: BookingStatus;
  message: string;
  created_at: string;
};
export type Proposal = {
  date: string;
  windowId: string;
  quote: Quote;
  message: string;
};
export type Booking = {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  idempotency_key: string;
  status: BookingStatus;
  draft: BookingDraft;
  quote: Quote;
  proposal: Proposal | null;
  revision: number;
  created_at: string;
  updated_at: string;
  cleaner_id: string | null;
  policy_version: string | null;
  reserved_start: string | null;
  reserved_end: string | null;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  actual_started_at?: string | null;
  actual_completed_at?: string | null;
};
export type Cleaner = { id: string; name: string; active: boolean };
export type Note = {
  id: string;
  booking_id: string;
  body: string;
  actor_id: string;
  created_at: string;
};
export type EmailEvent =
  | "request_received"
  | "booking_confirmed"
  | "alternative_proposed"
  | "booking_changed"
  | "booking_cancelled"
  | "enquiry_received";
export type Notification = {
  id: string;
  event_key: string;
  event_type: EmailEvent;
  recipient: string;
  subject: string;
  body: string;
  status:
    "preview" | "queued" | "sending" | "submitted" | "failed" | "uncertain";
  provider_id: string | null;
  created_at: string;
  error: string | null;
  reply_to?: string | null;
  submission_id?: string | null;
  attempts?: number;
  attempted_at?: string | null;
};
export type Submission = {
  id: string;
  kind: "contact" | "office";
  name: string;
  email: string;
  phone: string;
  message: string;
  company: string;
  postcode: string;
  created_at: string;
};
export type AccountRequest = {
  id: string;
  customer_id: string;
  kind: "deletion";
  status: "requested" | "in_review" | "completed";
  created_at: string;
};
export type Session = {
  user: Profile;
  role: Role;
  demo: boolean;
  mustChangePassword?: boolean;
};
