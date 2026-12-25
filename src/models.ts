// Mirrors the components/schemas of the Aurora OpenAPI document. Enum types also accept any other
// string so that values added to the API later still type-check.

/** One speaker turn in a call transcript. */
export interface CallTranscriptItem {
  /** Who spoke. */
  speaker: string;
  /** What they said. */
  content: string;
  /** Start offset in seconds. */
  start_time?: number | null;
  /** End offset in seconds. */
  end_time?: number | null;
}

/** Transcript and summary of one call, returned by `getCallTranscript`. */
export interface CallTranscriptResponse {
  /** Call ID. */
  call_id: string;
  /** Request ID. */
  request_id: string;
  /** Call state. */
  status: RequestCallStatus;
  /** Outcome of a finished call; null until the call finishes. */
  completion_category?: RequestCallCompletionCategory | null;
  /** Why the call failed; set when `status` is `failed`. */
  failure_reason?: string | null;
  /** What was said. */
  summary?: string | null;
  /** Offset in seconds where the opening disclosure finished playing. */
  disclosure_end_seconds?: number | null;
  /** Utterances in order. */
  items?: Array<CallTranscriptItem>;
}

/** Optional body of `cancelRequest`. */
export interface CancelSdkRequestInput {
  /** Why the request is cancelled. */
  reason?: string | null;
}

/** Result of `cancelRequest`. */
export interface CancelSdkRequestResponse {
  /** Request ID. */
  request_id: string;
  /** Status after cancellation. */
  status: RequestStatus;
  /** ISO 8601 date-time. */
  cancelled_at: string;
}

/** Latitude and longitude in decimal degrees. */
export interface CoordinatesInput {
  /** Latitude from -90 to 90. */
  lat: number;
  /** Longitude from -180 to 180. */
  lng: number;
}

/** Body of `createRequest`. */
export interface CreateSdkRequest {
  /** What the calls should find out or get done. */
  objective: string;
  /** The person Aurora calls on behalf of. */
  user_details: UserDetailsInput;
  /** ISO 8601 timestamp after which Aurora can stop trying to reach targets. */
  deadline?: string | null;
  /** Businesses or people to call in addition to (or instead of) discovered businesses. */
  targets?: Array<PhoneTarget | NamedBusinessTarget | GmapsLinkTarget>;
  /** Business discovery settings. */
  target_options?: TargetOptionsInput;
  /** Caller ID and voice settings. */
  personalisation_options?: PersonalisationOptionsInput | null;
  /** URL that receives status updates for this request. */
  webhook_uri?: string | null;
  /** Free-form JSON object attached to the request and included in webhook payloads. */
  metadata?: Record<string, unknown> | null;
  /** Deduplication key in the body; when set, the server uses it instead of the `Idempotency-Key` header. */
  idempotency_key?: string | null;
}

/** Result of `createRequest`. */
export interface CreateSdkRequestResponse {
  /** ID of the new request. */
  request_id: string;
  /** Initial status. */
  status: RequestStatus;
  /** ISO 8601 date-time. */
  created_at: string;
}

/** Result of `initiateUserPhoneLink`: the pending number and its first OTP attempt. */
export interface CreateUserPhoneLinkResponse {
  /** The number being linked. */
  phone_number: UserPhoneNumber;
  /** The verification code send. */
  trigger: LinkTrigger;
}

/** Call target identified by a Google Maps link. */
export interface GmapsLinkTarget {
  /** Google Maps URL of the business (10 to 2000 characters). */
  business_gmaps_link: string;
}

/** Body of a 422 validation failure. */
export interface HTTPValidationError {
  /** Field errors, one per invalid input. */
  detail?: Array<ValidationError>;
}

/** Body of `initiateUserPhoneLink`. */
export interface InitiateUserPhoneLinkRequest {
  /** Number to link, in E.164 format. */
  phone_number: PhoneNumberString;
  /** Display label. */
  label?: string | null;
}

/** State of a single OTP send attempt for a link. */
export interface LinkTrigger {
  /** UUID; pass it to `validateUserPhoneLink`. */
  id: string;
  /** UUID. */
  linked_phone_number_id: string;
  /** Trigger state. */
  status: TriggerStatus;
}

