/** Native controls that represent a form field. Hidden/push-button types are not fields. */
export const NATIVE_CANDIDATE_SELECTOR = [
  'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]):not([type="image"])',
  'select',
  'textarea',
].join(',')

/**
 * Custom dropdown triggers. Headless component libraries render a button or div
 * with `aria-haspopup` instead of a native `<select>`; without these the field
 * and its options are invisible to the scanner.
 */
export const CUSTOM_SELECT_TRIGGER_SELECTOR = [
  '[aria-haspopup="listbox"]',
  '[aria-haspopup="tree"]',
  '[aria-haspopup="true"]',
].join(',')

/** ARIA / contenteditable controls that act like form fields. */
export const ROLE_CANDIDATE_SELECTOR = [
  '[role="textbox"]',
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="searchbox"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
  CUSTOM_SELECT_TRIGGER_SELECTOR,
].join(',')

/** The single selector used by the scanner and the observer's relevance filter. */
export const CANDIDATE_SELECTOR = `${NATIVE_CANDIDATE_SELECTOR},${ROLE_CANDIDATE_SELECTOR}`

/** Overlay host ids start with this prefix so our own node is never scanned. */
export const OVERLAY_HOST_PREFIX = 'sathi-overlay-'

/** Page hover only lights the panel row; it never draws the glowing overlay. */
export const SHOW_OVERLAY_ON_PAGE_HOVER = false

/** Hover intent timings for the side panel list rows. */
export const HOVER_INTENT_DELAY_MS = 30
export const HOVER_LEAVE_DELAY_MS = 80

/** Maximum label / description / option counts (defensive caps, not feature logic). */
export const LABEL_MAX_CHARS = 120
export const DESCRIPTION_MAX_CHARS = 200
export const OPTIONS_MAX_COUNT = 200
export const NEARBY_TEXT_MAX_CHARS = 80

export const SENSITIVE_AUTOCOMPLETE_TOKENS = new Set([
  'one-time-code',
  'current-password',
  'new-password',
])

export const SENSITIVE_IDENTIFIER_PATTERN =
  /otp|one.?time|cvv|card.?number|pin\b|password|passcode|aadhaar|aadhar|pan\b|passport|ifsc|account.?number|ssn|id.?number|national.?id|identity.?number|government.?id|document.?number|ಒಟಿಪಿ|ಆಧಾರ್|ಆಧಾರ|ಗುಪ್ತ|ಪಾಸ್.?ವರ್ಡ್|ಗುರುತಿನ\s*ಸಂಖ್ಯೆ|ओटीपी|पासवर्ड|गुप्तशब्द|आधार|पहचान\s*संख्या/iu
