import Link from "next/link";

/** For a guest who opens an invite. Adding an email keeps their books, and the invite still works after. */
export function GroupNeedsAccount() {
  return (
    <div className="card stack">
      <h2>One step first</h2>
      <p>Groups need an account. Add an email and password in your profile, and your books, notes and cards all stay. Then open this invite again.</p>
      <Link className="button" href="/profile#account">Add my email</Link>
    </div>
  );
}
