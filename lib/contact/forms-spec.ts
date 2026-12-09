/**
 * Canonical Two-Forms Specification (YCN-FULL-V1-M14-FORMS-01)
 * Wording: Seat #1 (9 Dec 2026) | UX: Seat #4 | Data & Allowlists: Seat #2 & #5
 *
 * Every choice is stored as a fixed code from a server allowlist.
 * Labels are rendered verbatim from Seat #1's approved copy.
 */

export interface FormOption<Code extends string = string> {
  readonly code: Code;
  readonly label: string;
  readonly description?: string;
}

export const CONTACT_TOPIC_OPTIONS = [
  { code: "website_project", label: "Website project" },
  { code: "business_software", label: "Business software" },
  { code: "general_question", label: "General question" },
  { code: "something_else", label: "Something else" },
] as const satisfies readonly FormOption[];

export type ContactTopicCode = (typeof CONTACT_TOPIC_OPTIONS)[number]["code"];
export const CONTACT_TOPIC_CODES = CONTACT_TOPIC_OPTIONS.map((o) => o.code) as [
  ContactTopicCode,
  ...ContactTopicCode[],
];

export const BRIEF_BUSINESS_TYPE_OPTIONS = [
  { code: "shop_retail", label: "Shop or retail" },
  { code: "restaurant_cafe", label: "Restaurant or café" },
  { code: "clinic_healthcare", label: "Clinic or healthcare" },
  { code: "beauty_wellness", label: "Beauty or wellness" },
  {
    code: "professional_services",
    label: "Professional services",
    description: "Consultants, lawyers, accountants and similar",
  },
  { code: "education_coaching", label: "Education or coaching" },
  {
    code: "local_services",
    label: "Local services",
    description: "Repairs, cleaning, trades and similar",
  },
  { code: "other", label: "Other" },
] as const satisfies readonly FormOption[];

export type BriefBusinessTypeCode = (typeof BRIEF_BUSINESS_TYPE_OPTIONS)[number]["code"];
export const BRIEF_BUSINESS_TYPE_CODES = BRIEF_BUSINESS_TYPE_OPTIONS.map((o) => o.code) as [
  BriefBusinessTypeCode,
  ...BriefBusinessTypeCode[],
];

export const BRIEF_SERVICE_OPTIONS = [
  { code: "new_website", label: "New website" },
  { code: "website_redesign", label: "Website redesign" },
  {
    code: "business_software",
    label: "Business software",
    description: "A tool for bookings, records or daily tasks",
  },
  { code: "website_and_software", label: "Website and software" },
  { code: "not_sure", label: "Not sure yet" },
] as const satisfies readonly FormOption[];

export type BriefServiceCode = (typeof BRIEF_SERVICE_OPTIONS)[number]["code"];
export const BRIEF_SERVICE_CODES = BRIEF_SERVICE_OPTIONS.map((o) => o.code) as [
  BriefServiceCode,
  ...BriefServiceCode[],
];

export const BRIEF_GOAL_OPTIONS = [
  { code: "more_enquiries", label: "Get more enquiries" },
  { code: "look_trustworthy", label: "Look more trustworthy" },
  { code: "take_bookings", label: "Take bookings online" },
  { code: "sell_online", label: "Sell online" },
  { code: "save_admin_time", label: "Save time on admin" },
  { code: "show_work", label: "Show my products or work" },
  { code: "other", label: "Other" },
] as const satisfies readonly FormOption[];

export type BriefGoalCode = (typeof BRIEF_GOAL_OPTIONS)[number]["code"];
export const BRIEF_GOAL_CODES = BRIEF_GOAL_OPTIONS.map((o) => o.code) as [
  BriefGoalCode,
  ...BriefGoalCode[],
];

export const BRIEF_FEATURE_OPTIONS = [
  { code: "contact_form", label: "Contact form" },
  { code: "online_booking", label: "Online booking" },
  { code: "online_payments", label: "Online payments" },
  { code: "whatsapp_button", label: "WhatsApp button" },
  { code: "photo_gallery", label: "Photo gallery" },
  { code: "blog_articles", label: "Blog or articles" },
  { code: "multi_language", label: "More than one language" },
  { code: "other", label: "Other" },
] as const satisfies readonly FormOption[];

export type BriefFeatureCode = (typeof BRIEF_FEATURE_OPTIONS)[number]["code"];
export const BRIEF_FEATURE_CODES = BRIEF_FEATURE_OPTIONS.map((o) => o.code) as [
  BriefFeatureCode,
  ...BriefFeatureCode[],
];

export const BRIEF_PAGES_OPTIONS = [
  { code: "one_page", label: "1 page" },
  { code: "two_to_five", label: "2–5 pages" },
  { code: "six_to_ten", label: "6–10 pages" },
  { code: "more_than_ten", label: "More than 10" },
  { code: "not_sure", label: "Not sure" },
] as const satisfies readonly FormOption[];

export type BriefPagesCode = (typeof BRIEF_PAGES_OPTIONS)[number]["code"];
export const BRIEF_PAGES_CODES = BRIEF_PAGES_OPTIONS.map((o) => o.code) as [
  BriefPagesCode,
  ...BriefPagesCode[],
];

export const BRIEF_CONTENT_READINESS_OPTIONS = [
  { code: "all_ready", label: "All ready" },
  { code: "partly_ready", label: "Partly ready" },
  { code: "not_started", label: "Not started yet" },
  { code: "not_sure", label: "Not sure" },
] as const satisfies readonly FormOption[];

