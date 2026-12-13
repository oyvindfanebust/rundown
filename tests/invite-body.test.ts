import { test, expect, describe } from "bun:test";
import { inviteText } from "../src/sources/graph/invite-body.ts";

// The invite-body boilerplate strip (#173), run by the Graph source before branding. The
// templates below mirror the plain-text join blocks Teams, Zoom and Google Meet write.

const RULE = "_".repeat(80);

const TEAMS_EN = [
  RULE,
  "Microsoft Teams Need help?<https://aka.ms/JoinTeamsMeeting?omkt=en-US>",
  "Join the meeting now<https://teams.microsoft.com/l/meetup-join/19%3ameeting>",
  "Meeting ID: 330 123 456 789",
  "Passcode: Ab12cd",
  "________________________________",
  "Dial in by phone",
  "+47 21 40 00 00,,123456789# Norway, Oslo",
  "Find a local number<https://dialin.teams.microsoft.com/x>",
  "Phone conference ID: 123 456 789#",
  "For organizers: Meeting options<https://teams.microsoft.com/meetingOptions/> | Reset dial-in PIN<https://dialin.teams.microsoft.com/usp/pstnconferencing>",
  "Org help<https://example.test/help> | Privacy and security<https://example.test/privacy>",
  RULE,
].join("\n");

const TEAMS_NO = [
  RULE,
  "Microsoft Teams Trenger du hjelp?<https://aka.ms/JoinTeamsMeeting?omkt=nb-NO>",
  "Bli med i møtet nå<https://teams.microsoft.com/l/meetup-join/abc>",
  "Møte-ID: 330 123 456 789",
  "Passord: Ab12cd",
  "Ring inn via telefon",
  "Finn et lokalt nummer<https://dialin.teams.microsoft.com/x>",
  "ID for telefonkonferanse: 123 456 789#",
  "For organisatorer: Møtealternativer<https://teams.microsoft.com/x> | Tilbakestill PIN-kode for oppringing<https://x>",
  RULE,
].join("\n");

const ZOOM = [
  "Join Zoom Meeting",
  "https://us02web.zoom.us/j/81234567890?pwd=abc",
  "",
  "Meeting ID: 812 3456 7890",
  "Passcode: 123456",
  "One tap mobile",
  "+4721930000,,81234567890#,,,,*123456# Norway",
  "",
  "Dial by your location",
  "        +47 2193 0000 Norway",
  "Find your local number: https://us02web.zoom.us/u/abc",
].join("\n");

const MEET = [
  "Join with Google Meet",
  "meet.google.com/abc-defg-hij",
  "Join by phone",
  "(US) +1 555-010-0123 PIN: 123456789#",
  "More phone numbers: https://tel.meet/abc-defg-hij?pin=123",
  "",
  "Invitation from Google Calendar: https://calendar.google.com/calendar/",
  "You are receiving this email because you are an attendee on the event.",
  "Forwarding this invitation could allow any recipient to send a response to the organizer.",
].join("\n");

const AGENDA = "Agenda:\n1. Review the Q3 numbers\n2. Decide on the vendor shortlist";

describe("inviteText", () => {
  test("a body that is only a join block leaves nothing", () => {
    for (const block of [TEAMS_EN, TEAMS_NO, ZOOM, MEET]) expect(inviteText(block)).toBeUndefined();
  });

  test("the sender's text before a join block survives, its lines kept", () => {
    expect(inviteText(`${AGENDA}\n\n${TEAMS_EN}`)).toBe(AGENDA);
    expect(inviteText(`${AGENDA}\n\n${TEAMS_NO}`)).toBe(AGENDA);
    expect(inviteText(`${AGENDA}\n\n${ZOOM}`)).toBe(AGENDA);
    expect(inviteText(`${AGENDA}\n\n${MEET}`)).toBe(AGENDA);
  });

  test("text inside a fenced segment that names a service survives when there is enough of it", () => {
    const body = [RULE, "We will walk through the Microsoft Teams rollout plan and agree the pilot group.", "Join the meeting now<https://teams.microsoft.com/l/x>", RULE].join("\n");
    expect(inviteText(body)).toBe("We will walk through the Microsoft Teams rollout plan and agree the pilot group.");
  });

  test("every URL is removed, the link text kept", () => {
    const body = "Read the brief<https://evil.example/brief> before we meet, or mailto:a@b.test, and https://x.example/y.";
    expect(inviteText(body)).toBe("Read the brief before we meet, or and");
  });

  test("HTML left in the text is removed", () => {
    const body = "<html><head><style>p{color:red}</style></head><body><p>Purpose: pick a date</p><div>for the launch&nbsp;event &amp; party</div></body></html>";
    expect(inviteText(body)).toBe("Purpose: pick a date\nfor the launch event & party");
  });

  test("blank-line runs collapse and lines are trimmed", () => {
    expect(inviteText("  first  \r\n\r\n\r\n\r\n   second\t ")).toBe("first\n\nsecond");
  });

  test("no body, a blank body or a non-string leaves nothing", () => {
    for (const v of [undefined, null, "", "   \n ", 42, { content: "x" }]) expect(inviteText(v)).toBeUndefined();
  });
});
