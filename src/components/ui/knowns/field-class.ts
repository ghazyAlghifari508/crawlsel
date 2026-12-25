/** @registry name="knowns-field" type="lib" title="Field look" description="The shared look of text fields: hairline ring and a soft focus ring." */
import { cn } from "~/lib/knowns/utils";

/** The surface of a field: card fill, a hairline ring and a whisper of shadow. */
export const SURFACE = cn(
  "bg-card text-foreground shadow-[0_0_0_1px_color-mix(in_srgb,var(--foreground)_14%,transparent),0_1px_2px_rgb(0_0_0/0.04)]",
  "transition-[box-shadow] duration-(--kn-dur) ease-(--kn-ease-out) motion-reduce:transition-none",
);
