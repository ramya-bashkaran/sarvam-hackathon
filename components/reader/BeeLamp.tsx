import { Bee } from "@/components/bee/Bee";
import type { ThemeKey } from "@/lib/themes";

/** When the reader touches the lamp, BookieBee flies in with one, and the room dims or brightens. `turns` counts the touches. */
export function BeeLamp({ on, turns, outfit }: { on: boolean; turns: number; outfit: ThemeKey }) {
  return (
    <div className="lamp-scene" data-on={on || undefined} aria-hidden="true">
      <div className="lamp-glow" />
      {turns > 0 && (
        <div className="lamp-flyer" key={turns}>
          <Bee outfit={outfit} size={84} action="flutter" />
          <div className="lamp"><i className="rope" /><i className="shade" /><i className="bulb" /></div>
        </div>
      )}
    </div>
  );
}