/** Provider used to register the linked caller ID. */
export type LinkingService = "telnyx" | (string & {});

/** One page of requests, returned by `listRequests`. */
export interface ListRequestsResponse {
  /** Requests on this page. */
  requests: Array<RequestListItem>;
  /** Number of matching requests across all pages. */
  total: number;
  /** Page size the server applied. */
  limit: number;
  /** Offset of this page. */
  offset: number;
}

/** Result of `listUserPhoneNumbers`. */
export interface ListUserPhoneNumbersResponse {
  /** Linked and pending numbers. */
  phone_numbers: Array<UserPhoneNumber>;
}

/** Call target identified by business name and address. */
export interface NamedBusinessTarget {
  /** Business name (1 to 255 characters). */
  business: string;
  /** Street address (1 to 500 characters). */
  address: string;
}

/** Clarification form a request waits on while its status is `needs_input`. */
export interface PendingForm {
  /** Identifier to send back as `form_id` with the answers in `submitRequestResponse`. */
  form_id: string;
  /** Question or instructions to show the end user. */
  message: string;
  /** JSON Schema the answers passed to `submitRequestResponse` must satisfy. */
  requested_schema: Record<string, unknown>;
  /** ISO 8601 date-time. */
  created_at: string;
}

/** Caller ID and voice preferences for a request's calls. */
export interface PersonalisationOptionsInput {
  /** A linked phone number in `available` status. */
  caller_id?: PhoneNumberString | null;
  /** Voice preference for the calls. */
  voice_preference?: VoicePreferenceInput | null;
  /** Up to two ISO 639-1 language codes, ordered by preference. */
  languages?: Array<string> | null;
}

/** Phone number in E.164 format (for example, `+14155550188`). */
export type PhoneNumberString = string;

/** Call target identified by phone number. */
export interface PhoneTarget {
  /** Number in E.164 format. */
  phone_number: PhoneNumberString;
  /** Name of the business or person (1 to 255 characters). */
  name: string;
  /** Set to false for a person rather than a business. Defaults to true. */
  is_business?: boolean;
}

/** How a finished call ended. */
export type RequestCallCompletionCategory =
  | "talked_to_human"
  | "voice_mail"
  | "ivr"
  | "declined"
  | "did_not_connect"
  | (string & {});

/** Lifecycle state of one call. */
export type RequestCallStatus =
  | "queued"
  | "scheduled"
  | "ringing"
  | "connected"
  | "completed"
  | "failed"
  | (string & {});

/** Summary of one call within a request. */
export interface RequestCallSummary extends Record<string, unknown> {
  /** Call ID. */
  id: string;
  /** Vendor ID of the callee. */
  vendor_id?: string | null;
  /** Name of the callee. */
  target_name?: string | null;
  /** Number dialled. */
  target_phone?: string | null;
  /** Call state. */
  status: RequestCallStatus;
  /** Outcome of a finished call; null until the call finishes. */
  completion_category?: RequestCallCompletionCategory | null;
  /** Why the call failed. */
  failure_reason?: string | null;
  /** What was said. */
  summary?: string | null;
  /** Planned start time. */
  scheduled_at?: string | null;
  /** End time. */
  completed_at?: string | null;
  /** Call length in seconds. */
  duration_seconds?: number | null;
  /** Offset in seconds where the opening disclosure finished playing. */
  disclosure_end_seconds?: number | null;
  /** Whether `getCallRecording` has audio for this call. */
  has_recording?: boolean;
  /** Whether `getCallTranscript` has items for this call. */
  has_transcript?: boolean;
  /** ISO 8601 date-time. */
  created_at: string;
}

