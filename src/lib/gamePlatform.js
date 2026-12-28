// Used by the contact page, the Netlify edge check and the Hub forwarder.
const gameReasons = new Set([
  "Review request",
  "Homebrew game submission",
  "Indie game submission",
  "Livestream coverage",
]);

const mobileError = "Sorry, I’m not accepting iPhone, iPad, or Android games right now. Please send a PC or console version if you have one.";
const missingError = "Please enter the system I can play your game on, like Game Boy, NES, or PC.";

function normalize(value) {
  return String(value ?? "").normalize("NFKC").toLowerCase()
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "")
    .replace(/[_\p{Dash_Punctuation}]+/gu, " ").replace(/\s+/g, " ").trim();
}

const mobileDevices = [
  /\bi[ .]?(?:phones?|pads?(?: ?os)?|o[ .]?s|pods?)(?![a-z])/,
  /\b(?:android(?:tv)?|andriod|andreoid|andorid|andrid|androyd|droid|apk)(?![a-z])/,
  /\b(?:apple arcade|google ?play|play ?store|app ?store)\b/,
];
const genericDevice = /\b(?:mobile|(?:smart|cell) ?phones?|phones?|tablets?)\b/;
const mobileGame = /\b(?:mobile|phones?|tablets?|smart ?phones?) (?:game|app|title|release|version|platform|only|build)s?\b|\b(?:on|for) (?:mobile|phones?|tablets?|smart ?phones?)\b/;
const mobileStore = /\b(?:(?:apps|itunes)\.apple\.com\/(?:[a-z]{2}\/)?app(?:\/|\b)|testflight\.apple\.com\/join\/|play\.google\.com\/store\/apps\b|market\.android\.com\b|play\.app\.goo\.gl\/)/;
const mentionsMobile = text => mobileDevices.some(pattern => pattern.test(text)) || mobileGame.test(text);

// Look for a pitch, not just a device mention in a support question.
const pitchSignals = [
  /\b(?:(?:i|we) (?:have|am releasing|are releasing)|here(?: is|'s|’s)) (?:a|an|the) (?:\w+ ){0,4}(?:game|app)\b/,
  /\b(?:review request|game submission|available now|out now|now available|download (?:it|now))\b/,
  /\b(?:my|our) (?:\w+ ){0,4}(?:game|app|demo|release)\b/,
  /\b(?:check out|try out|take a look at|give .{1,50} a try|submit(?:ting)?|pitch(?:ing)?)\b/,
  /\b(?:(?:can|could|would|will) you |please )(?:review|cover|play|try|stream|feature|showcase)\b/,
  /\b(?:review|cover|play|try|stream|feature|showcase) (?:my|our|this|the following)\b/,
  /\b(?:i|we)(?:'ve|’ve| have)? (?:just )?(?:built|created|made|developed|launched|released|published)\b/,
];

export function validateContact({ reason, platform, game_title, website, message }) {
  const system = normalize(platform);
  const title = normalize(game_title);
  const body = normalize(message);
  const gameReason = gameReasons.has(String(reason ?? "").trim());
  const pitch = pitchSignals.some(pattern => pattern.test(body));
  const required = gameReason || Boolean(title) || (pitch && /\b(?:game|demo|rom)\b/.test(body));
  const errors = { game_title: "", website: "", platform: "", message: "" };

  if (mentionsMobile(system) || genericDevice.test(system) || mobileStore.test(system)) {
    errors.platform = mobileError;
  } else if (required && (!/[\p{L}\p{N}]/u.test(system) || /^(?:n *\/? *a|none|not applicable|unknown|tbd)$/.test(system))) {
    errors.platform = missingError;
  }
  if (mobileStore.test(normalize(website))) errors.website = mobileError;
  if (mobileStore.test(title) || (mentionsMobile(title) && /(?:\b(?:for|on) |[(\[]|\b(?:game|app)\b)/.test(title))) {
    errors.game_title = mobileError;
  }
  // A phone running a Game Boy emulator isn't the game's target platform.
  const mobilePitch = body.split(/[!?]|\.\s/).some(sentence => {
    if (!mentionsMobile(sentence)) return false;
    if (/\bemulat\w*/.test(sentence) && !/\b(?:game|app|release) (?:for|on)\b/.test(sentence)) return false;
    const gameDescription = /\b(?:game|app|demo|download|available|released|platform)\b/.test(sentence);
    const announcement = /\b(?:new|sharing|introducing|for review)\b/.test(sentence) && !body.includes("?");
    return gameReason || pitch || (gameDescription && (title || announcement));
  });
  if (mobileStore.test(body) || mobilePitch) {
    errors.message = mobileError;
  }
  return { required, errors };
}
