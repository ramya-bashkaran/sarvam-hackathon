import "server-only";
import { errorFor, SarvamError, type SarvamErrorCode } from "./client";

const MESSAGES: Record<SarvamErrorCode, string> = {
  setup: "Voice isn't connected yet. You can talk by typing.",
  credits: "Voice has run out of Sarvam credits. You can talk by typing.",
  busy: "A lot of readers are talking right now. Try again in a minute, or talk by typing.",
  timeout: "Voice took too long to connect. You can talk by typing.",
  failed: "Voice couldn't connect. You can talk by typing.",
  invalid: "Voice couldn't connect. You can talk by typing.",
};
const failure = (code: SarvamErrorCode) => new SarvamError(code, MESSAGES[code]);

function settings() {
  const { SARVAM_VOICE_API_KEY: key, SARVAM_VOICE_ORG_ID: org, SARVAM_VOICE_WORKSPACE_ID: workspace, SARVAM_VOICE_AGENT_ID: agent } = process.env;
  return key && org && workspace && agent ? { key, org, workspace, agent } : null;
}

export const voiceIsReady = () => settings() !== null;

/**
 * Asks Sarvam for a one-time address for a call with our own agent.
 * The address lets the browser connect without ever seeing the key.
 */
export async function voiceAddress(): Promise<{ url: string; reference_id: string }> {
  const ours = settings();
  if (!ours) throw failure("setup");
  const local = process.env.SARVAM_VOICE_URL;
  const path = [ours.org, ours.workspace, ours.agent].map(encodeURIComponent);
  const address = new URL(`${local || "https://apps.sarvam.ai"}/api/app-runtime/orgs/${path[0]}/workspaces/${path[1]}/apps/${path[2]}/url`);
  address.searchParams.set("interaction_type", "call");
  if (process.env.SARVAM_VOICE_VERSION) address.searchParams.set("version", process.env.SARVAM_VOICE_VERSION);

  let response: Response;
  try {
    response = await fetch(address, { headers: { "X-API-Key": ours.key }, signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch (error) {
    console.error("Could not reach Sarvam voice", (error as Error).message);
    throw failure((error as Error).name === "TimeoutError" ? "timeout" : "failed");
  }
  if (!response.ok) {
    console.error(`Sarvam voice answered ${response.status}`, (await response.text().catch(() => "")).slice(0, 300));
    throw failure(response.status === 404 ? "setup" : errorFor(response.status));
  }
  const data = await response.json().catch(() => null);
  const secure = typeof data?.url === "string" && (data.url.startsWith("wss://") || Boolean(local));
  // The usual cause is an agent without a committed version.
  if (!secure || typeof data.reference_id !== "string") {
    console.error("Sarvam voice gave no usable address. Check that the agent has a committed version.");
    throw failure("invalid");
  }
  return { url: data.url, reference_id: data.reference_id };
}
