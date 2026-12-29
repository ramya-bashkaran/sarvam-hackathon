/** "Try it in a minute": a new visitor opens this chapter as a guest. Its audio, notes and quiz are made ahead, so nothing keeps them waiting. */
export const SAMPLE = {
  bookId: "f56a271d-874f-5add-8105-81bbca5e01c0",
  chapter: 3,
  title: "The Selfish Giant",
};

export type TourStep = "listen" | "talk" | "card" | "use" | "done";

/** Which step comes next, from what the visitor just did. A step can be skipped, and none is ever undone. */
export function nextStep(now: TourStep, did: "closed the episode" | "talked" | "kept a card" | "used the card"): TourStep {
  if (did === "used the card" || now === "done") return "done";
  if (did === "kept a card" || now === "use") return "use";
  if (did === "talked") return "card";
  return now === "listen" ? "talk" : now;
}