/** Full snapshot of a request, returned by `getRequest`. */
export interface RequestDetailResponse {
  /** Request ID. */
  request_id: string;
  /** UUID. */
  project_id: string;
  /** UUID. */
  api_key_id?: string | null;
  /** UUID. */
  end_user_id: string;
  /** Current status. */
  status: RequestStatus;
  /** What the calls should achieve. */
  objective: string;
  /** User details as submitted. */
  user_details: Record<string, unknown>;
  /** Explicit targets as submitted. */
  targets?: Array<Record<string, unknown>>;
  /** Discovery settings as submitted. */
  target_options?: Record<string, unknown>;
  /** Caller ID and voice settings as submitted. */
  personalisation_options?: Record<string, unknown> | null;
  /** Caller ID and voice settings Aurora actually used. */
  personalisation_applied?: Record<string, unknown> | null;
  /** Present while status is `needs_input`; its shape is {@link PendingForm}. */
  pending_form?: Record<string, unknown> | null;
  /** Earlier clarification rounds. */
  clarifications?: Array<Record<string, unknown>>;
  /** Summary of the outcome once available. */
  overall_summary?: string | null;
  /** Structured final output once available. */
  final_output?: Record<string, unknown> | null;
  /** Ranked results. */
  results?: Array<RequestResultItem>;
  /** Calls placed for this request. */
  calls?: Array<RequestCallSummary>;
  /** Webhook URL as submitted. */
  webhook_uri?: string | null;
  /** Client-supplied deduplication key, if provided when creating the request. */
  idempotency_key?: string | null;
  /** Free-form JSON object attached to the request, if provided. */
  metadata?: Record<string, unknown> | null;
  /** ISO 8601 date-time. */
  created_at: string;
  /** When calling started. */
  submitted_at?: string | null;
  /** When the request finished. */
  completed_at?: string | null;
  /** ISO 8601 date-time. */
  updated_at: string;
}

/** One request in a `listRequests` page. */
export interface RequestListItem {
  /** Request ID. */
  request_id: string;
  /** UUID. */
  api_key_id?: string | null;
  /** UUID. */
  end_user_id: string;
  /** Current status. */
  status: RequestStatus;
  /** What the calls should achieve. */
  objective: string;
  /** User details as submitted. */
  user_details: Record<string, unknown>;
  /** Explicit targets as submitted. */
  targets?: Array<Record<string, unknown>>;
  /** Discovery settings as submitted. */
  target_options?: Record<string, unknown>;
  /** Summary of the outcome once available. */
  overall_summary?: string | null;
  /** Client-supplied deduplication key, if provided when creating the request. */
  idempotency_key?: string | null;
  /** Free-form JSON object attached to the request, if provided. */
  metadata?: Record<string, unknown> | null;
  /** Number of calls placed. */
  call_count?: number;
  /** Number of results gathered. */
  result_count?: number;
  /** ISO 8601 date-time. */
  created_at: string;
  /** When calling started. */
  submitted_at?: string | null;
  /** When the request finished. */
  completed_at?: string | null;
  /** ISO 8601 date-time. */
  updated_at: string;
}

/** One ranked result of a request. */
export interface RequestResultItem extends Record<string, unknown> {
  /** UUID. */
  id: string;
  /** Vendor ID of the business or person. */
  vendor_id: string;
  /** Name of the business or person. */
  target_name: string;
  /** Their phone number. */
  phone_number?: string | null;
  /** Their address. */
  address?: string | null;
  /** Their Google Maps URL. */
  gmaps_url?: string | null;
  /** What Aurora learned. */
  summary?: string | null;
  /** How well this result matches the objective, as a percentage. */
  match_percentage?: number | null;
  /** Structured details. */
  details?: Record<string, unknown> | null;
  /** ISO 8601 date-time. */
  created_at: string;
  /** ISO 8601 date-time. */
  updated_at: string;
}

/** Lifecycle state of a request. */
export type RequestStatus =
  | "processing"
  | "needs_input"
  | "in_progress"
  | "completed"
  | "failed"
  | "cancelled"
  | (string & {});

/** Where to discover businesses: an address or coordinates. */
export interface SearchLocationInput {
  /** Free-form address or city. */
  address?: string | null;
  /** Latitude and longitude. */
  coordinates?: CoordinatesInput | null;
}

/** Body of `submitRequestResponse`. */
export interface SubmitRequestFormResponseRequest {
  /** ID of the pending form being answered. */
  form_id?: string | null;
  /** Answers validated against `pending_form.requested_schema`. */
  answers?: Record<string, unknown>;
}

