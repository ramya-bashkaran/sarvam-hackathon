import { Nav } from "@/components/shell/Nav";

export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell">
      <Nav />
      <main className="page">{children}</main>
    </div>
  );
}
