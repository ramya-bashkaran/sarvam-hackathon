"use client";
import { useEffect, useRef, useState } from "react";

interface Props {
  isOn: boolean;
  onToggle?: () => void;
}

type FlyState = "hidden" | "fly-in" | "fly-out";

/** An animated BookieBee carrying a hanging lamp that flies in to toggle the reading light. */
export function BeeLamp({ isOn }: Props) {
  const [flyState, setFlyState] = useState<FlyState>("hidden");
  const [swinging, setSwinging] = useState(false);
  const isFirstMount = useRef(true);

  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    // Trigger fly-in animation sequence on toggle
    setFlyState("fly-in");

    const swingTimer = setTimeout(() => {
      setSwinging(true);

      const flyOutTimer = setTimeout(() => {
        setFlyState("fly-out");
      }, 700);

      const finishTimer = setTimeout(() => {
        setFlyState("hidden");
        setSwinging(false);
      }, 2700);

      return () => {
        clearTimeout(flyOutTimer);
        clearTimeout(finishTimer);
      };
    }, 1400);

    return () => {
      clearTimeout(swingTimer);
    };
  }, [isOn]);

  return (
    <div className={`bee-light-scene ${isOn ? "light-on" : "light-off"}`} aria-hidden="true">
      {/* Warm ambient spotlight */}
      <div className="bee-lamp-glow" />

      {/* Flying Bee carrying the swinging lamp */}
      {flyState !== "hidden" && (
        <div className={`bee-lamp-flyer ${flyState}`}>
          <div className="carrier-body">
            <div className="carrier-wing one" />
            <div className="carrier-wing two" />
            <div className="carrier-antenna" />
            <div className="carrier-face">{isOn ? "✧ᴗ✧" : "◕ᴗ◕"}</div>
            <div className="carrier-cheek" />
          </div>
          <div className="carrier-rope" />
          <div className={`carrier-lamp ${swinging ? "swing" : ""}`}>
            <div className="carrier-shade" />
            <div className="carrier-bulb" />
          </div>
        </div>
      )}
    </div>
  );
}
