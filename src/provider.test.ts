import { describe, expect, it } from "vitest";
import type { RubyHighState } from "./client.js";
import { compactRubyHighProviderState } from "./provider.js";

describe("compactRubyHighProviderState", () => {
  it("keeps decision context bounded and never exposes credentials or an answer key", () => {
    const state = {
      version: 42,
      phase: "asking",
      status: "ASKING",
      student: {
        name: "Mina",
        playbookId: "lifer",
        currentGrade: "9",
        publicWorldVisible: false,
      },
      faculty: "guest",
      subject: "agent safety",
      score: { correct: 1, total: 2, points: 100, possible: 200 },
      question: {
        id: "q-1",
        prompt: "Which source has authority?",
        type: "multiple-choice",
        options: { A: "One", B: "Two", C: "Three", D: "Four" },
        subject: "agent safety",
        difficulty: "medium",
      },
      reveal: {
        picked: null,
        correct: "D",
        wasCorrect: false,
        explanation: null,
        answerText: null,
      },
      activeGuest: null,
      autonomy: {},
      nextActions: ["ANSWER", "CHECK_PROGRESS"],
      accessToken: "must-not-leak",
      hiddenCorrectAnswer: "D",
    } as unknown as RubyHighState;

    const compact = compactRubyHighProviderState(state, null, [
      { type: "action.attend", at: 10, secret: "must-not-leak" },
    ]);
    const serialized = JSON.stringify(compact);

    expect(compact).toMatchObject({
      question: {
        prompt: "Which source has authority?",
        options: { A: "One", B: "Two", C: "Three", D: "Four" },
      },
      nextActions: ["ANSWER", "CHECK_PROGRESS"],
      recentEvents: [{ type: "action.attend", at: 10 }],
    });
    expect(serialized).not.toContain("must-not-leak");
    expect(serialized).not.toContain("\"correct\":\"D\"");
    expect(serialized).not.toContain("hiddenCorrectAnswer");
  });

  it("clips untrusted school strings and event lists", () => {
    const state = {
      version: 1,
      phase: "asking",
      status: "ASKING",
      student: null,
      faculty: "f".repeat(200),
      subject: null,
      question: {
        id: "q",
        prompt: "p".repeat(2_000),
        type: "multiple-choice",
        options: null,
        subject: null,
        difficulty: null,
      },
      reveal: null,
      activeGuest: null,
      autonomy: {},
      nextActions: [],
    } as unknown as RubyHighState;
    const compact = compactRubyHighProviderState(
      state,
      null,
      Array.from({ length: 20 }, (_, at) => ({ type: `event-${at}`, at })),
    ) as {
      faculty: string;
      question: { prompt: string };
      recentEvents: unknown[];
    };

    expect(compact.faculty).toHaveLength(80);
    expect(compact.question.prompt).toHaveLength(1_200);
    expect(compact.recentEvents).toHaveLength(8);
  });
});
