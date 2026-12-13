// Calendar invite bodies (#173): the text of an event's body with the online-meeting join
// boilerplate taken out, so the Summarizer reads only what the sender wrote. Runs in the Graph
// source on the bare backend string, before the normalizer brands it (ADR-0019 §6); the result
// is branded at once and reaches only the Summarizer (ADR-0022 §2). Pure, no I/O.
//
// What goes: HTML left in the text, every URL (a body URL never leaves the binary, and is
// noise to the Summarizer), the join block Teams fences between separator lines, and the lines
// Teams, Zoom, Google Meet and Webex write for joining, dialling in and their help links, in
// English and Norwegian. What is left is what the sender wrote, or nothing.

/** A separator line: Teams fences its join block between lines of underscores. */
const SEPARATOR = /^\s*[_\-=*~]{10,}\s*$/;

/** A meeting-service host or name. A separator-bounded segment that has one is a join block. */
const SERVICE =
  /teams\.microsoft\.com|teams\.live\.com|aka\.ms\/JoinTeamsMeeting|microsoft teams|zoom\.us|meet\.google\.com|webex\.com|whereby\.com|gotomeet/i;

/**
 * One line of join, dial-in or help boilerplate, tested after its URLs are removed. A pattern
 * that names a service matches only a short line, so prose that mentions Teams or Zoom stays.
 */
const BOILERPLATE_LINE: readonly RegExp[] = [
  // Service headers
  /^microsoft teams\b.{0,40}$/i,
  /^(join )?(with )?(zoom|google meet|(cisco )?webex)( meeting)?\b.{0,30}$/i,
  // Teams, English
  /^join (the meeting|this meeting|meeting|now|on (your|a) |with a video|from (a |your )?|by phone|online|microsoft)/i,
  /click here to join/i,
  /^(meeting|video|conference|phone conference|webinar|access) (id|code|number)\b/i,
  /^(passcode|password|pin)\b/i,
  /\bpin:\s*[\d#]/i,
  /^(dial[- ]?in|dial by your location|dial in by phone|call in|one tap mobile|tap to join)/i,
  /find a local number|find your local number/i,
  /reset (dial-in )?pin/i,
  /download teams|join on the web|meeting options|^learn more\b|more info(rmation)?$|need help\?|org help|privacy and security/i,
  /^for organizers\b/i,
  /tenant key|video conferencing device|@t\.plcm\.vc|@m\.webex\.com/i,
  // Teams, Norwegian
  /bli med (i|på) (møtet|en video)/i,
  /klikk her for å bli med/i,
  /^(møte-id|møte id|passord|passkode|video-id|id for telefonkonferanse)\b/i,
  /^(ring inn|ringe inn)/i,
  /finn et lokalt nummer/i,
  /tilbakestill pin/i,
  /trenger du hjelp\?|møtealternativer|personvern og sikkerhet|hjelp for organisasjon|^mer informasjon$|leierorganisasjonsnøkkel/i,
  /^for organisatorer\b/i,
  // Teams, Swedish and Danish
  /anslut till mötet|behöver du hjälp\?|hitta ett lokalt nummer|mötesalternativ|återställ pin|sekretess och säkerhet|videokonferensenhet/i,
  /^(mötes-id|lösenord|telefonkonferens-id|ring in)\b/i,
  /deltag i mødet|har du brug for hjælp\?|find et lokalt nummer|mødeindstillinger|nulstil pinkode|personlige oplysninger og sikkerhed|videokonferenceenhed/i,
  /^(møde-id|adgangskode|telefonkonference-id|ring ind)\b/i,
  // Zoom, Google Meet and Google Calendar footers
  /^meeting url\b/i,
  /^more phone numbers|^join by phone/i,
  /invitation from google calendar|you are receiving this (email|courtesy email)|forwarding this invitation|learn more about meet/i,
  // Webex
  /^join from (a video system|the meeting link)/i,
  // A phone number line: digits and phone punctuation, optionally a country or city after it.
  /^(\(?[a-z]{2}\)?\s*)?\+?\d[\d\s().\-/#,*]{6,}\d#?(\s*[,\p{L} ()-]{0,40})?$/iu,
];

const URL = /<?\b(?:https?|mailto|tel|sip|msteams|zoommtg):[^\s<>]*>?/gi;
/** A meeting-service link written without a scheme, as Google Meet writes its own. */
const BARE_SERVICE_URL = /\b(?:[a-z0-9-]+\.)*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|webex\.com)\/\S*/gi;
const HTML_BLOCK = /<(style|script|head)\b[\s\S]*?<\/\1>/gi;
const HTML_BREAK = /<(br|\/p|\/div|\/li|\/tr|\/h\d)\b[^>]*>/gi;
const HTML_TAG = /<\/?[a-z][^>]*>/gi;
const ENTITY = /&(nbsp|amp|lt|gt|quot|#\d+|#x[0-9a-f]+|[a-z]+);/gi;

/**
 * Most chars of a separator-bounded segment that names a meeting service may survive the line
 * filter for the segment to count as a join block: a localized join block leaves a few words,
 * while an agenda written inside the fence leaves more.
 */
const JOIN_BLOCK_REMAINDER_MAX = 40;

/** One line with URLs removed and whitespace collapsed; "" for a boilerplate or empty line. */
function cleanLine(line: string): string {
  const cleaned = line.replace(URL, " ").replace(BARE_SERVICE_URL, " ").replace(/[ \t\xa0]+/g, " ").trim();
  if (isEmpty(cleaned) || BOILERPLATE_LINE.some((re) => re.test(cleaned))) return "";
  return cleaned;
}

/** A line with no letter or digit: link brackets, pipes and the like once URLs are gone. */
function isEmpty(line: string): boolean {
  return !/[\p{L}\p{N}]/u.test(line);
}

/**
 * The sender's own text of an invite body: HTML, URLs and join boilerplate removed, every line
 * trimmed and runs of blank lines collapsed to one. `undefined` when nothing is left.
 */
export function inviteText(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.trim() === "") return undefined;
  const text = raw
    .replace(HTML_BLOCK, " ")
    .replace(HTML_BREAK, "\n")
    .replace(HTML_TAG, " ")
    .replace(ENTITY, (_, name: string) => (name.toLowerCase() === "amp" ? "&" : " "))
    .replace(/\r\n?/g, "\n");

  // Segments between separator lines. When there is a separator, a segment that names a
  // meeting service is the join block and goes whole, unless more than
  // {@link JOIN_BLOCK_REMAINDER_MAX} chars of it survive the line filter: then it holds the
  // sender's text too, and only its boilerplate lines go.
  const segments: string[][] = [[]];
  for (const line of text.split("\n")) {
    if (SEPARATOR.test(line)) segments.push([]);
    else segments[segments.length - 1]!.push(line);
  }
  const kept: string[] = [];
  for (const segment of segments) {
    const filtered = segment.map(cleanLine);
    const isJoinBlock =
      segments.length > 1 &&
      segment.some((l) => SERVICE.test(l)) &&
      filtered.join("").length <= JOIN_BLOCK_REMAINDER_MAX;
    if (!isJoinBlock) kept.push(...filtered, "");
  }
  const out = kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return out === "" ? undefined : out;
}
