// Seat #1, 28 Dec 2026, final script plus the three-gaps amendment.
// The evidence digest covers UTF-8 JSON.stringify(chatCopy), in this property order.
export const chatCopy = {
  launcher: "Chat with us",
  teaser: "Have a problem to solve? Let's talk.",
  close: "Close",
  greeting: "Hi, I'm Yash.",
  welcome: "Answer a few quick questions and we will get back to you. We keep your answers as our Privacy Policy explains.",
  policyLink: "Privacy Policy",
  facts: "6 quick questions · About a minute",
  start: "Start",
  header: "Automated questions. Yash, the founder, replies later.",
  need: "What would you like help with?",
  choices: ["A website", "An online store", "A web app or software", "Automating a task", "Not sure yet"],
  needHelp: "Tap one, or type your own.",
  name: "Thanks. What is your name?",
  mobile: "What is your mobile number?",
  mobileHelp: "10 digits. So we can reach you.",
  consent: "By sending, you agree we may call or WhatsApp you about this enquiry. No promotions.",
  saving: "Sending your number saves your answers so far. Later answers are saved as you send them.",
  business: "What kind of business do you run?",
  businessHelp: "For example: clinic, shop, coaching centre.",
  method: "How should we reply?",
  methods: ["WhatsApp", "Phone call", "Email"],
  email: "What is your email address?",
  emailConsent: "We will email you about this enquiry only. No promotions.",
  more: "Anything else we should know?",
  moreHelp: "Optional. No passwords or card details, please.",
  send: "Send",
  skip: "Skip",
  thanks: {
    whatsapp: "Thank you, <name>. We will reply on WhatsApp within one business day (Monday to Friday). Questions that need research can take up to three.",
    phone: "Thank you, <name>. We will reply by phone within one business day (Monday to Friday). Questions that need research can take up to three.",
    email: "Thank you, <name>. We will reply by email within two business days (Monday to Friday). Questions that need research can take up to three.",
  },
  errors: {
    empty: "Please answer, or tap a choice.",
    mobile: "Please enter a 10-digit mobile number.",
    email: "Please check the email address.",
    notSent: "That did not send. Please try again.",
    limited: "Too many messages for now. Please try again in a few minutes.",
    acceptedWithoutToken: "Thank you, <name>. We have your number, but something went wrong and this chat cannot continue. We will call or WhatsApp you within one business day (Monday to Friday).",
    later: "We could not add that answer, but we have your number and will reply.",
  },
  closeBefore: "Close? Nothing has been sent yet.",
  closeAfter: "Close? The answers you sent are saved.",
} as const;

export const copyRevision = "guided-chat-v1";
export const copySha256 = "9cefab4e0dc91c1ea88784d477be6f6edf90cface508af2181b5815f43a394c9";

// Approved by Seat #1, 28 Dec 2026. Separate from the consent evidence digest.
export const chatControls = {
  stay: "Keep chatting",
  uncertain: "Close? We could not confirm whether your answers were saved. If they were, we will reply.",
} as const;
