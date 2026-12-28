"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Card, CardFields, CardLink } from "@/lib/cards/types";
import { themeStyle } from "@/lib/themes";
import { CardFieldsForm } from "./CardFieldsForm";
import { CardPicture } from "./CardPicture";

const PARTS: { key: keyof CardFields; label: string; empty: string }[] = [
  { key: "use_when", label: "Use it when", empty: "" },
  { key: "fails_when", label: "It doesn't work when", empty: "" },
  { key: "my_example", label: "My example", empty: "When have you seen this in your own life?" },
  { key: "next_step", label: "What I will do", empty: "What's one small thing you'll try?" },
];

export function CardDetail({ card, links }: { card: Card; links: CardLink[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "picture" | "delete">("view");
  const [error, setError] = useState("");
  const theme = card.books?.genre ?? "general";

  async function save(fields: CardFields): Promise<string | null> {
    const trimmed = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, value.trim()]));
    const { error } = await createClient().from("cards").update(trimmed).eq("id", card.id);
    if (error) return "We couldn't save that. Try again.";
    setMode("view");
    router.refresh();
    return null;
  }

  async function remove() {
    const { error } = await createClient().from("cards").delete().eq("id", card.id);
    if (error) return setError("We couldn't delete this card. Try again.");
    router.push("/library/cards");
    router.refresh();
  }

  if (mode === "edit") {
    const { name, idea, use_when, fails_when, my_example, next_step } = card;
    return (
      <>
        <h1>Edit card</h1>
        <div className="card">
          <CardFieldsForm
            initial={{ name, idea, use_when, fails_when, my_example, next_step }} language={card.language} saveLabel="Save changes" onSave={save}
            actions={<button type="button" className="button quiet" onClick={() => setMode("view")}>Cancel</button>}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <article className="model-card full" data-theme={theme} style={themeStyle(theme)}>
        <h1 className="model-name" lang={card.language}>{card.name}</h1>
        <p className="model-idea" lang={card.language}>{card.idea}</p>
        <dl>
          {PARTS.filter(({ key, empty }) => card[key] || empty).map(({ key, label, empty }) => (
            <div key={key}>
              <dt>{label}</dt>
              {card[key] ? <dd lang={card.language}>{card[key]}</dd> : <dd><button className="link" onClick={() => setMode("edit")}>{empty}</button></dd>}
            </div>
          ))}
        </dl>
        <figure className="card-source">
          <figcaption>{card.book_title}, {card.chapter_title || `chapter ${card.chapter_position + 1}`}</figcaption>
          {card.source_quote && <blockquote>{card.source_quote}</blockquote>}
          {card.book_id && (
            <Link href={`/read/${card.book_id}?chapter=${card.chapter_position}${card.source_paragraph === null ? "" : `&p=${card.source_paragraph}`}`}>
              {card.source_paragraph === null ? "Open the chapter" : "Read the passage"}
            </Link>
          )}
        </figure>
      </article>
      {links.length > 0 && (
        <section>
          <h2>Linked cards</h2>
          <ul className="linked">
            {links.map((link) => <li key={link.id}><Link href={`/library/cards/${link.id}`}>{link.name}</Link>{link.reason && <p>{link.reason}</p>}</li>)}
          </ul>
        </section>
      )}
      {mode === "picture" && <CardPicture card={card} onClose={() => setMode("view")} />}
      {mode === "delete" ? (
        <div className="notice stack" role="alert">
          <p>Delete this card? You can&apos;t undo this.</p>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button className="button danger" onClick={() => void remove()}>Delete card</button>
            <button className="button quiet" onClick={() => setMode("view")}>Keep it</button>
          </div>
        </div>
      ) : (
        <div className="row">
          {mode !== "picture" && <button className="button" onClick={() => setMode("picture")}>Share as a picture</button>}
          <button className="button quiet" onClick={() => setMode("edit")}>Edit card</button>
          <button className="link danger" onClick={() => setMode("delete")}>Delete card</button>
        </div>
      )}
    </>
  );
}