/** Result of `submitRequestResponse`. */
export interface SubmitRequestFormResponseResult {
  /** Request ID. */
  request_id: string;
  /** Status after the answers were accepted. */
  status: RequestStatus;
}

/** How Aurora discovers and filters the businesses it calls. */
export interface TargetOptionsInput {
  /** Defaults to true. */
  auto_discover_relevant_businesses?: boolean;
  /** Where to search for businesses. */
  search_location?: SearchLocationInput | null;
  /** Search radius in metres (100 to 500000) that bounds business discovery. */
  radius?: number | null;
  /** ISO 3166-1 alpha-2 codes; targets whose number belongs to one of them are never called. */
  country_blacklist?: Array<string>;
  /** Maximum targets to start outreach to initially (1 to 200, default 200). */
  initial_target_limit?: number;
  /** Whether outreach may expand to remaining targets after 15 minutes. Defaults to true. */
  allow_exceeding_target_limit?: boolean;
}

/** State of an OTP send attempt. */
export type TriggerStatus = "attempted" | "validated" | (string & {});

/** Result of `triggerUserPhoneLink`. */
export interface TriggerUserPhoneLinkResponse {
  /** The number being linked. */
  phone_number: UserPhoneNumber;
  /** The new verification code send. */
  trigger: LinkTrigger;
}

/** The end user on whose behalf Aurora calls. */
export interface UserDetailsInput {
  /** Callback number in E.164 format, for example `+14155550188`. */
  phone_number: PhoneNumberString;
  /** Full name (1 to 255 characters). */
  full_name: string;
  /** IANA timezone, for example `America/Los_Angeles`; inferred from the phone number when omitted. */
  timezone?: string | null;
}

/** A user-owned phone number linked to the project as a caller ID. */
export interface UserPhoneNumber {
  /** UUID. */
  id: string;
  /** UUID. */
  project_id: string;
  /** UUID. */
  linked_phone_number_id: string;
  /** Number in E.164 format. */
  phone_number: string;
  /** Display label. */
  label?: string | null;
  /** Verification state. */
  status: UserPhoneNumberStatus;
  /** Provider that links the number. */
  linking_service?: LinkingService | null;
  /** Provider that sends the code. */
  verification_service?: VerificationService | null;
  /** Code sends left before the number is locked. */
  number_of_otp_send_attempts_remaining?: number | null;
  /** Unix time before which a new code cannot be sent. */
  otp_trigger_cooldown_timestamp?: number | null;
  /** When verification succeeded. */
  linked_at?: string | null;
  /** When the number was unlinked. */
  unlinked_at?: string | null;
  /** ISO 8601 date-time. */
  created_at: string;
  /** ISO 8601 date-time. */
  updated_at: string;
}

/** Verification state of a linked phone number. */
export type UserPhoneNumberStatus =
  | "verification_pending"
  | "available"
  | "unlinked"
  | (string & {});

/** Body of `validateUserPhoneLink`. */
export interface ValidateUserPhoneLinkRequest {
  /** The one-time code the user received (1 to 32 characters). */
  otp: string;
}

/** Result of `validateUserPhoneLink`. */
export interface ValidateUserPhoneLinkResponse {
  /** The number after validation. */
  phone_number: UserPhoneNumber;
}

/** One field error inside an {@link HTTPValidationError}. */
export interface ValidationError {
  /** Path to the invalid value; items are field names (strings) or indexes (integers). */
  loc: Array<string | number>;
  /** Human-readable message. */
  msg: string;
  /** Machine-readable error type, such as `missing`. */
  type: string;
  /** The rejected value. */
  input?: unknown;
  /** Extra context. */
  ctx?: Record<string, unknown>;
}

/** Provider used to deliver the OTP verification code. */
export type VerificationService = "telnyx" | "twilio" | (string & {});

/** Voice gender for outbound calls. */
export type VoiceGenderOption = "auto" | "male" | "female" | (string & {});

/** Voice settings for outbound calls. */
export interface VoicePreferenceInput {
  /** Defaults to `auto`. */
  gender?: VoiceGenderOption;
}
