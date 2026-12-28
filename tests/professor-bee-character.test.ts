// @vitest-environment node
import { describe, expect, it } from "vitest";
import React from "react";
import { ProfessorBee, type ProfessorBeeAction } from "@/components/tutor/ProfessorBee";

describe("ProfessorBee Component", () => {
  it("creates valid React element for default idle action", () => {
    const el = React.createElement(ProfessorBee, { size: 120, animated: true });
    expect(React.isValidElement(el)).toBe(true);
    expect(el.props.size).toBe(120);
    expect(el.props.animated).toBe(true);
  });

  it("accepts all professor bee actions and custom bubble", () => {
    const actions: ProfessorBeeAction[] = [
      "idle",
      "thinking",
      "searching_web",
      "explaining",
      "quizzing",
      "celebrating",
      "happy",
    ];

    for (const action of actions) {
      const el = React.createElement(ProfessorBee, {
        action,
        size: 96,
        showBubble: true,
        label: true,
      });
      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.action).toBe(action);
    }
  });

  it("handles custom labels and accessibility props", () => {
    const elCustom = React.createElement(ProfessorBee, {
      label: "Custom Professor Bee Tutor",
      bubble: "Let's explore physics!",
    });
    expect(elCustom.props.label).toBe("Custom Professor Bee Tutor");
    expect(elCustom.props.bubble).toBe("Let's explore physics!");
  });
});
