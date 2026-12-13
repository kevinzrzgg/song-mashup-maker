// The words the site's own code writes. Page copy lives in content/*.json.
// A page passes uiStringsFor(language) into client tools as props.

const primary = {
  skipToContent: "Skip to content",
  menuOpen: "Menu",
  menuClose: "Close menu",
  signIn: "Sign in",
  buyPlan: "Continue to secure checkout",
  seePlans: "See the plans",
  planLabel: "Plan",
  refunds: "Refunds",
  accountSoon: "Saving a mix needs a paid plan. Hear the overlay free on the maker page, or choose Maker or Studio to save it.",
  signOut: "Sign out",
  account: "Account",
  saveExport: "Save and export",

  well1Title: "First song",
  well2Title: "Second song",
  well1Hint: "In front. MP3 or WAV, up to 50 MB and 10 minutes.",
  well2Hint: "Under it.",
  chooseFile: "Choose file",
  replaceFile: "Replace file",
  dropHere: "Drop the file",
  fileReady: "Ready",

  moreOptions: "More options",
  knobsLabel: "Balance, tempo and pitch",
  balanceLabel: "Louder track",
  privacyNote: "Your files stay on your device — nothing is uploaded.",
  readsLabel: "Detected tempo and key",
  hideOptions: "Hide options",
  howTheyPlay: "How they play",
  modeOverlay: "Play both at once",
  modeSequence: "One after the other",
  louderSong: "Louder song",
  louderFirst: "First song",
  louderSecond: "Second song",
  swap: "Swap",

  addBoth: "Add both songs",
  loadExample: "Load the example pair",
  loadExampleNamed: "Load {title}",
  moreExamples: "More example pairs",
  badNumber: "Enter a number between {min} and {max}. \"{value}\" is not a valid number.",
  hearMix: "Hear the mix",
  workingLabel: "Mixing",

  stageDecode: "Decoding both files",
  stageMix: "Building the overlay",
  stageReady: "Preview mix ready",

  resultLead: "Preview mix.",
  resultInFront: "in front.",
  levelWord: "Level",
  duration: "Duration",
  play: "Play",
  pause: "Pause",
  replay: "Replay",
  createAnother: "Create another",

  tempo: "Tempo",
  pitch: "Pitch",
  level: "Level",
  startFirst: "Start of first song",
  startSecond: "Start of second song",
  seconds: "s",
  cents: "cents",
  tempoNote: "Tempo is the playback rate: 100% is the original speed. Pitch moves with speed.",
  pitchNote: "Pitch is a separate shift in cents, not a key match.",
  offsetNote: "Start offset skips into that file. Both files still play through.",

  wavPaid: "WAV export is a paid take-away, after the plan is confirmed.",
  saveNeedsAccount: "Saving a mix starts sign-in.",
  copyCredit: "Copy credit",
  creditCopied: "Credit copied",
  downloadWav: "Download mix",
  downloadNeedsPlan: "WAV needs a paid plan",

  resultOfferTitle: "Your mashup is ready — keep it",
  resultOfferSave: "Save 15 mashups",
  resultOfferWav: "Export WAV",
  resultOfferBatch: "Batch up to 6 files",
  resultOfferCta: "Get Maker — first month $1",
  resultOfferPlans: "Compare the plans",
  exportGateTitle: "First month $1, then $9/month. Cancel anytime.",
  exportGatePoint: "Export WAV. Then $9/month. Cancel anytime.",
  exportGateCta: "Get Maker — first month $1",
  resultOfferTerms: "then $9/month",
  resultOfferFree: "Your MP3 download stays free.",

  errType: "Choose an audio file: MP3, WAV, FLAC or M4A. This file will not decode.",
  errCorrupt: "This file will not decode. The audio data is corrupt.",
  errSize: "This file is over 50 MB. Choose a shorter MP3 or WAV.",
  errLength: "This file is over 10 minutes. Choose a shorter MP3 or WAV.",
  errStopped: "Stopped. The pair was not marked complete.",
  stopBeat: "No steady beat. Both songs still play together. This pair has no clear beat to line up. Try a pair with a steadier rhythm if the stack feels loose.",
  stopTempo: "Tempo gap. Both songs still play together. Their tempos sit far apart. Move the Tempo control toward the middle and hear the stack again.",
  stopKey: "Key distance. Both songs still play together. They sit in distant keys. Pull the Pitch control by ear, or try another pair.",
  errGeneric: "The mix did not finish. Try the pair again.",
  errMissing: "Choose both songs first: the highlighted well is still empty.",

  notConnected: "Saving is not connected yet. The preview mix still plays on this page.",
  contactSending: "Sending.",
  contactSent: "Your note is saved in the site's message list for the owner. For a faster reply, email the address on this page.",
  contactEmailHint: "The form files your note in a list the owner reads. For a direct message, email:",
  emailCopy: "Copy",
  emailCopied: "Copied",
  contactFailed: "Your note was not stored. Write again, or email the address on this page.",
  contactNeedMessage: "Write what you expected the mix to do.",
  contactNeedEmail: "Add an email so we can reply.",
  contactEmail: "Email",
  contactMessage: "Message",
  contactSend: "Send",
  contactClosing: "Done writing? The maker stays open in this tab — free, no sign-in, nothing to install.",
  contactClosingLink: "Make a mashup now",
  guidesAll: "All guides",
  guideFigureAlt: "Hands adjusting faders on a small DJ mixer",
  guideFigureCaption: "Matching tempo and level is hand work — the same faders this page asks you to move. Photo: João Godoy via Pexels.",
  guideTryCta: "Open the mixer and make your first mashup",

  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  perMonth: "/mo",
  thenPrice: "then {price}/mo",
  billedYearly: "billed {price} yearly",
  savePercent: "save {n}%",
  mostPopular: "Most popular",
  currentPlan: "Current plan",
  freeListen: "Hear free",
  checkoutUnavailable: "Checkout is not connected yet.",
  salesPaused: "New plans are paused. A plan you already have stays active until you cancel it.",

  accountSignedOut: "Sign in to see the mixes you saved.",
  accountEmpty: "No saved mixes yet. Hear a pair on the maker, then save it.",
  accountLoading: "Loading your mixes.",
  deleteMix: "Delete",
  planLine: "Plan",
  manageBilling: "Manage billing",

  checkoutReturn: "Back from checkout.",
  checkoutWaiting: "Waiting for the plan to confirm.",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

const translations: Record<string, Partial<UiStrings>> = {};

export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
