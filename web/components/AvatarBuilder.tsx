"use client";

import { useEffect, useId, useState } from "react";
import AvatarSvg, { DEFAULT_TRAITS } from "@/components/AvatarSvg";
import ChoiceGroup from "@/components/ChoiceGroup";
import { ApiError, describeAvatar, getAvatarOptions, type AvatarOptions, type Traits } from "@/lib/api";

const TRAIT_LABELS: Record<string, string> = {
  face_shape: "Face shape",
  skin_tone: "Skin tone",
  hair_style: "Hair style",
  hair_colour: "Hair colour",
  eyes: "Eyes",
  mouth: "Mouth",
  glasses: "Glasses",
  headwear: "Headwear",
  accessory: "Accessory",
  clothing_colour: "Clothing colour",
  background_colour: "Background colour",
};

const label = (id: string) => {
  const text = id.replace(/-/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

// Live SVG preview, a text description that pre-fills the choices, and manual editing.
export default function AvatarBuilder({
  value,
  onChange,
}: {
  value: Traits;
  onChange: (next: Traits) => void;
}) {
  const [options, setOptions] = useState<AvatarOptions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");
  const descriptionId = useId();

  useEffect(() => {
    let cancelled = false;
    getAvatarOptions()
      .then((data) => {
        if (!cancelled) setOptions(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError("The avatar choices could not be loaded. Reload the page.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function suggest() {
    setBusy(true);
    setMessage("");
    setProblem("");
    try {
      const result = await describeAvatar(description.trim());
      onChange(result.traits);
      setMessage(
        result.source === "model"
          ? "Suggestion applied. You can change any choice below."
          : "We could not turn that into choices, so the starting avatar is shown. Try rewording it, or choose below.",
      );
    } catch (error) {
      setProblem(
        error instanceof ApiError
          ? error.message
          : "Suggestions are unavailable right now. You can still choose below.",
      );
    } finally {
      setBusy(false);
    }
  }

  const traits = { ...DEFAULT_TRAITS, ...value };

  return (
    <div className="avatar-builder">
      <div className="avatar-preview">
        <AvatarSvg traits={traits} size={200} label="Your avatar preview" />
      </div>

      <div className="avatar-controls">
        <div className="field">
          <label htmlFor={descriptionId}>Describe your avatar (optional)</label>
          <textarea
            id={descriptionId}
            rows={2}
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="A calm reader with round glasses and curly purple hair"
          />
          <button
            type="button"
            className="button secondary"
            onClick={suggest}
            disabled={busy || description.trim().length < 3}
          >
            {busy ? "Working..." : "Suggest from description"}
          </button>
          <p role="status" className="hint">
            {message}
          </p>
          {problem ? (
            <p role="alert" className="error">
              {problem}
            </p>
          ) : null}
        </div>

        {loadError ? (
          <p role="alert" className="error">
            {loadError}
          </p>
        ) : null}
        {options
          ? Object.entries(options.traits).map(([trait, values]) => (
              <ChoiceGroup
                key={trait}
                legend={TRAIT_LABELS[trait] ?? label(trait)}
                name={`avatar-${trait}`}
                type="radio"
                compact
                options={values.map((id) => ({ id, label: label(id) }))}
                selected={[traits[trait] ?? options.defaults[trait]]}
                onChange={([next]) => onChange({ ...traits, [trait]: next })}
              />
            ))
          : null}
      </div>
    </div>
  );
}