export type BriefContentReadinessCode = (typeof BRIEF_CONTENT_READINESS_OPTIONS)[number]["code"];
export const BRIEF_CONTENT_READINESS_CODES = BRIEF_CONTENT_READINESS_OPTIONS.map((o) => o.code) as [
  BriefContentReadinessCode,
  ...BriefContentReadinessCode[],
];

export const BRIEF_BUDGET_OPTIONS = [
  { code: "under_15k", label: "Under ₹15,000" },
  { code: "15k_30k", label: "₹15,000–₹30,000" },
  { code: "30k_60k", label: "₹30,000–₹60,000" },
  { code: "60k_100k", label: "₹60,000–₹1,00,000" },
  { code: "above_100k", label: "Above ₹1,00,000" },
  { code: "not_sure", label: "Not sure yet" },
] as const satisfies readonly FormOption[];

export type BriefBudgetCode = (typeof BRIEF_BUDGET_OPTIONS)[number]["code"];
export const BRIEF_BUDGET_CODES = BRIEF_BUDGET_OPTIONS.map((o) => o.code) as [
  BriefBudgetCode,
  ...BriefBudgetCode[],
];

export const BRIEF_TIMELINE_OPTIONS = [
  { code: "within_month", label: "Within a month" },
  { code: "one_two_months", label: "In 1–2 months" },
  { code: "three_plus_months", label: "In 3 months or more" },
  { code: "not_sure", label: "Not sure yet" },
] as const satisfies readonly FormOption[];

export type BriefTimelineCode = (typeof BRIEF_TIMELINE_OPTIONS)[number]["code"];
export const BRIEF_TIMELINE_CODES = BRIEF_TIMELINE_OPTIONS.map((o) => o.code) as [
  BriefTimelineCode,
  ...BriefTimelineCode[],
];

export const FORMS_COPY = Object.freeze({
  submitButton: "Send my enquiry",
  sendingButton: "Sending your enquiry…",
  loadingButton: "Loading…",
  nextButton: "Next",
  backButton: "Back",
  backToReviewButton: "Back to review",
  copyAnswersButton: "Copy my answers",
  answersCopied: "Answers copied",
  answersCopyFailed: "Couldn't copy. Please select the text and copy it yourself.",
  nameError: "Please enter your name",
  emailError: "Enter a full email address, like name@company.com",
  contact: {
    topicLegend: "What is this about?",
    topicHint: "Choose one",
    topicError: "Please choose what this is about",
    messageLabel: "Your message",
    messageHint: "10 to 1,000 characters",
    messageMissingError: "Please write a short message",
    messageShortError: "Please write at least 10 characters",
    messageLongError: "Please shorten your message to 1,000 characters or fewer",
    briefCardHeading: "Planning a project?",
    briefCardText:
      "Answer a few quick questions, mostly by tapping, so we understand what you need before we reply.",
    briefCardLink: "Start a project brief →",
  },
  brief: {
    stepHeadings: [
      "Step 1 of 5: Your business",
      "Step 2 of 5: What you need",
      "Step 3 of 5: Features and content",
      "Step 4 of 5: Budget and timing",
      "Step 5 of 5: Your details",
    ] as const,
    businessLegend: "What kind of business do you run?",
    businessHint: "Choose one",
    businessError: "Please choose your type of business",
    serviceLegend: "What do you need most?",
    serviceHint: "Choose one",
    serviceError: "Please choose a service",
    goalsLegend: "What should it help with?",
    goalsHint: "Choose any (optional)",
    featuresLegend: "Which features might you need?",
    featuresHint: "Choose any (optional)",
    pagesLegend: "About how many pages?",
    pagesHint: "Choose one",
    pagesError: "Please choose the number of pages",
    contentLegend: "Is your content ready?",
    contentDescription: "Your text, photos and logo.",
    contentHint: "Choose one",
    contentError: "Please choose how ready your content is",
    budgetLegend: "What budget do you have in mind?",
    budgetDescription:
      "A rough range is fine. We agree a fixed price with you before any work starts.",
    budgetHint: "Choose one",
    budgetError: "Please choose a budget range",
    timelineLegend: "When would you like it ready?",
    timelineHint: "Choose one",
    timelineError: "Please choose a timeline",
    noteLabel: "Anything else? (optional)",
    noteHint: "Up to 1,000 characters",
    noteLongError: "Please shorten your note to 1,000 characters or fewer",
    reviewHeading: "Check your answers",
    reviewText: "Nothing is sent until you press “Send my enquiry”.",
    changeButtons: [
      "Change business",
      "Change service and goals",
      "Change features and content",
      "Change budget and timing",
      "Change your details",
    ] as const,
    successHeading: "We received your enquiry.",
    successBody:
      "We'll read your answers ourselves and reply by email with our first thoughts on what could help.",
  },
});

export function optionLabel<T extends FormOption>(
  options: readonly T[],
  code: string | null | undefined
): string {
  if (!code) return "Not provided";
  return options.find((o) => o.code === code)?.label ?? code;
}

export function optionLabels<T extends FormOption>(
  options: readonly T[],
  codes: readonly string[] | null | undefined
): string {
  if (!codes || codes.length === 0) return "None selected";
  return codes.map((c) => optionLabel(options, c)).join(", ");
}
