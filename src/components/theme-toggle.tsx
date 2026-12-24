import { toggleThemeAction } from "@/app/actions";
import { Icon } from "./icons";

export function ThemeToggle({ light }: { light: boolean }) {
  const label = light ? "Koyu tema" : "Açık tema";
  return (
    <form action={toggleThemeAction}>
      <button
        className="grid place-items-center size-11 lg:size-9 rounded-lg text-muted hover:bg-raised hover:text-ink"
        aria-label={label}
        title={label}
      >
        <Icon name={light ? "moon" : "sun"} />
      </button>
    </form>
  );
}
