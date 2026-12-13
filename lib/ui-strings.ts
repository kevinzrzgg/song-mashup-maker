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
  accountSoon: "Cloud separations are the paid add-on. Mixing and downloading on this page stay free.",
  signOut: "Sign out",
  account: "Account",
  saveExport: "Save and export",

  toolLabel: "Song Mashup Maker",
  dropLabel: "Add two songs",
  dropHint: "MP3 or WAV, up to 50 MB and 10 minutes each. Nothing leaves your browser.",
  blendLabel: "How they play",
  seek: "Seek through the mix",
  limitWorkaround: "Trim the file to 50 MB or 10 minutes, then mix as usual.",

  well1Title: "First song",
  well2Title: "Second song",
  well1Hint: "The song on top. MP3 or WAV up to 50 MB, 10 minutes.",
  well2Hint: "The song under it. MP3 or WAV up to 50 MB, 10 minutes.",
  chooseFile: "Choose file",
  replaceFile: "Replace file",
  dropHere: "Drop the file",
  fileReady: "Ready",

  moreOptions: "More options",
  knobsLabel: "Tempo, pitch and level",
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
  resultBalance: "Balance {balance}.",
  duration: "Duration",
  play: "Play",
  pause: "Pause",
  replay: "Replay",
  createAnother: "Create another",

  tempo: "Tempo of the second song",
  pitch: "Pitch of the second song",
  balance: "Which song is louder",
  balanceNote: "0 = second song, 100 = first song.",
  startFirst: "Start of first song",
  startSecond: "Start of second song",
  seconds: "s",
  cents: "cents",
  tempoNote: "Tempo is the second song's playback rate: 100 is its original speed.",
  pitchNote: "Pitch is a separate shift in cents, not a key match.",
  offsetNote: "Start offset skips into that file. Both files still play through.",

  wavPaid: "Downloads stay free here. Your plan adds 50 cloud separations a month.",
  saveNeedsAccount: "Saving a mix starts sign-in.",
  copyCredit: "Copy credit",
  creditCopied: "Credit copied",
  downloadWav: "Download mix",
  downloadMp3: "Download MP3",
  downloadNeedsPlan: "WAV needs a paid plan",

  resultOfferTitle: "Your mix is ready — split the vocals too?",
  resultOfferSep: "50 cloud separations a month — a voice over a new backing",
  resultOfferSpeed: "The split runs on our server in about a minute, not minutes on your device",
  resultOfferFiles: "Songs up to 100 MB each",
  resultOfferCta: "Get Pro — first month $1",
  resultOfferPlans: "Compare the plans",
  limitFreeLabel: "Free",
  limitPaidLabel: "Maker",
  waitFreeLabel: "On this page",
  waitPaidLabel: "With Maker",
  exportGateTitle: "First month $1, then $9/month. Cancel anytime.",
  exportGatePoint: "50 cloud separations a month. The download here stays free.",
  exportGateCta: "Get Pro — first month $1",
  waitLine: "About {free}s left on your device. On Pro the vocal split runs on our server in about {paid}s.",
  waitLink: "See Pro",
  waitDismiss: "Not now",
  songMeta: "{clock} · {bpm} BPM · {key}",

  errType: "Choose an MP3 or WAV audio file. This file will not decode.",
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
