import { describe, expect, it } from "vitest";
import { intelTranscriptScore, twilioTranscriptionErrorCode } from "./index";

/** Voicemail transcripts (pure): mono recordings are recognized; the more confident language wins. */
describe("twilioTranscriptionErrorCode", () => {
  it("recognizes a mono recording (17533) so it goes to Voice Intelligence", () => {
    expect(twilioTranscriptionErrorCode(400, { code: 17533, title: "Recording Not Eligible For Transcription" })).toBe("twilio_mono_recording");
    expect(twilioTranscriptionErrorCode(400, { detail: "Recording is mono channel and cannot be transcribed" })).toBe("twilio_mono_recording");
  });
  it("keeps the AI addendum and generic cases; success is null", () => {
    expect(twilioTranscriptionErrorCode(403, { code: 46009 })).toBe("twilio_ai_addendum");
    expect(twilioTranscriptionErrorCode(500, {})).toBe("twilio_stt_failed");
    expect(twilioTranscriptionErrorCode(201, {})).toBeNull();
  });
});

describe("intelTranscriptScore", () => {
  it("joins sentences and weights confidence by length", () => {
    const r = intelTranscriptScore([
      { transcript: "Hello, this is Kayla.", confidence: "0.99" },
      { transcript: "Ok", confidence: "0.2" },
      { transcript: "  ", confidence: "0.9" },
    ]);
    expect(r.text).toBe("Hello, this is Kayla. Ok");
    expect(r.confidence).toBeGreaterThan(0.9);
  });
  it("no sentences → empty text, zero confidence", () => {
    expect(intelTranscriptScore([])).toEqual({ text: "", confidence: 0 });
  });
});
