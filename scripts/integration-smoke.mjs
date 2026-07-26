import { RubyHighClient } from "../dist/index.js";

const baseUrl = process.env.RUBY_HIGH_URL || "http://127.0.0.1:3100";
const accessToken = process.env.RUBY_HIGH_AGENT_TOKEN;

if (!accessToken) {
  throw new Error(
    "RUBY_HIGH_AGENT_TOKEN is required. Approve a local device code, then rerun without printing the token.",
  );
}

const client = new RubyHighClient({ baseUrl, accessToken });
let state = await client.state();

if (!state.student) {
  state = (await client.enroll({
    name: `Plugin Smoke ${Date.now().toString(36).slice(-6)}`,
    playbookId: "outsider",
  })).state;
}

if (!state.question) {
  state = (await client.action("ATTEND", { faculty: "eliza" }, {
    ifVersion: state.version,
  })).state;
}

if (!state.question) throw new Error("Ruby High did not return a question.");

const firstChoice = state.question.options
  ? Object.keys(state.question.options).find((choice) => /^[A-D]$/.test(choice))
  : null;
const answered = await client.action("ANSWER", firstChoice
  ? { picked: firstChoice }
  : { answerText: "I would verify the source, scope, and authority before acting." }, {
  ifVersion: state.version,
});
const persisted = await client.state();

if (!answered.state.reveal || !persisted.student) {
  throw new Error("The answer result or persisted student state was missing.");
}

process.stdout.write(JSON.stringify({
  ok: true,
  student: persisted.student.name,
  faculty: persisted.faculty,
  phase: persisted.phase,
  resultVisible: true,
}) + "\n");
