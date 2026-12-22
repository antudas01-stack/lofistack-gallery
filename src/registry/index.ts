import { COMPONENT_TYPES, type ComponentEntry, type ComponentType } from "./types";

export const components: ComponentEntry[] = [
  {
    slug: "orbit-loader",
    name: "Orbit Loader",
    type: "loader",
    week: 1,
    addedOn: "2026-10-02",
    summary: "Concentric orbiting arcs that switch to a determinate progress ring when you pass a value.",
    description:
      "An SVG loader with up to three counter-rotating orbits. Leave `progress` empty for an indeterminate spinner, or pass 0–100 and the outer orbit becomes a progress ring with a live percentage. It inherits text color, so it works on any surface and in both themes.",
    sourcePath: "src/components/gallery/orbit-loader.tsx",
    usage: `import { OrbitLoader } from "@/components/gallery/orbit-loader";

// Indeterminate — inherits the text color
<OrbitLoader className="text-indigo-500" label="Fetching orders" />

// Determinate — outer orbit becomes a progress ring
<OrbitLoader size="lg" progress={uploaded} label="Uploading" showLabel />

// Custom color, 2 orbits, slower, paused while queued
<OrbitLoader orbits={2} speed={2.4} color="#f59e0b" paused={isQueued} />`,
    props: [
      { name: "size", type: `"sm" | "md" | "lg" | number`, default: `"md"`, description: "Preset (32 / 48 / 72px) or an exact pixel size." },
      { name: "orbits", type: "1 | 2 | 3", default: "3", description: "How many concentric orbits to render." },
      { name: "speed", type: "number", default: "1.6", description: "Seconds per revolution of the outer orbit. Inner orbits run progressively slower." },
      { name: "color", type: "string", default: `"currentColor"`, description: "Arc and head color. Any CSS color." },
      { name: "trackColor", type: "string", default: "color", description: "Track color, rendered at 15% opacity." },
      { name: "progress", type: "number", description: "0–100. Switches the outer orbit to a determinate ring and the role to progressbar." },
      { name: "label", type: "string", default: `"Loading"`, description: "Accessible name. Also the visible caption when showLabel is on." },
      { name: "showLabel", type: "boolean", default: "false", description: "Show the caption (and percentage) under the loader." },
      { name: "paused", type: "boolean", default: "false", description: "Freeze the animation without unmounting." },
      { name: "className", type: "string", description: "Extra classes for the wrapper — e.g. a text color." },
    ],
    states: ["Indeterminate (1, 2 or 3 orbits)", "Determinate progress 0–100%", "Paused", "Sizes: sm, md, lg, custom px", "Reduced motion (4× slower)"],
    accessibility: [
      `Indeterminate mode uses role="status" with a polite live region and a screen-reader label.`,
      `Determinate mode uses role="progressbar" with aria-valuenow / min / max.`,
      "The SVG is aria-hidden; the label carries the meaning.",
      "prefers-reduced-motion slows the rotation 4× instead of removing the feedback.",
    ],
    prompt: `Build a reusable React + TypeScript + Tailwind loader component called OrbitLoader.

Visual: an SVG (viewBox 100x100) with up to 3 concentric orbits (radii 44, 31, 18). Each orbit has a faint track (15% opacity) and a rounded arc segment with a solid "head" dot at its leading edge. Orbits rotate at different speeds and alternate direction so it feels like a small solar system.

Props (typed interface): size ("sm" | "md" | "lg" | number px), orbits (1–3), speed (seconds per outer revolution), color (default currentColor so it inherits text color), trackColor, progress (0–100), label, showLabel, paused, className.

Behaviour:
- No progress → indeterminate: role="status", aria-live polite, sr-only label.
- progress given → the outer orbit becomes a determinate progress ring (stroke-dashoffset, smooth transition) with the head dot at the end of the progress; role="progressbar" with aria-valuenow/min/max; caption shows "Label · 42%".
- paused freezes animation via animation-play-state.
- prefers-reduced-motion slows the animation 4x instead of removing it.
- Keep it self-contained: keyframes ship with the component via a React 19 <style href precedence> tag, no global CSS or dependencies.
- Clamp progress to 0–100 and orbits to 1–3. No hardcoded colors or sizes.`,
  },
  {
    slug: "signal-input",
    name: "Signal Input",
    type: "input",
    week: 1,
    addedOn: "2026-10-02",
    summary: "A text field with a live signal bar that sweeps while validating and fills green or red with the result.",
    description:
      "A labelled text input built for async validation — username checks, coupon codes, invite links. A thin signal bar along the bottom edge shows focus, sweeps while loading, then fills with the result. It also supports a leading icon, a clear button, a character counter, three sizes, and works controlled or uncontrolled.",
    sourcePath: "src/components/gallery/signal-input.tsx",
    usage: `import { SignalInput } from "@/components/gallery/signal-input";

const [value, setValue] = useState("");
const status = useUsernameCheck(value); // "idle" | "loading" | "success" | "error"

<SignalInput
  label="Username"
  hint="3–20 characters. Letters, numbers and dashes."
  placeholder="lofi-builder"
  value={value}
  onChange={(e) => setValue(e.target.value)}
  status={status}
  statusMessage={status === "error" ? "That name is taken" : "Nice — it's available"}
  leadingIcon={<AtIcon />}
  maxLength={20}
  showCount
  clearable
  onClear={() => setValue("")}
/>`,
    props: [
      { name: "label", type: "string", required: true, description: "Visible label, linked to the input via htmlFor." },
      { name: "hint", type: "string", description: "Helper text shown while idle or loading." },
      { name: "status", type: `"idle" | "loading" | "success" | "error"`, default: `"idle"`, description: "Drives the signal bar, trailing icon, border and message color." },
      { name: "statusMessage", type: "string", description: "Shown for success / error. Falls back to hint." },
      { name: "size", type: `"sm" | "md" | "lg"`, default: `"md"`, description: "Field height and font size." },
      { name: "leadingIcon", type: "ReactNode", description: "Decorative icon before the text. Picks up the accent color on focus." },
      { name: "clearable", type: "boolean", default: "false", description: "Show a clear button when the field has a value." },
      { name: "onClear", type: "() => void", description: "Called after clearing. Reset value here when controlled." },
      { name: "showCount", type: "boolean", default: "false", description: "Live character counter. Requires maxLength." },
      { name: "ref", type: "Ref<HTMLInputElement>", description: "Forwarded to the native input (React 19 ref-as-prop)." },
      { name: "...rest", type: "InputHTMLAttributes", description: "Every native input attribute — type, name, placeholder, disabled, required, etc." },
    ],
    states: ["Default", "Hover", "Focus (accent ring + bar)", "Loading (sweeping bar + spinner)", "Success", "Error (shake + alert color)", "Disabled", "Read-only", "Counter at limit"],
    accessibility: [
      "Always-visible <label> bound with htmlFor / id.",
      "aria-invalid on error and aria-busy while loading.",
      "Hint and status messages are linked via aria-describedby and announced through a polite live region.",
      "The clear button is a real <button> with an aria-label and a visible focus ring.",
      "Shake animation is disabled under prefers-reduced-motion.",
      "Status colors meet WCAG AA contrast on light and dark surfaces.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 input component called SignalInput, designed for async validation (e.g. checking if a username is available).

Core idea: a 2px "signal bar" runs along the bottom edge of the field. It grows from the left on focus (indigo), shows an indeterminate sweeping segment while status="loading", fills emerald on success and rose on error. On error the field also does a short shake (disabled under prefers-reduced-motion).

Props (typed interface extending native input attributes, minus size/prefix): label (required, always visible), hint, status ("idle" | "loading" | "success" | "error"), statusMessage, size ("sm" | "md" | "lg"), leadingIcon (ReactNode), clearable + onClear, showCount (uses maxLength), className, ref (React 19 ref-as-prop, merged with an internal ref so the clear button can refocus the input).

Requirements:
- Works controlled (value + onChange) and uncontrolled (defaultValue).
- Trailing area: clear button (only when there is a value and the field is not disabled/read-only) + status icon (spinner / check / alert).
- States: hover, focus-within ring, loading, success, error, disabled (muted, not-allowed cursor), read-only, counter turns amber at the limit.
- Accessibility: label htmlFor/id via useId, aria-invalid, aria-busy, aria-describedby pointing to a polite live-region message, clear button with aria-label and focus-visible ring, AA contrast in light and dark mode.
- Self-contained: no dependencies, keyframes shipped with the component via a React 19 <style href precedence> tag.`,
  },
  {
    slug: "hold-to-confirm-button",
    name: "Hold-to-Confirm Button",
    type: "button",
    week: 2,
    addedOn: "2026-10-09",
    summary: "A button for risky actions: press and hold while it fills, and only a completed hold runs the action.",
    description:
      "Replaces the “Are you sure?” dialog for destructive or important actions. The user presses and holds while a solid fill sweeps across, revealing an inverted copy of the label. Let go early and it springs back; complete the hold and `onConfirm` runs. Works with mouse, touch, and Space or Enter, and shows a pending state when `onConfirm` returns a promise.",
    sourcePath: "src/components/gallery/hold-to-confirm-button.tsx",
    usage: `import { HoldToConfirmButton } from "@/components/gallery/hold-to-confirm-button";

<HoldToConfirmButton
  label="Delete project"
  holdingLabel="Keep holding…"
  confirmedLabel="Project deleted"
  icon={<TrashIcon />}
  duration={1500}
  onConfirm={() => api.deleteProject(id)} // a promise shows the pending state
/>

// Softer tone for non-destructive actions
<HoldToConfirmButton label="Publish" tone="primary" onConfirm={publish} />`,
    props: [
      { name: "label", type: "string", required: true, description: "Resting label." },
      { name: "onConfirm", type: "() => void | Promise<unknown>", required: true, description: "Runs when the hold completes. Return a promise to show a pending spinner; a rejected promise resets the button." },
      { name: "holdingLabel", type: "string", default: `"Keep holding…"`, description: "Shown while the user holds." },
      { name: "confirmedLabel", type: "string", default: `"Done"`, description: "Shown after the hold completes." },
      { name: "duration", type: "number", default: "1500", description: "Hold time in milliseconds." },
      { name: "tone", type: `"danger" | "primary" | "neutral"`, default: `"danger"`, description: "Color scheme for the base and fill." },
      { name: "size", type: `"sm" | "md" | "lg"`, default: `"md"`, description: "Height, padding and font size." },
      { name: "icon", type: "ReactNode", description: "Icon shown before the resting label." },
      { name: "resetAfter", type: "number", default: "2000", description: "Milliseconds before returning to idle after confirming. 0 keeps it confirmed." },
      { name: "ref", type: "Ref<HTMLButtonElement>", description: "Forwarded to the native button (React 19 ref-as-prop)." },
      { name: "...rest", type: "ButtonHTMLAttributes", description: "Native button attributes such as disabled, className, aria-* and data-*." },
    ],
    states: ["Idle", "Hover", "Focus-visible ring", "Holding (fill progress + press-in)", "Cancelled (fill springs back)", "Pending (async onConfirm)", "Confirmed (check + pop)", "Disabled"],
    accessibility: [
      "A native <button>, so it's focusable and announced as a button.",
      "Hold with Space or Enter. Key repeat is ignored and releasing the key cancels.",
      "aria-describedby explains “Press and hold for 1.5 seconds to confirm.”",
      "A polite live region announces holding, working and confirmed.",
      "aria-disabled while pending or confirmed so a second action can't fire.",
      "The button keeps its width across labels, and the pop animation is disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called HoldToConfirmButton: a press-and-hold button that replaces "Are you sure?" dialogs for risky actions.

Interaction:
- pointerdown (primary button, with pointer capture) or keydown Space/Enter (ignore key repeat) starts the hold. A setTimeout decides completion after \`duration\` ms; requestAnimationFrame only paints the progress, so a throttled tab can't stall it.
- Progress drives a fill layer: an absolutely positioned, solid-colored copy of the button content revealed left-to-right with clip-path: inset(0 X% 0 0), so the label inverts as the fill passes it. No transition while holding; a 380ms ease back to 0 when cancelled.
- Releasing early (pointerup, pointercancel, lost capture, keyup, blur) cancels.
- On completion call onConfirm(). If it returns a promise show a pending spinner, and reset to idle if it rejects. Then show a confirmed state (check icon + scale pop + soft ring burst) and reset after \`resetAfter\` ms (0 = stay confirmed).

Props (typed, extending native button attributes minus children/onClick): label, holdingLabel, confirmedLabel, duration, onConfirm, tone ("danger" | "primary" | "neutral"), size ("sm" | "md" | "lg"), icon, resetAfter, ref (React 19 ref-as-prop).

Details:
- Stack all labels in one CSS grid cell (inactive ones invisible) so the width never jumps.
- Press-in scale while holding, touch-none and select-none, block the long-press context menu.
- Accessibility: native button, aria-describedby hint "Press and hold for N seconds to confirm" and a polite live region placed outside the button so they don't pollute its name, aria-disabled while pending/confirmed, focus-visible ring per tone, AA contrast in light and dark mode.
- Self-contained: no dependencies, keyframes shipped via a React 19 <style href precedence> tag, animations off under prefers-reduced-motion.`,
  },
  {
    slug: "morphing-area-chart",
    name: "Morphing Area Chart",
    type: "chart",
    week: 2,
    addedOn: "2026-10-09",
    summary: "A glowing analytics area chart that morphs smoothly between 7D, 30D and 90D, with a hover crosshair.",
    description:
      "A dashboard-style area chart with a smooth monotone curve, gradient fill and a glowing line. The headline number and the ▲/▼ change badge sit on top. Switch ranges and both the curve and the number animate to the new data instead of jumping. Hover, or focus and use the arrow keys, to get a crosshair and tooltip. It resizes to its container and works as a full chart or a tiny sparkline.",
    sourcePath: "src/components/gallery/morphing-area-chart.tsx",
    usage: `import { MorphingAreaChart } from "@/components/gallery/morphing-area-chart";

<MorphingAreaChart
  title="Revenue"
  valuePrefix="$"
  defaultRange="30d"
  ranges={[
    { id: "7d", label: "7D", points: last7 },   // [{ label: "Oct 9", value: 1920 }, …]
    { id: "30d", label: "30D", points: last30 },
    { id: "90d", label: "90D", points: last90 },
  ]}
/>

// Sparkline: no header, no axis
<MorphingAreaChart title="Visitors" ranges={ranges} height={90} showHeader={false} showAxis={false} />`,
    props: [
      { name: "title", type: "string", required: true, description: "Chart title. Also used for the accessible name and data table caption." },
      { name: "ranges", type: "{ id; label; points: { label; value }[] }[]", required: true, description: "One dataset per range tab. Ranges can have different lengths; the curve still morphs." },
      { name: "defaultRange", type: "string", default: "first range", description: "id of the range shown first." },
      { name: "summary", type: `"sum" | "average" | "last"`, default: `"sum"`, description: "What the headline number shows for the active range." },
      { name: "color", type: "string", default: `"#8b5cf6"`, description: "Line, glow, gradient fill and focus ring color." },
      { name: "valuePrefix / valueSuffix", type: "string", default: `""`, description: "Units around every value, e.g. \"$\" or \" ms\"." },
      { name: "higherIsBetter", type: "boolean", default: "true", description: "Set false for latency, cost or churn, so a rise turns the badge red." },
      { name: "height", type: "number", default: "240", description: "Plot height in px. Width follows the container." },
      { name: "showHeader", type: "boolean", default: "true", description: "Title, headline, change badge and range tabs." },
      { name: "showAxis", type: "boolean", default: "true", description: "Gridlines and axis labels. Turn off with showHeader for a sparkline." },
      { name: "morphDuration", type: "number", default: "700", description: "Morph animation length in ms. 0 disables it." },
      { name: "className", type: "string", description: "Extra classes for the wrapper." },
    ],
    states: ["Default", "Morphing between ranges", "Hover crosshair + tooltip", "Keyboard focus (arrow keys)", "Good change (green) / bad change (red), respecting higherIsBetter", "Single range (no tabs)", "Empty range", "Sparkline (no header or axis)", "Reduced motion (instant switch)"],
    accessibility: [
      "Range tabs are a radiogroup with aria-checked.",
      "The plot is focusable. Left and right arrows step through the points, and Home and End jump to the ends.",
      "A polite live region reads the active point, e.g. “Oct 9: $1,920”.",
      "A visually hidden data table gives screen readers the full series.",
      "The change badge has hidden text saying “Up” or “Down”, so meaning doesn't rely on color alone.",
      "prefers-reduced-motion switches ranges instantly with no morph.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 chart component called MorphingAreaChart: a premium analytics area chart that morphs between time ranges.

Props (typed): title, ranges ({ id, label, points: { label, value }[] }[]), defaultRange, summary ("sum" | "average" | "last"), color, valuePrefix, valueSuffix, higherIsBetter, height, showHeader, showAxis, morphDuration, className.

Rendering (SVG, no chart library):
- Width follows the container via ResizeObserver; height from props. Padding leaves room for y labels (compact numbers like $1.2k) and x labels (first / middle / last, five when wide).
- Smooth curve with monotone cubic (Fritsch–Carlson) interpolation so it never overshoots. Sample the curve at a fixed 120 points so ranges with different lengths (7 / 30 / 90) can morph into each other.
- Glowing 2.5px line (drop-shadow in the line color), a vertical gradient area fill (38% → 0%), dashed gridlines at 0/25/50/75/100% of a "nice" rounded max.
- Header: title, big compact headline (sum/average/last of the range), ▲/▼ change badge (last vs first point; green when the change is good, red when bad, flipped by higherIsBetter=false; sr-only "Up"/"Down"), and segmented range tabs (radiogroup).

Morph: on tab click, animate from the currently shown shape to the new one over morphDuration ms with easeInOutCubic. Interpolate every sample, the y max and the headline number with requestAnimationFrame. Start it in the click handler (no setState in effects). Skip it under prefers-reduced-motion.

Interaction & accessibility:
- Pointer move picks the nearest data point: dashed crosshair, a dot with a soft halo, and a floating tooltip (full formatted value + label) clamped inside the chart.
- The plot is focusable (role="group" with instructions in its aria-label). ArrowLeft/Right step points, Home/End jump. Values are announced through a polite live region.
- A visually hidden <table> holds the full data. There's an empty state for ranges with no points. Dark and light mode. No dependencies.`,
  },
  {
    slug: "command-palette",
    name: "Command Palette",
    type: "modal",
    week: 3,
    addedOn: "2026-10-09",
    summary: "A ⌘K / Ctrl+K launcher with fuzzy search, highlighted matches, groups, shortcuts and full keyboard control.",
    description:
      "The quick-action search popup you know from Linear, Vercel and Raycast. Press ⌘K or Ctrl+K anywhere, type a few letters, and fuzzy search finds commands even with gaps (“dpl” finds “Deploy”). Matched letters are highlighted, results are grouped, and a Recent group appears when the search is empty. It's built on the native `<dialog>` element, so you get a real focus trap, Esc to close and an inert background for free.",
    sourcePath: "src/components/gallery/command-palette.tsx",
    usage: `import { CommandPalette } from "@/components/gallery/command-palette";

<CommandPalette
  hotkey="k"                       // ⌘K / Ctrl+K toggles it
  recentIds={["analytics"]}
  items={[
    {
      id: "deploy",
      label: "Deploy to production",
      group: "Actions",
      icon: <RocketIcon />,
      shortcut: ["⌘", "D"],
      keywords: ["ship", "release"],
      onSelect: () => deploy(),
    },
    { id: "settings", label: "Settings", group: "Pages", onSelect: () => router.push("/settings") },
  ]}
/>

// Controlled, e.g. from your own search button
<CommandPalette items={items} open={open} onOpenChange={setOpen} />`,
    props: [
      { name: "items", type: "CommandItem[]", required: true, description: "{ id, label, onSelect, group?, icon?, shortcut?, keywords?, hint?, disabled? }" },
      { name: "open / onOpenChange", type: "boolean / (open) => void", description: "Controlled mode. Leave open undefined and the palette manages itself." },
      { name: "hotkey", type: "string | null", default: `"k"`, description: "Letter that toggles the palette with ⌘ or Ctrl. null disables it." },
      { name: "placeholder", type: "string", default: `"Type a command or search…"`, description: "Search input placeholder." },
      { name: "recentIds", type: "string[]", default: "[]", description: "Item ids shown under Recent while the search is empty." },
      { name: "loading", type: "boolean", default: "false", description: "Shows a loading row, e.g. while remote results load." },
      { name: "closeOnSelect", type: "boolean", default: "true", description: "Close after a command runs." },
      { name: "className", type: "string", description: "Extra classes for the dialog panel." },
    ],
    states: ["Closed", "Open (blur backdrop + scale-in)", "Empty query with Recent", "Typing (fuzzy matches highlighted)", "Active row (hover or arrow keys)", "Disabled item (skipped)", "Loading row", "No results"],
    accessibility: [
      "Native modal <dialog>: focus is trapped inside, Esc closes it, and the page behind is inert.",
      "The input is a combobox with aria-controls and aria-activedescendant pointing at the active option.",
      "Results use the listbox / option / group roles, with aria-selected and aria-disabled.",
      "Arrow keys wrap around and skip disabled items. Enter runs the active command.",
      "Shortcut keys have a readable label, e.g. “Shortcut ⌘ D”.",
      "Clicking the backdrop closes it, and the open animation is disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called CommandPalette: a ⌘K / Ctrl+K command launcher like Linear or Raycast.

Props (typed): items (CommandItem = { id, label, onSelect, group?, icon?, shortcut?: string[], keywords?: string[], hint?, disabled? }), open + onOpenChange (controlled) or uncontrolled, hotkey (letter used with ⌘/Ctrl, default "k", null disables), placeholder, recentIds, loading, closeOnSelect, className.

Behaviour:
- Built on the native <dialog> with showModal() for a real focus trap, Esc (via the cancel event) and an inert page. A blurred, dimmed ::backdrop. Clicking the backdrop closes it. Lock page scroll while open. Panel sits 12vh from the top, max 640px wide, with a scale + fade-in keyframe.
- Global keydown listener toggles it on ⌘/Ctrl + hotkey.
- Mount the body only while open so the query and active row reset every time.
- Fuzzy search: subsequence match on the label (bonus for consecutive letters, word starts and exact substrings), falling back to keywords at a lower score. Highlight matched letters with <mark>. Sort by score, then group by item.group. With an empty query, show a "Recent" group from recentIds, then all items grouped.
- Keyboard: ArrowUp/Down move the active row (wrapping, skipping disabled), Enter runs onSelect, then close if closeOnSelect. Hover also sets the active row. Keep the active row scrolled into view.
- Rows: icon tile, label + muted hint, <kbd> shortcut chips, and an ↵ icon on the active row. A footer shows ↑↓ navigate, ↵ select, esc close and the result count. A loading row and a "No results for …" empty state.

Accessibility: the input is a combobox (aria-controls, aria-activedescendant, aria-expanded). The list uses listbox/option/group roles with aria-selected and aria-disabled. Dark and light mode, no dependencies, animation off under prefers-reduced-motion.`,
  },
  {
    slug: "receipt-card",
    name: "Receipt Card",
    type: "card",
    week: 3,
    addedOn: "2026-10-09",
    summary: "A paper receipt that prints out of a slot, with a torn zig-zag edge, totals, a barcode and a status stamp.",
    description:
      "An order confirmation that looks like a real thermal receipt. It slides out of a printer slot, then a PAID, PENDING or REFUNDED stamp thumps on. You pass the items and it does the math: subtotal, discount, tax on the discounted amount, tip and total, all formatted for any currency and locale. The torn edge is a pure-CSS mask, and the barcode is generated from the order id, so each order looks unique.",
    sourcePath: "src/components/gallery/receipt-card.tsx",
    usage: `import { ReceiptCard } from "@/components/gallery/receipt-card";

<ReceiptCard
  merchant="Lofi Coffee Co."
  orderId="#1042"
  date="Oct 9, 2026 · 9:41 AM"
  items={[
    { name: "Oat latte", quantity: 2, price: 4.5, note: "Extra shot" },
    { name: "Almond croissant", price: 3.75 },
  ]}
  discount={{ label: "LOFI10", amount: 2 }}
  taxRate={0.08}
  tip={2}
  paymentMethod="Visa •••• 4242"
  status="paid"
/>`,
    props: [
      { name: "merchant", type: "string", required: true, description: "Shop name in the header." },
      { name: "items", type: "{ name; price; quantity?; note? }[]", required: true, description: "Line items. Quantity defaults to 1." },
      { name: "orderId / date", type: "string", description: "Shown under the merchant name. orderId also seeds the barcode." },
      { name: "taxRate", type: "number", default: "0", description: "Applied after discounts, e.g. 0.08 = 8%." },
      { name: "discount", type: "{ label; amount }", description: "Discount line, capped at the subtotal." },
      { name: "tip", type: "number", default: "0", description: "Added after tax." },
      { name: "currency / locale", type: "string", default: `"USD" / "en-US"`, description: "Passed to Intl.NumberFormat for every amount." },
      { name: "paymentMethod", type: "string", description: "e.g. “Visa •••• 4242”." },
      { name: "status", type: `"paid" | "pending" | "refunded"`, description: "Adds the rubber stamp." },
      { name: "footer", type: "string", default: `"Thank you!"`, description: "Closing line. Empty string hides it." },
      { name: "logo", type: "ReactNode", description: "Icon above the merchant name." },
      { name: "barcodeValue", type: "string", default: "orderId", description: "Text encoded into the decorative barcode." },
      { name: "animate", type: "boolean", default: "true", description: "Print-out + stamp animation on mount." },
      { name: "printer", type: "boolean", default: "true", description: "Show the printer slot the receipt comes out of." },
      { name: "className", type: "string", description: "Extra classes for the wrapper." },
    ],
    states: ["Printing (slides out of the slot)", "Paid / Pending / Refunded stamp", "With discount, tax and tip", "Empty order", "Hover (deeper shadow)", "No printer slot", "Static (animate=false)", "Reduced motion (no animation)"],
    accessibility: [
      "An <article> labelled “Receipt from …”.",
      "Items are a real table with screen-reader-only column headers, and totals are a definition list.",
      "The stamp includes hidden text, “Status: Paid”.",
      "The barcode graphic is decorative (aria-hidden); its value is printed as text.",
      "The paper stays light in dark mode with dark text, so contrast is always high.",
      "The print and stamp animations are disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called ReceiptCard: an order confirmation styled as a thermal paper receipt.

Props (typed): merchant, items ({ name, price, quantity?, note? }[]), orderId, date, taxRate, discount ({ label, amount }), tip, currency, locale, paymentMethod, status ("paid" | "pending" | "refunded"), footer, logo, barcodeValue, animate, printer, className.

Math: subtotal = Σ price × quantity. Discount is capped at the subtotal. Tax = (subtotal − discount) × taxRate. Total = subtotal − discount + tax + tip. Format every amount with Intl.NumberFormat(locale, { style: "currency", currency }).

Look:
- Off-white paper (#fffdf7) with faint ruled lines, a monospace font and dashed dividers. Merchant in spaced uppercase, then order id · date.
- Bottom torn zig-zag edge made with a CSS mask (conic-gradient(from -45deg at bottom, …) repeated every 14px). A drop-shadow on the wrapper follows the torn shape, and gets deeper on hover.
- Items in a real <table> (sr-only header), totals in a <dl> with a bold Total row, optional "Paid with …".
- A decorative SVG barcode whose bar widths come from an FNV-style hash of the order id (deterministic), with the value printed below.
- Status stamp: rotated rubber stamp (Paid green / Pending amber / Refunded red, thick border, mix-blend-multiply) with sr-only "Status:".

Animation (keyframes via React 19 <style href precedence>): a dark printer slot bar at the top. The paper slides down out of it with a slight overshoot (1.5s), then the stamp thumps in (scale 2.2 → 1). animate=false or prefers-reduced-motion shows it instantly. Empty items show "No items". No dependencies.`,
  },
  {
    slug: "dynamic-island-nav",
    name: "Dynamic Island Nav",
    type: "navbar",
    week: 4,
    addedOn: "2026-10-09",
    summary: "A floating pill navbar that morphs like the iPhone Dynamic Island for menus, search and live notifications.",
    description:
      "A dark floating pill for site navigation. A soft highlight slides to the active link. Hover or open a link that has a sub-menu and the island grows downward into a mega-menu. Tap search and it grows into a search box with suggestions. Push a `notification` and it pops and expands to show the alert, then shrinks back when cleared. The height animates with a CSS grid trick, so there's no measuring and no layout jank.",
    sourcePath: "src/components/gallery/dynamic-island-nav.tsx",
    usage: `import { DynamicIslandNav } from "@/components/gallery/dynamic-island-nav";

<DynamicIslandNav
  logo={<Logo />}
  activeId={page}
  onNavigate={setPage}
  onSearch={(q) => router.push(\`/search?q=\${q}\`)}
  links={[
    { id: "home", label: "Home", href: "/" },
    {
      id: "work",
      label: "Work",
      menu: [
        { label: "Case studies", description: "Deep dives", href: "/work", icon: <BookIcon /> },
        { label: "Clients", href: "/clients", icon: <UserIcon /> },
      ],
    },
    { id: "blog", label: "Blog", href: "/blog" },
  ]}
  notification={toast}               // { title, message?, icon? } or null
  onDismissNotification={() => setToast(null)}
/>`,
    props: [
      { name: "links", type: "{ id; label; href?; menu?: { label; description?; href?; icon? }[] }[]", required: true, description: "Top-level links. A link with a menu becomes a button that expands the island." },
      { name: "activeId / defaultActiveId", type: "string", description: "Controlled or initial active link. The highlight slides to it." },
      { name: "onNavigate", type: "(id) => void", description: "Called when a link or menu item is chosen." },
      { name: "logo", type: "ReactNode", description: "Mark in the circle on the left." },
      { name: "label", type: "string", default: `"Main"`, description: "Accessible name of the <nav> landmark." },
      { name: "onSearch", type: "(query) => void", description: "Adds the search button. Called on Enter or when a suggestion is clicked." },
      { name: "notification", type: "{ title; message?; icon? } | null", description: "When set, the island pops and expands to show it. Set null to collapse." },
      { name: "onDismissNotification", type: "() => void", description: "Adds a dismiss button to the notification." },
      { name: "className", type: "string", description: "Extra classes for the nav wrapper." },
    ],
    states: ["Resting pill", "Active highlight sliding", "Hover / focus on links", "Menu expanded (mega-menu)", "Search expanded with suggestions", "Notification pop + expand", "Collapsing back", "Narrow screens (links scroll inside the pill)"],
    accessibility: [
      "A <nav> landmark with a label. The active link has aria-current=\"page\".",
      "Menu and search triggers are buttons with aria-expanded and aria-controls pointing at the panel.",
      "ArrowDown on a menu trigger opens it and moves focus to the first item. Esc closes it and returns focus to the trigger.",
      "The collapsed panel is inert, so hidden links can't be tabbed to.",
      "Notifications are announced through a polite live region, and the dismiss button has a label.",
      "All morphing and sliding motion is disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 navbar called DynamicIslandNav: a floating dark pill that morphs like the iPhone Dynamic Island.

Props (typed): links ({ id, label, href?, menu?: { label, description?, href?, icon? }[] }[]), activeId / defaultActiveId, onNavigate, logo, label, onSearch, notification ({ title, message?, icon? } | null), onDismissNotification, className.

Look: an inline pill (bg-zinc-950, white/10 ring, big soft shadow, rounded 28px) with a round logo slot, a row of links and a round search button. A white/12 highlight sits behind the active link and slides (left/width transition) to the new one. Measure tab positions with a ResizeObserver on the row (setState in the observer callback, not in the effect body).

Morph: under the row, a panel animates height with grid-template-rows 0fr → 1fr (no JS measuring). It shows one of:
- menu: a 2-column mega-menu of icon + label + description links (opens on mouse hover or click, closes on pointer-leave after 140ms, outside click or Esc)
- search: a rounded input with ↵ hint and suggestion chips matched from link and menu labels. Enter calls onSearch.
- notification: icon, title, message and a dismiss ×. The pill does a quick scale "pop" when it arrives.
Keep the last panel content in state while collapsing so it doesn't vanish mid-animation. Track the last notification with the "adjust state during render" pattern. Panel children fade in on change.

Accessibility: <nav aria-label>, aria-current on the active link, triggers with aria-expanded and aria-controls, ArrowDown opens a menu and focuses its first item, Esc closes and restores focus, the collapsed panel is inert, a polite live region for notifications, focus-visible rings, and reduced-motion support. No dependencies.`,
  },
  {
    slug: "conversational-form",
    name: "Conversational Form",
    type: "form",
    week: 4,
    addedOn: "2026-10-09",
    summary: "A form that feels like a chat: one question at a time, typing dots, validation, going back, and a review before sending.",
    description:
      "Turns a boring multi-field form into a conversation. The bot asks one question, shows a typing indicator, and your answer appears as a chat bubble. Questions can use earlier answers (“Nice to meet you, Antu”) or branch on them. It supports text, email, number, multi-line and choice-chip steps. Optional steps get a Skip button, there's a progress bar, and you can go back. At the end, a review card lets you edit any answer before sending.",
    sourcePath: "src/components/gallery/conversational-form.tsx",
    usage: `import { ConversationalForm } from "@/components/gallery/conversational-form";

<ConversationalForm
  title="Start a project"
  steps={[
    { id: "name", label: "Name", question: "Hi! What should I call you?" },
    { id: "email", label: "Email", type: "email", question: (a) => \`Nice to meet you, \${a.name}. Your email?\` },
    { id: "role", label: "Role", type: "choice", question: "Which sounds like you?", options: ["Designer", "Developer", "Founder"] },
    { id: "message", label: "Message", type: "textarea", required: false, question: "Anything else?" },
  ]}
  onComplete={(answers) => fetch("/api/lead", { method: "POST", body: JSON.stringify(answers) })}
  doneMessage={(a) => \`Thanks \${a.name}! We'll reply to \${a.email}.\`}
/>`,
    props: [
      { name: "steps", type: "ConversationalStep[]", required: true, description: "{ id, question, label?, type?, options?, placeholder?, required?, validate? }. question can be a function of earlier answers." },
      { name: "onComplete", type: "(answers) => void | Promise", required: true, description: "Called from the review step. A promise shows “Sending…”, and a rejection shows an error so you can retry." },
      { name: "title", type: "string", default: `"Let's get started"`, description: "Header title and accessible name." },
      { name: "avatar", type: "ReactNode", default: `"✦"`, description: "Bot avatar in the bubbles." },
      { name: "doneMessage", type: "string | (answers) => string", description: "Final bot message after sending." },
      { name: "typingDelay", type: "number", default: "650", description: "Milliseconds of “typing…” before each question. 0 disables it." },
      { name: "initialAnswers", type: "Record<string, string>", description: "Resume a conversation. It starts at the first unanswered step." },
      { name: "maxHeight", type: "number", default: "360", description: "Max height of the chat log in px. It scrolls after that." },
      { name: "className", type: "string", description: "Extra classes for the card." },
    ],
    states: ["Asking (text / email / number / textarea)", "Choice chips", "Typing indicator", "Validation error", "Optional step with Skip", "Going back to edit", "Review summary with Edit", "Sending (spinner)", "Done + Start over"],
    accessibility: [
      "The message area is a role=\"log\" live region, so new questions are read aloud.",
      "The input is labelled by the current question (aria-labelledby).",
      "Errors set aria-invalid, are linked with aria-describedby, and are announced with role=\"alert\".",
      "Choice chips are a labelled group of real buttons.",
      "The progress bar has role=\"progressbar\" with aria-valuenow.",
      "The input doesn't grab focus on page load, only after you start answering. Motion is disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called ConversationalForm: a form that asks one question at a time like a chat.

Props (typed): steps (ConversationalStep = { id, label?, question: string | (answers) => string, type?: "text" | "email" | "number" | "textarea" | "choice", options?, placeholder?, required? (default true), validate?: (value, answers) => string | null }), onComplete(answers) (may return a promise), title, avatar, doneMessage (string or function), typingDelay, initialAnswers, maxHeight, className.

Flow:
- State: answers, current index, status ("asking" | "review" | "sending" | "done"), typing, draft and error. Start at the first unanswered step (supports initialAnswers).
- On answer: validate (required, email regex, numeric, custom validate) and show the error inline. Otherwise save, show the "typing…" dots for typingDelay ms, then move to the next unanswered step, or to the review if none are left. Questions can use earlier answers (personalised or branching copy).
- "← Back" un-answers the previous step and prefills the draft. Optional steps show "Skip" and are saved as an empty answer, shown as "Skipped".
- Review: a bot bubble with a definition list of every answer (label: value) and an Edit button per row. Edit jumps to that step and then returns to the review. "Looks good, send it" calls onComplete. A promise shows a spinner and "Sending…", and a rejection shows an error. Done shows doneMessage and "Start over".

UI: card with title, "N of M" and a progress bar; a scrolling chat log (bot bubbles left with avatar, user bubbles right in indigo, slide-in keyframe, auto-scroll to bottom); a composer with input/textarea + round send button (Enter sends, Shift+Enter makes a new line); choice steps render chips instead.

Accessibility: role="log" aria-live, input aria-labelledby the question, aria-invalid + aria-describedby + role="alert" errors, labelled chip group, progressbar role, no autofocus on page load (only after interaction), reduced-motion support, dark mode. No dependencies.`,
  },
  {
    slug: "flip-invitation",
    name: "Flip Invitation",
    type: "card",
    week: 5,
    addedOn: "2026-11-03",
    summary: "An elegant event invitation with a gold-foil monogram that flips in 3D to reveal details, a live countdown and RSVP.",
    description:
      "A digital invitation for weddings, birthdays and launch parties. The front looks like printed stationery: framed borders, corner flourishes, a calligraphy monogram in shimmering gold foil, and engraved-style capitals. Tap it and the card flips in 3D to the details: date and time in the venue's time zone, the address with a map link, dress code, a live countdown, RSVP buttons, and an Add to Calendar link that downloads a real `.ics` file. It comes in four paper themes and tilts gently toward your mouse.",
    sourcePath: "src/components/gallery/flip-invitation.tsx",
    usage: `import { FlipInvitation } from "@/components/gallery/flip-invitation";

<FlipInvitation
  hosts="Aria Rahman & Leo Das"
  monogram="A & L"
  eventDate="2026-12-12T18:00:00+06:00"
  timeZone="Asia/Dhaka"
  venue="Rosewood Hall"
  address="Gulshan, Dhaka"
  mapUrl="https://maps.google.com/?q=Rosewood+Hall+Dhaka"
  dressCode="Black tie"
  rsvpNote="Kindly reply by Nov 30"
  theme="ivory"                       // ivory | midnight | blush | sage
  onRsvp={(answer) => saveRsvp(answer)} // "yes" | "maybe" | "no"
/>`,
    props: [
      { name: "hosts", type: "string", required: true, description: "Names on the front. Also used for the default monogram and the calendar title." },
      { name: "eventDate", type: "string", required: true, description: "ISO date-time with offset, e.g. 2026-12-12T18:00:00+06:00." },
      { name: "venue", type: "string", required: true, description: "Venue name on the back and in the calendar file." },
      { name: "timeZone", type: "string", default: `"UTC"`, description: "IANA zone of the event, so every guest sees the venue's local time." },
      { name: "monogram", type: "string", default: "initials", description: "Large foil text on the front, e.g. \"A & L\" or \"30\"." },
      { name: "preface / message", type: "string", description: "The small line above the monogram and the italic line under the names." },
      { name: "address / mapUrl / dressCode / rsvpNote", type: "string", description: "Optional detail rows and footer note." },
      { name: "durationHours", type: "number", default: "5", description: "Used for the calendar end time and the \"happening now\" state." },
      { name: "theme", type: `"ivory" | "midnight" | "blush" | "sage"`, default: `"ivory"`, description: "Paper, ink and foil palette." },
      { name: "onRsvp", type: "(response) => void | Promise", description: "Called with \"yes\", \"maybe\" or \"no\". A promise shows a saving spinner, and a rejection shows an error." },
      { name: "defaultResponse", type: `"yes" | "maybe" | "no"`, description: "Show a reply that was already given." },
      { name: "showCalendar", type: "boolean", default: "true", description: "Show the Add to calendar (.ics download) link." },
      { name: "defaultFlipped", type: "boolean", default: "false", description: "Start on the details side." },
      { name: "className", type: "string", description: "Extra classes for the wrapper (max 340px wide, 5:7 ratio)." },
      { name: "--inv-font-script / -serif / -caps", type: "CSS variables", description: "Optional font overrides. The gallery loads Pinyon Script, Cormorant Garamond and Cinzel via next/font." },
    ],
    states: ["Front (foil shimmer)", "Hover tilt (mouse)", "Flipping", "Back with countdown", "RSVP saving", "RSVP confirmed (with Change)", "RSVP error", "Happening now", "Past event (RSVP closed)", "4 themes"],
    accessibility: [
      "The whole front is one button with a clear label: “Invitation from … Open to see the details.”",
      "After flipping, focus moves to the “The Details” heading, and flipping back returns focus to the front.",
      "The hidden side is inert and aria-hidden, so keyboard users never tab into the face they can't see.",
      "The countdown is a role=\"timer\" that isn't announced every second. RSVP results use role=\"status\" and errors use role=\"alert\".",
      "Event times are formatted in the venue's time zone, so the server and every guest see the same time.",
      "The flip transition and foil shimmer are disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 card called FlipInvitation: an elegant digital event invitation that flips in 3D.

Props (typed): hosts, monogram (default: initials joined with "&"), preface, message, eventDate (ISO with offset), timeZone (IANA, default "UTC"), durationHours, venue, address, mapUrl, dressCode, rsvpNote, theme ("ivory" | "midnight" | "blush" | "sage"), onRsvp(response: "yes" | "maybe" | "no") (may return a promise), defaultResponse, showCalendar, defaultFlipped, className.

Front (printed stationery): 5:7 portrait card, max 340px. Double inset border (solid + dashed), SVG corner flourishes in all four corners, small spaced-caps preface, a huge italic serif monogram filled with an animated gold-foil gradient (background-clip:text, slow sheen), a diamond flourish divider, host names, an italic message, the date in spaced caps and a "Tap to open" pill. The whole face is one <button>.

Back: "The Details" heading with a flip-back button. A definition list for When (long date + time with zone name, formatted with Intl in the event's timeZone), Where (venue, address, "Open in Maps ↗") and Dress code. A 4-tile live countdown (days/hours/min/sec), driven by a shared 1-second clock via useSyncExternalStore with a null server snapshot, so SSR is stable. After the start time it shows "Happening right now ✦", and after the end "This celebration has passed" with RSVP disabled. RSVP: Accept (filled) / Maybe / Decline. A promise shows a spinner, a rejection shows an error, and success shows a confirmation message with "Change". The footer has rsvpNote plus "+ Add to calendar", a data:text/calendar .ics link with DTSTART/DTEND/SUMMARY/LOCATION.

3D: perspective wrapper, preserve-3d flipper rotating Y 180° over 900ms, faces with backface-visibility hidden. A mouse-only tilt sets CSS variables from the pointer position. The hidden face is inert + aria-hidden, and focus moves to the visible face after a flip.

Typography: three font roles read from CSS variables with fallbacks: --inv-font-script (Pinyon Script, for the monogram, names and heading), --inv-font-serif (Cormorant Garamond, for body and italics) and --inv-font-caps (Cinzel, for spaced labels). The app loads them with next/font (preload: false). Themes are CSS variables (paper, ink, muted, line, foil A/B, button). Self-contained keyframes via React 19 <style href precedence>, and reduced-motion disables the flip transition and sheen. No dependencies.`,
  },
  {
    slug: "day-night-map",
    name: "Day / Night World Map",
    type: "section",
    week: 5,
    addedOn: "2026-11-03",
    summary: "A dotted world map with a live day/night line worked out from the real position of the sun, plus city lights and a 24-hour time-lapse.",
    description:
      "A landing-page section that shows where in the world it's day or night right now. Continents are drawn from thousands of dots that glow warm in daylight and fade to cool blue at night, with a soft sun bloom over the sunlit side. The terminator is calculated from the sun's real position, so it shifts with the seasons too. Your locations glow like city lights after dark. Hover or tap one for its local time and the sun's angle, scrub the timeline, or press play to watch a whole day sweep across the planet.",
    sourcePath: "src/components/gallery/day-night-map.tsx",
    usage: `import { DayNightMap } from "@/components/gallery/day-night-map";

<DayNightMap
  title="Around the world, right now"
  defaultSelectedId="dhaka"
  locations={[
    { id: "dhaka", name: "Dhaka", country: "Bangladesh", lat: 23.81, lng: 90.41, timeZone: "Asia/Dhaka", note: "HQ · 42 people" },
    { id: "london", name: "London", country: "UK", lat: 51.51, lng: -0.13, timeZone: "Europe/London" },
    { id: "nyc", name: "New York", country: "USA", lat: 40.71, lng: -74.01, timeZone: "America/New_York" },
  ]}
  onSelect={(loc) => console.log(loc.name)}
/>`,
    props: [
      { name: "locations", type: "{ id; name; lat; lng; timeZone; country?; note? }[]", required: true, description: "Places to pin. timeZone is IANA, e.g. Asia/Dhaka, and drives the local clock." },
      { name: "title / description", type: "string", description: "Section heading and intro copy." },
      { name: "showControls", type: "boolean", default: "true", description: "Time-lapse play button, time scrubber (−12h to +24h) and Now button." },
      { name: "showList", type: "boolean", default: "true", description: "Location list under the map, synced with hover and selection." },
      { name: "defaultSelectedId", type: "string", description: "Location whose detail card shows first." },
      { name: "onSelect", type: "(location) => void", description: "Called when a pin or list item is clicked." },
      { name: "dayColor / nightColor / lightColor", type: "string (hex)", default: `"#fcd34d" / "#6d7bd8" / "#fde68a"`, description: "Daylit land, land at night, and the city-light glow." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Live (updates every 15s)", "Day / twilight / night pins", "Hover or focus detail card", "Selected location", "Scrubbing the timeline", "Playing the 24h time-lapse", "Map only (no controls or list)", "Server render (times appear after hydration)"],
    accessibility: [
      "A <section> labelled by its heading. The dotted canvas is decorative (aria-hidden).",
      "Every pin is a real button with a full label, e.g. “Dhaka, Bangladesh: 2:12 PM, daytime”, and aria-pressed for the selected one.",
      "The detail card uses role=\"status\", so the local time and day/night state are announced.",
      "The time slider has a readable aria-valuetext (“+3h 15m”), and Play/Pause has a clear label.",
      "Day/night is shown with icons and words (☀ Daytime, ☾ Night), never by color alone.",
      "Pin pulses are disabled under prefers-reduced-motion.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 landing-page section called DayNightMap: a dotted world map showing where it's day or night, from the real position of the sun.

Data: a land/water bitmask for an equirectangular grid (1.5° cells, lat 84° to −58°), generated once offline from Natural Earth 110m land polygons and embedded as base64. No runtime map libraries.

Sun math: compute the subsolar point from the timestamp with the NOAA low-precision formulas (mean anomaly, ecliptic longitude, obliquity → declination; right ascension → equation of time → subsolar longitude). Sun altitude anywhere: sin(alt) = sinφ·sinδ + cosφ·cosδ·cos(λ − λsun). Phase: day if alt > −0.833°, twilight down to −6°, otherwise night.

Rendering: a dark section (#060a16) with an indigo glow. A <canvas> (DPR-aware, width from a ResizeObserver, aspect 360:142) draws every land cell as a dot whose colour and opacity blend smoothly from nightColor to dayColor through twilight, plus a radial "sun bloom" around the subsolar point (wrapped across the date line). A glowing sun marker sits on top. Location pins are absolutely positioned buttons using percentage coordinates. At night they glow in lightColor with a pulsing ring like city lights; in daylight they're small white dots.

Interaction: hovering, focusing or selecting a pin shows a detail card (name, country, big local time via Intl with the location's timeZone, weekday, ☀/◐/☾ phase, sun angle up or below, optional note), flipped below the pin near the top edge. Controls: a play/pause button that sweeps a 24h time-lapse, a range slider (−12h to +24h, 15-minute steps) with "+3h 15m" labels, and a Now button. Header shows the UTC clock, a Day/Night legend and an "N/M asleep" count. The location list under the map is synced with hover and selection.

Time comes from a shared 15-second clock via useSyncExternalStore with a null server snapshot (SSR shows "--:--"). Accessibility: labelled pins with aria-pressed, a role=status card, aria-valuetext on the slider, icons + words for phase, and reduced-motion support.`,
  },
  {
    slug: "ghost-snake",
    name: "Ghost Snake",
    type: "section",
    week: 6,
    addedOn: "2026-11-11",
    summary: "The classic Nokia Snake in a retro phone, with a twist: race a ghost replay of your own best run.",
    description:
      "A playable remake of the Snake game from the Nokia 3310, drawn on a pixel LCD inside a phone shell with a working keypad. The twist is Ghost Race. Every run is recorded, and once you set a record your best run replays as a see-through ghost snake beside you, with a 👻 +/− badge showing whether you're ahead of or behind your past self. Beat it and the ghost updates. It plays with arrow keys, WASD, the keypad, or swipes on a phone, and has 9 speed levels, walls or wrap-around, three LCD colours and optional retro beeps.",
    sourcePath: "src/components/gallery/ghost-snake.tsx",
    usage: `import { GhostSnake, clearGhostRecord } from "@/components/gallery/ghost-snake";

<GhostSnake
  theme="nokia"          // nokia | amber | ice
  startLevel={5}         // 1–9, also points per apple
  walls                  // false = wrap around the edges
  ghost                  // race a replay of your best run
  sound={false}
  onGameOver={({ score, best, newRecord }) => saveScore(score)}
/>

// Wipe the saved record + ghost
clearGhostRecord("ls-ghost-snake");`,
    props: [
      { name: "cols / rows", type: "number", default: "20 / 12", description: "Board size in cells." },
      { name: "startLevel", type: "number (1–9)", default: "5", description: "Game speed. Each apple is worth this many points." },
      { name: "walls", type: "boolean", default: "true", description: "true: hitting an edge ends the run. false: wrap around to the other side." },
      { name: "ghost", type: "boolean", default: "true", description: "Replay your best run as a translucent ghost and show the +/− race badge." },
      { name: "sound", type: "boolean", default: "false", description: "Square-wave beeps on eating and crashing (Web Audio)." },
      { name: "theme", type: `"nokia" | "amber" | "ice"`, default: `"nokia"`, description: "LCD and phone-shell colours." },
      { name: "storageKey", type: "string", default: `"ls-ghost-snake"`, description: "localStorage key for the best score + ghost recording." },
      { name: "onGameOver", type: "(result) => void", description: "Called with { score, best, newRecord, ticks } when a run ends." },
      { name: "className", type: "string", description: "Extra classes for the phone shell." },
    ],
    states: ["Title screen", "Playing", "Racing the ghost (👻 +/−)", "Paused", "Game over", "New record (ghost updated)", "Wrap-around mode", "3 LCD themes"],
    accessibility: [
      "The screen is a focusable role=\"application\" with instructions in its label, so arrow keys work without scrolling the page.",
      "Keys: arrows / WASD / 2-4-6-8 to steer, Space / Enter / 5 to start or pause.",
      "Keypad direction and start buttons are real buttons with labels (“Turn up”, “Start or pause”).",
      "Score changes, pauses and game over are announced through a polite live region.",
      "The ghost race lead is shown as a number (+3 / −2), not by colour alone.",
      "It stores only a local best score. Nothing is sent anywhere.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 game component called GhostSnake: the classic Nokia 3310 Snake, with a unique "Ghost Race" feature.

Look: a rounded phone shell (gradient body, "NOKIA" wordmark), an LCD screen with a top HUD (4-digit score, best score, ghost badge) and a <canvas> board (cols × rows cells at 10px, scaled with image-rendering: pixelated). Every cell draws as an unlit LCD pixel, the snake as dark pixels with an eye on the head, and food as a small pixel diamond. Under the screen are a Play/Pause navi key and a 3×3 keypad where 2/4/6/8 steer and 5 starts or pauses (other keys are decorative). There are three LCD palettes (nokia, amber, ice).

Game: a setInterval loop whose speed depends on level (1–9). Input is buffered (max 2 queued turns, no 180° reversals). Walls end the run, or wrap around when walls={false}. Self-collision ignores the tail when not growing. Each apple adds level points. Food is placed on a random free cell. Overlays show the title, paused and game over / new record states.

Ghost Race: record every run compactly (initial body, the head cell after each tick, and [tick, length, score] events when eating). When a run beats the best score, save the recording to localStorage (read back through useSyncExternalStore so SSR is stable, with an in-memory fallback if storage fails). On the next run, rebuild the ghost's body at the current tick from the recording and draw it as a dithered, see-through snake. The HUD shows 👻 +N / −N (your score minus the ghost's score at the same tick). Export clearGhostRecord(storageKey).

Input: focusable screen (role="application") with arrows / WASD / 2-4-6-8, Space / Enter / 5. Swipe gestures on touch (tap = start or pause). Keypad buttons respond on pointerdown, plus click for keyboard activation. Optional Web Audio square-wave beeps and navigator.vibrate on crash. A polite live region for status. onGameOver({ score, best, newRecord, ticks }). No dependencies.`,
  },
  {
    slug: "emi-calculator",
    name: "EMI Calculator",
    type: "form",
    week: 6,
    addedOn: "2026-11-11",
    summary: "A buy-now-pay-monthly calculator that shows the monthly EMI and total cost, then suggests the best plan for the customer's income.",
    description:
      "A calculator a shop can put next to any product. The customer sets the price, an optional down payment and the yearly interest rate, then picks a plan (3, 6, 12, 18, 24 or 36 months) or types any custom number of months. It instantly shows the monthly EMI, the total interest, and everything they will pay in total, with a donut that splits principal from interest. A **Find my best plan** section takes the customer's monthly income and recommends a plan: the shortest one that keeps the EMI comfortable, so they pay the least interest. It shows a budget meter, marks tight or unaffordable plans, and offers a one-click down payment tip when nothing fits. A compare table shows every plan side by side, a month-by-month schedule shows where each payment goes, and a toggle switches between `reducing` balance (bank-style) and `flat` rate interest. The math is also exported as a plain `calculateEmi()` function.",
    sourcePath: "src/components/gallery/emi-calculator.tsx",
    usage: `import { EmiCalculator, calculateEmi } from "@/components/gallery/emi-calculator";

<EmiCalculator
  title="Buy now, pay monthly"
  currency="BDT"
  defaultPrice={85000}
  minPrice={5000}
  maxPrice={500000}
  priceStep={1000}
  defaultDownPayment={10000}
  defaultRate={12}
  tenures={[3, 6, 12, 18, 24, 36]}
  defaultTenure={12}
  defaultIncome={50000}     // optional: pre-fill "Find my best plan"
  comfortShare={0.15}       // EMI up to 15% of income is comfortable
  maxShare={0.3}            // above 30% is too high
  onChange={(result) => console.log(result.emi, result.recommendedMonths)}
/>

// Just the math, no UI
const { emi, totalInterest } = calculateEmi({ principal: 75000, annualRate: 12, months: 12 });
const advice = advisePlan({ income: 50000, principal: 75000, annualRate: 12, tenures: [3, 6, 12, 18, 24, 36] });`,
    props: [
      { name: "title", type: "string", default: `"EMI calculator"`, description: "Heading and accessible name of the section." },
      { name: "currency / locale", type: "string", default: `"USD" / "en-US"`, description: "ISO currency code and locale used to format every amount." },
      { name: "defaultPrice / minPrice / maxPrice / priceStep", type: "number", default: "1200 / 100 / 10000 / 50", description: "Starting product price and the limits of its field and slider." },
      { name: "defaultDownPayment", type: "number", default: "0", description: "Amount paid upfront. The rest is financed." },
      { name: "defaultRate / maxRate", type: "number", default: "12 / 36", description: "Yearly interest rate in percent, and the slider limit. 0 gives a 0% plan." },
      { name: "tenures", type: "number[]", default: "[3, 6, 12, 18, 24, 36]", description: "Preset plans in months. A Custom chip is always added." },
      { name: "defaultTenure / maxTenure", type: "number", default: "12 / 120", description: "Starting period, and the longest custom period, in months." },
      { name: "defaultMethod", type: `"reducing" | "flat"`, default: `"reducing"`, description: "Reducing: interest on the remaining balance. Flat: interest on the full amount for the whole period." },
      { name: "showCompare / showSchedule", type: "boolean", default: "true", description: "Show the compare-plans table and the month-by-month schedule." },
      { name: "showAffordability", type: "boolean", default: "true", description: "Show the Find my best plan section (monthly income, budget meter and suggested plan)." },
      { name: "defaultIncome / maxIncome", type: "number", default: "0 / maxPrice", description: "Starting monthly income (0 leaves it empty) and the limit of its field and slider." },
      { name: "comfortShare / maxShare", type: "number", default: "0.15 / 0.3", description: "Share of income that counts as comfortable, and the share above which a plan is too high." },
      { name: "onChange", type: "(result: EmiResult) => void", description: "Called on every change with emi, totalInterest, totalPayable and the schedule, plus income, incomeShare and recommendedMonths when an income is entered." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Default", "Typing vs slider (kept in sync)", "Preset plan selected", "Custom period", "0% interest plan", "Reducing vs flat rate", "With down payment", "Nothing to finance", "Schedule open", "Copied summary", "Best plan: comfortable", "Best plan: tight (with down payment tip)", "No plan fits the income", "No income entered"],
    accessibility: [
      "Every field has a real <label>, and each slider has its own aria-label.",
      "Plans and the interest method are radiogroups with aria-checked.",
      "A status region announces the new EMI, total interest and total cost after each change.",
      "The compare table and the schedule are real tables with column and row headers.",
      "The donut has a text label, and principal and interest are also listed as numbers, not only as colours.",
      "Arrow Up / Down in a field steps the value, and values are clamped to their limits when you leave the field.",
      "The budget bar is a role=\"meter\" with a spoken value such as “22% of income, tight”.",
      "Comfortable, Tight and Too high are written as words on every plan, never shown by colour alone.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called EmiCalculator: a "buy now, pay monthly" installment calculator for product pages.

Inputs (each a labelled text field with a synced range slider; typing is free-form and clamps on blur, Arrow Up/Down steps):
- Product price (min / max / step props, currency symbol prefix)
- Down payment (0 to price, shows "% of price")
- Interest rate per year (0 to maxRate, 0.25 steps, "%" suffix)
- Period: radio chips for preset tenures (default 3, 6, 12, 18, 24, 36 months) plus a Custom chip that reveals a months field (1 to maxTenure) with a "2 years 6 mo" hint
- Interest method toggle: reducing | flat

Math (export it as a pure calculateEmi({ principal, annualRate, months, method })): principal = price − down payment, r = annualRate / 12 / 100.
- Reducing balance: EMI = P·r·(1+r)^n / ((1+r)^n − 1)
- Flat: EMI = (P + P·r·n) / n
- 0% interest: EMI = P / n
Build the full schedule (month, payment, principal, interest, balance); the last payment clears the remaining balance so rounding never leaves a remainder. Return emi, totalInterest, totalPayable and schedule.

Results panel (dark gradient card): big Monthly EMI, "every month for N", an SVG donut splitting principal and interest with animated stroke-dasharray, and a definition list with amount financed, total interest (+% extra), paid upfront and total you pay. A "Copy summary" button copies a plain-text summary. If the down payment covers the price, show a "Nothing to finance" state.

Below: a Compare plans table (every preset plus the current custom period: EMI, total interest, total payable; clicking a plan selects it) and a collapsible Payment schedule table with a sticky header and scroll.

Find my best plan (affordability advisor): an optional Monthly income field. Export a pure advisePlan({ income, principal, annualRate, tenures, method, comfortShare = 0.15, maxShare = 0.3 }). Rule: recommend the shortest preset plan whose EMI is within comfortShare of income (least interest while comfortable). If none is comfortable, recommend the plan with the lowest EMI as long as it is within maxShare, labelled tight. Otherwise report that no plan fits. When no plan is comfortable, also work out the extra down payment that would make the longest plan comfortable (EMI is linear in the amount financed), rounded up to the price step, and offer a one-click "Add it to the down payment". UI: a three-zone budget meter (green / amber / red with a marker for the selected plan), a status pill (Comfortable / Tight / Too high), a "Best for you" card with the plan, its EMI, the reason in plain words and a "Use this plan" button, and a note that it is a budgeting guide, not financial advice. When an income is entered, the compare table gains an "Of income" column and a Best badge on the suggested plan, and onChange also returns income, incomeShare and recommendedMonths.

Other requirements: format money with Intl.NumberFormat (currency + locale props, narrow symbol, whole amounts without decimals, otherwise 2 decimals). Layout uses a container query so it goes two-column based on its own width, not the viewport. onChange(result) fires on every change. Accessibility: labels, radiogroups, a role=status summary, real tables with scope, and a labelled donut. Light and dark mode. No dependencies.`,
  },
  {
    slug: "photo-resizer",
    name: "Photo Resizer",
    type: "input",
    week: 7,
    addedOn: "2026-11-14",
    summary: "Resize a photo to any exact pixel size and file-size limit, right in the browser, then download it.",
    description:
      "A photo upload tool for forms that demand an exact size, like job portals asking for a 300×300 px photo under 100 KB. Drop, choose or paste a photo, type any width and height (or pick a common size), and choose how it fits: crop to fill (drag to reposition, zoom), fit inside with a background, or stretch. Set a maximum file size and the quality is lowered automatically until the file fits. The preview is the real output, and the photo never leaves the device, because everything runs on a `<canvas>` in the browser.",
    sourcePath: "src/components/gallery/photo-resizer.tsx",
    usage: `import { PhotoResizer } from "@/components/gallery/photo-resizer";

<PhotoResizer
  title="Resize your photo"
  presets={[
    { id: "job-photo", label: "Job photo", width: 300, height: 300, maxKB: 100 },
    { id: "signature", label: "Signature", width: 300, height: 80, maxKB: 60 },
  ]}
  defaultFormat="jpeg"
  onDownload={({ blob, fileName, width, height, bytes }) => {
    // e.g. also attach the resized file to your own form
    console.log(fileName, width, height, bytes);
  }}
/>`,
    props: [
      { name: "title", type: "string", default: `"Photo resizer"`, description: "Heading and accessible name of the section." },
      { name: "presets", type: "{ id; label; width; height; maxKB? }[]", default: "5 common sizes", description: "Size shortcuts. Any custom size can still be typed. maxKB sets the file-size limit with the preset." },
      { name: "defaultPresetId", type: "string", default: "first preset", description: "Preset selected at the start." },
      { name: "defaultFit", type: `"cover" | "contain" | "stretch"`, default: `"cover"`, description: "Crop to fill, fit inside with a background, or stretch." },
      { name: "defaultFormat", type: `"jpeg" | "png" | "webp"`, default: `"jpeg"`, description: "Output file type." },
      { name: "defaultQuality", type: "number (0.1–1)", default: "0.9", description: "Starting JPG / WebP quality. It is lowered automatically to meet a size limit." },
      { name: "maxInputMB", type: "number", default: "25", description: "Largest photo accepted." },
      { name: "initialImage", type: "string", description: "Image URL to load on mount." },
      { name: "sampleImage", type: "string", description: "Adds a Try a sample photo button that loads this URL." },
      { name: "onDownload", type: "(result) => void", description: "Called with { blob, fileName, width, height, bytes, format, quality } when the user downloads." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Empty dropzone", "Dragging a file over", "Opening photo", "Error (wrong type / too large)", "Crop to fill (drag + zoom)", "Fit inside (background)", "Stretch", "Keep proportions on", "Preparing result", "Under the size limit", "Over the size limit", "Quality lowered to fit"],
    accessibility: [
      "Choose photo is a real button, and photos can also be pasted or dropped.",
      "Width, height and max file size are labelled fields. Sizes, fit and file type are radiogroups.",
      "The crop can be moved without a mouse, using the Zoom, left / right and up / down sliders.",
      "Errors use role=\"alert\", and a status region announces the finished size and file size.",
      "Over or under the limit is written in words, not shown by colour alone.",
      "The preview canvas has a text label with the output size.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called PhotoResizer: resize a photo to an exact pixel size and file-size limit, fully in the browser, and download it. Use case: job portals that require, for example, a 300×300 px photo under 100 KB, but the size must be fully custom.

Input: a dropzone with a Choose photo button (hidden file input), drag and drop, paste from the clipboard, and an optional "Try a sample photo" button (sampleImage prop). Reject non-images and files over maxInputMB with a clear error. initialImage loads a URL on mount.

Size: Width and Height text fields accepting any value from 16 to 4000 px (free typing, clamped on blur), a "Keep the photo's proportions" checkbox (typing one side computes the other from the original), and preset chips ({ id, label, width, height, maxKB? }; defaults: Job photo 300×300 / 100 KB, Signature 300×80 / 60 KB, Passport 35×45 mm 413×531, 2×2 inch 600×600, HD 1280×720) plus a Custom chip.

Fit: Crop to fill (cover, with zoom 1–3× and a position you can drag on the preview or set with two sliders), Fit inside (contain, with a white / black / transparent / custom background), or Stretch.

Output: JPG, PNG or WebP, a quality slider, and a Max file size field in KB. Rendering: decode the image once and build a chain of half-size canvases (mipmaps, base capped at 3000 px); for each output draw from the smallest copy that is still at least as large as the drawn size, with imageSmoothingQuality "high", so big photos shrink without jagged edges. The visible canvas IS the output canvas, so the preview is exact. Encoding: canvas.toBlob, debounced about 140 ms after the last change; when a size limit is set, binary-search the JPG / WebP quality (7 steps) for the highest quality that fits. PNG has no quality, so if it is over the limit, say so and suggest JPG.

Result card: output size in px, file size, format and the quality actually used ("lowered to fit the limit"), an Under / Over N KB pill, original size and percent saved, and a Download link (blob URL, file name like name-300x300.jpg), plus Change photo and Remove. onDownload returns { blob, fileName, width, height, bytes, format, quality }. Revoke object URLs on replace and unmount.

Layout with a container query (two columns when wide). Accessibility: labelled fields, radiogroups, slider alternatives to dragging, role=alert errors, a role=status announcement of the result, light and dark mode. No dependencies, nothing uploaded to a server.`,
  },
  {
    slug: "sun-compass",
    name: "Sun Compass",
    type: "chart",
    week: 7,
    addedOn: "2026-11-14",
    summary: "A compass that shows where the sun is right now, its path across the sky today, and where it rises and sets.",
    description:
      "A compass dial that doubles as a sky chart: the ring is the horizon and the centre is straight overhead. It plots the sun's direction and height for any place, today's full path with hour marks, sunrise and sunset on the rim, and the shadow a stick would cast. Drag the time slider to move through the day, switch cities, use your own location, or on a phone turn on the real compass so the dial rotates with you. All the solar maths is done in the component, and `sunPosition` and `sunDay` are exported for your own use.",
    sourcePath: "src/components/gallery/sun-compass.tsx",
    usage: `import { SunCompass } from "@/components/gallery/sun-compass";

<SunCompass
  title="Sun compass"
  locations={[
    { id: "dhaka", name: "Dhaka", latitude: 23.81, longitude: 90.41, timeZone: "Asia/Dhaka" },
    { id: "london", name: "London", latitude: 51.51, longitude: -0.13, timeZone: "Europe/London" },
  ]}
  defaultLocationId="dhaka"
  onChange={({ azimuth, altitude, sunrise, sunset }) => {
    // e.g. tilt a solar panel or warn about glare
    console.log(azimuth, altitude, sunrise, sunset);
  }}
/>`,
    props: [
      { name: "title", type: "string", default: `"Sun compass"`, description: "Heading and accessible name of the section." },
      { name: "locations", type: "{ id; name; latitude; longitude; timeZone }[]", default: "5 world cities", description: "Places the user can switch between. timeZone is an IANA name used to show local times." },
      { name: "defaultLocationId", type: "string", default: "first location", description: "Place selected at the start." },
      { name: "date", type: "number | Date", description: "A fixed moment to show. Leave it out for a live clock that updates by itself." },
      { name: "showControls", type: "boolean", default: "true", description: "Shows the time-of-day slider and the Now button." },
      { name: "allowGeolocation", type: "boolean", default: "true", description: "Shows the My location button (asks the browser for permission)." },
      { name: "allowDeviceCompass", type: "boolean", default: "true", description: "On phones, offers to rotate the dial with the device's real compass." },
      { name: "onChange", type: "(info) => void", description: "Called with { time, azimuth, altitude, sunrise, sunset } whenever the time or place changes." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Live clock", "Fixed date", "Time scrubbed with the slider", "Day", "Twilight", "Night (sun below horizon)", "Southern hemisphere", "Midnight sun (never sets)", "Polar night (never rises)", "Finding my location", "Location denied", "Phone compass on"],
    accessibility: [
      "The dial is an image with a text label that says the sun's direction and height in words.",
      "Every value on the dial is also written as text in the list next to it, so nothing depends on the drawing or on colour.",
      "Locations are a radiogroup of real buttons; the phone compass button reports aria-pressed.",
      "The time slider is a native range input with the chosen time as its aria-valuetext.",
      "Location and compass problems are announced with role=\"alert\".",
      "The dial only rotates when the user turns on the phone compass; nothing animates by itself.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called SunCompass: a compass that shows where the sun is right now for any place, its path across the sky today, and where and when it rises and sets. No dependencies.

Maths: compute the sun yourself with the NOAA low-precision formulas (subsolar point from the time, then azimuth clockwise from north and altitude for the observer's latitude and longitude). Export sunPosition(ms, lat, lon) and sunDay(dayStart, lat, lon), which samples the day every 2 minutes and returns sunrise, sunset (altitude crossing -0.833°, interpolated), the highest point and the path. Handle days where the sun never sets or never rises.

Dial (SVG): a sky chart drawn as a compass. The outer ring is the horizon, the centre is straight overhead, with dashed 30° and 60° height rings, tick marks every 10°, and N / E / S / W letters (N in red). Draw today's path as a glowing dotted line with a dot for every hour and a label every 3 hours, amber markers on the rim for sunrise and sunset with their times, the sun as a glowing disc at its current position (dimmed and pinned to the rim when it is below the horizon), and the shadow of a stick at the centre pointing away from the sun, longer when the sun is low. The sky colour changes for day, twilight and night.

Readout next to the dial: the sun's bearing in degrees with a 16-point compass name, its height above or below the horizon, a status line (sunrise in…, …of daylight left, the sun has set), and tiles for sunrise, sunset, highest point, day length, shadow direction and length, and coordinates. All times are shown in the place's own time zone using Intl.DateTimeFormat.

Controls: location chips (props: locations with id, name, latitude, longitude, timeZone; five world cities by default), a My location chip using browser geolocation with loading and error messages, a time-of-day slider with a Now button, and on touch devices a Use phone compass button that asks for motion permission where needed and rotates the dial with the real heading (webkitCompassHeading or absolute alpha), taking the shortest turn.

Props: title, locations, defaultLocationId, date (fixed moment; otherwise a live clock shared through useSyncExternalStore with a null server snapshot so hydration matches), showControls, allowGeolocation, allowDeviceCompass, onChange({ time, azimuth, altitude, sunrise, sunset }), className.

Layout with a container query (dial and readout side by side when wide, stacked on phones). Accessibility: the dial is role=img with a sentence describing the sun's position, every value is also plain text, chips are a radiogroup, the slider has aria-valuetext, errors use role=alert.`,
  },
  {
    slug: "mood-emoji",
    name: "Mood Emoji",
    type: "input",
    week: 8,
    addedOn: "2026-11-19",
    summary: "Type how you feel in your own words and get a custom emoji drawn for that exact mood.",
    description:
      "A mood input that reads plain sentences like \"tired but happy\" and draws a face for them. The emoji is not picked from a list: the smile, eyes, eyebrows, colour and extras (tears, sweat, zzz, hearts, sparkles) are numbers blended from every feeling word found, so mixed moods get their own face. It understands `not`, strength words like `very` and `a bit`, and extra vocabulary you pass in. Everything runs in the browser with no AI service, and the result can be downloaded or copied as a PNG. `readMood` is exported for use without the UI.",
    sourcePath: "src/components/gallery/mood-emoji.tsx",
    usage: `import { MoodEmoji } from "@/components/gallery/mood-emoji";

<MoodEmoji
  question="How are you feeling?"
  examples={["tired but happy", "so stressed about exams"]}
  extraWords={{ khushi: "happy", klanto: "tired" }}
  onChange={({ label, moods, valence, energy }) => {
    // e.g. save today's mood to a journal
    console.log(label, moods, valence, energy);
  }}
/>`,
    props: [
      { name: "title", type: "string", default: `"Mood emoji"`, description: "Small heading and accessible name of the section." },
      { name: "question", type: "string", default: `"How are you feeling?"`, description: "The question shown as the label of the text box." },
      { name: "placeholder", type: "string", default: `"e.g. tired but happy today"`, description: "Placeholder of the text box." },
      { name: "defaultText", type: "string", default: `""`, description: "Text to start with." },
      { name: "examples", type: "string[]", default: "5 sentences", description: "One-tap example sentences. Pass [] to hide them." },
      { name: "extraWords", type: "Record<string, MoodId>", description: "Extra vocabulary mapped to one of the 23 moods, for slang or another language." },
      { name: "showMeters", type: "boolean", default: "true", description: "Shows the Mood and Energy bars under the face." },
      { name: "showActions", type: "boolean", default: "true", description: "Shows the Download PNG and Copy image buttons." },
      { name: "onChange", type: "(reading) => void", description: "Called with { text, moods, label, valence, energy, face } whenever the text changes." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Empty (waiting)", "One feeling", "Mixed feelings (and / but)", "Strong (very, super, !!)", "Soft (a bit, slightly)", "Negated (not okay)", "No feeling word found", "Example selected", "Downloaded", "Copied", "Copy not allowed"],
    accessibility: [
      "The question is a real label for the text box, and the list of found words is linked to it with aria-describedby.",
      "The emoji is an image with a text name such as \"Emoji: Tired but happy\".",
      "The mood name is a role=\"status\" region, so screen readers hear the result as the person types.",
      "Mood and energy are written in words next to the bars, not shown by position or colour alone.",
      "Example chips are real buttons with aria-pressed, and all buttons have visible focus rings.",
      "The idle bobbing, blinking and morphing stop when reduced motion is turned on.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called MoodEmoji with no dependencies and no AI service. The person types how they feel in their own words (for example "tired but happy today") and a custom emoji is drawn for that mood as they type.

Reading the text: export a pure function readMood(text, extraWords?). Split the text into words (Unicode letters), remove common endings (stressed → stress, happily → happy) and look each word up in a built-in dictionary of 23 moods (happy, excited, calm, in love, proud, grateful, okay, silly, sad, heartbroken, lonely, tired, bored, stressed, anxious, angry, annoyed, scared, surprised, sick, confused, hungry, shy), each with synonyms, a valence, an energy value and an opposite. Look at the three words before each match: "not / never / n't" switches to the opposite mood, "very / so / really / super" makes it stronger, "a bit / slightly / kinda" makes it weaker, and two or more exclamation marks add strength. Stop looking back at "but / and" or at another feeling word. Return { text, moods, label, valence, energy, face }, where label is a readable name like "Tired but happy" ("but" when the feelings pull in opposite directions, otherwise "and"; "Very …" or "A bit …" for a single feeling).

The face: do not pick from a list of emojis. Describe the face with numbers (smile, mouth open, eye openness, happy curved eyes, eyebrow angle, head tilt, wavy mouth, face colour, and extras: tears, sweat, zzz, heart eyes, blush, sparkles, tongue). Each mood has its own values; blend them by weight so mixed moods get their own face, and take the maximum for extras. Draw it as an SVG with a gradient face, and glide from the old face to the new one with requestAnimationFrame (with a timer fallback for background tabs). Add gentle idle bobbing and blinking, all turned off for reduced motion.

UI: a large question as the label of a text box, chips showing the feeling words that were found (including "not okay → sad" and strong / a bit), one-tap example sentences, the emoji on a panel tinted with the face colour, its name, Mood and Energy bars with words, and Download PNG and Copy image buttons (serialize the SVG to a 512 px canvas). Show a friendly unsure face and a hint when no feeling word is found.

Props: title, question, placeholder, defaultText, examples, extraWords (extra vocabulary such as { khushi: "happy" }), showMeters, showActions, onChange(reading), className. Layout with a container query, light and dark mode, labelled input, role=img emoji with a text name, and a role=status result.`,
  },
  {
    slug: "study-routine",
    name: "Study Routine",
    type: "table",
    week: 8,
    addedOn: "2026-11-19",
    summary: "Add your subjects, set a fixed study time and pick your study days, and get a weekly routine table.",
    description:
      "A routine maker for students. Add your subjects and mark each one easy, normal or hard, set your fixed daily study time (for example 6:00 PM to 10:00 PM), choose the session and break length, and tap which days are study days and which are free. The weekly timetable is built straight away: every subject gets at least one session, hard subjects get more, a subject is spread over different days, and the hardest ones come first in the evening. Shuffle gives another arrangement, and the routine can be copied as text or downloaded as a picture. `buildRoutine` is exported for use without the UI.",
    sourcePath: "src/components/gallery/study-routine.tsx",
    usage: `import { StudyRoutine } from "@/components/gallery/study-routine";

<StudyRoutine
  title="Study routine"
  defaultSubjects={["Bangla", "English", { name: "Math", level: "hard" }, "Science", "BGS", "ICT"]}
  defaultStart="18:00"
  defaultEnd="22:00"
  defaultStudyDays={["sat", "sun", "mon", "tue", "wed", "thu"]}
  onChange={(routine) => {
    // e.g. save the routine to the student's profile
    console.log(routine.days, routine.totals);
  }}
/>`,
    props: [
      { name: "title", type: "string", default: `"Study routine"`, description: "Heading, accessible name, and title of the downloaded picture." },
      { name: "defaultSubjects", type: "(string | { name; level? })[]", default: "6 school subjects", description: "Subjects to start with. level is \"easy\", \"normal\" or \"hard\"." },
      { name: "defaultStart", type: "string (HH:MM)", default: `"18:00"`, description: "Start of the daily study time, in 24-hour form." },
      { name: "defaultEnd", type: "string (HH:MM)", default: `"22:00"`, description: "End of the daily study time. It may pass midnight, e.g. 22:00 to 01:00." },
      { name: "defaultSessionMinutes", type: "number", default: "50", description: "Length of one study session." },
      { name: "defaultBreakMinutes", type: "number", default: "10", description: "Break after each session." },
      { name: "defaultStudyDays", type: "StudyDay[]", default: "Sat to Thu", description: "Days that start as study days. The others are free days." },
      { name: "weekStart", type: "StudyDay", default: `"sat"`, description: "First column of the week." },
      { name: "hardFirst", type: "boolean", default: "true", description: "Puts the hardest subjects first each day, while the mind is fresh." },
      { name: "maxSubjects", type: "number", default: "12", description: "Most subjects that can be added." },
      { name: "onChange", type: "(routine) => void", description: "Called with { problem, slots, days, totals, leftOut, sessionsPerWeek, minutesPerWeek } on every change." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Routine ready", "No subjects yet", "Subject added / removed", "Duplicate subject", "Subject limit reached", "Free day column", "No study days picked", "Study time shorter than a session", "Study time past midnight", "Not enough time for every subject", "Shuffled", "Copied / downloaded"],
    accessibility: [
      "The routine is a real table with a caption, column headers for days and row headers for times.",
      "Subject cells always show the subject name, so colour is never the only signal.",
      "Day buttons report aria-pressed and are named in full, for example \"Friday: free day\".",
      "Every field has a label, and each difficulty menu and remove button names its subject.",
      "Problems and warnings use role=\"alert\"; added, removed, copied and saved messages use role=\"status\".",
      "On small screens the table scrolls sideways inside a focusable, labelled region and the time column stays in place.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called StudyRoutine with no dependencies: a weekly study routine maker for students.

Step 1, subjects: a text box with an Add button (Enter also adds). Each subject is listed with its own colour, a difficulty menu (Easy / Normal / Hard) and a remove button. Reject empty and duplicate names and stop at maxSubjects.
Step 2, study time: From and To time fields for the student's fixed daily study time (default 6:00 PM to 10:00 PM; the end may pass midnight), a session length menu (30 to 90 minutes) and a break menu (0 to 15 minutes). Show how many sessions fit in a day and when the last one ends.
Step 3, days: seven day buttons (week starts on Saturday by default) that switch between Study and Free. Friday is free by default.

Making the routine: export a pure function buildRoutine(options). Work out the sessions per day from the study time, session length and break. Give every subject at least one session, then share the remaining sessions by difficulty (weights 1 / 2 / 3). Spread each subject over different days, put the hardest subjects first each day, and avoid the same subject twice in a row. A seed changes the arrangement for a Shuffle button. Return problems in plain words: no subjects, no study days, study time shorter than one session, more than 12 hours, and list any subjects left out when there is not enough time.

Output: a real table (rows are session times, columns are the seven days) with coloured subject cells, a Free day column for free days, a sticky time column and sideways scrolling on phones. Under it, show sessions and hours per subject for the week. Add Shuffle, Copy as text and Download picture (draw the table on a canvas and save a PNG).

Props: title, defaultSubjects, defaultStart, defaultEnd, defaultSessionMinutes, defaultBreakMinutes, defaultStudyDays, weekStart, hardFirst, maxSubjects, onChange(routine), className. The routine updates live on every change. Use a container query for the layout, support light and dark mode, label every field, use table caption and scoped headers, aria-pressed day buttons, role=alert for problems and role=status for confirmations.`,
  },
  {
    slug: "document-converter",
    name: "Document Converter",
    type: "form",
    week: 9,
    addedOn: "2026-12-07",
    summary: "Convert between PDF, Word, Markdown, HTML, TXT and CSV in the browser, with no upload and no size limit.",
    description:
      "A file converter that works fully on your device. Drop PDF, Word (.docx), Markdown, HTML, TXT or CSV files (or paste text), pick what to turn them into, and download. Nothing is uploaded, so there is no MB limit and files stay private. Every file is read into one shared document model (headings, paragraphs with bold, italic, links and code, nested and task lists, tables, code blocks, quotes, pictures and page breaks), so any format can become any other. PDFs are read with pdf.js and rebuilt from the layout: headings from font size, lists from markers and indents, tables from aligned columns, two-column pages and side-by-side blocks in reading order, and repeated headers, footers, page numbers and slide decorations removed. Bangla PDFs come out right too: the real text that Chrome, Edge and Google Docs store with each letter cluster is used, and Bangla that a PDF stores with the wrong letters (as Word's Save as PDF does) is read from the page image with OCR, still on your device. PDF and Word files are written by the component's own writers, with page numbers, bookmarks, clickable links and Bangla text kept. Locked PDFs ask for the password, and you can see what was read and preview the output before saving. `readDocument` and `writeDocument` are exported for use without the UI.",
    sourcePath: "src/components/gallery/document-converter.tsx",
    extraSourcePaths: [
      "src/components/gallery/document-converter-engine.ts",
      "src/components/gallery/document-converter-pdf.ts",
      "src/components/gallery/document-converter-actualtext.ts",
      "src/components/gallery/document-converter-ocr.ts",
    ],
    usage: `import { DocumentConverter } from "@/components/gallery/document-converter";

<DocumentConverter
  title="Convert a document"
  formats={["pdf", "docx", "md", "html", "txt", "csv"]}
  defaultFormat="pdf"
  onConvert={(file) => {
    // e.g. upload the converted file to the client's folder
    console.log(file.source, "→", file.fileName, file.blob.size);
  }}
/>

// Or without the UI:
import { readDocument, writeDocument } from "@/components/gallery/document-converter-engine";

const model = await readDocument(file, file.name);
const { blob, fileName } = await writeDocument(model, "md");`,
    props: [
      { name: "title", type: "string", default: `"Document Converter"`, description: "Heading and accessible name of the section." },
      { name: "formats", type: "DocFormat[]", default: "all six", description: "Output formats to offer, in order: \"pdf\", \"docx\", \"md\", \"html\", \"txt\", \"csv\"." },
      { name: "defaultFormat", type: "DocFormat", default: "first of formats", description: "Output format picked at the start." },
      { name: "defaultPageSize", type: "\"a4\" | \"letter\"", default: `"a4"`, description: "Page size for PDF and Word output." },
      { name: "maxFileMB", type: "number", description: "Optional cap per file. Leave it out for no limit." },
      { name: "multiple", type: "boolean", default: "true", description: "Accept several files at once and offer Download all as one zip." },
      { name: "samples", type: "boolean", default: "true", description: "Shows the Try a sample buttons (Markdown, PDF and Word)." },
      { name: "initialText", type: "string", description: "Markdown, HTML or plain text to load on first render, as if it was pasted." },
      { name: "initialTextName", type: "string", description: "File name for initialText, e.g. \"notes.md\". Guessed from the text if left out." },
      { name: "pdfWorkerSrc", type: "string", description: "Where pdf.js loads its worker from. Bundled by default." },
      { name: "pdfAssetsUrl", type: "string", default: "jsDelivr", description: "Where pdf.js loads font tables (cmaps/, standard_fonts/) from, for self-hosting." },
      { name: "pdfOcr", type: "false | { workerPath?, corePath?, langPath? }", default: "jsDelivr", description: "Where Tesseract loads from when Bangla text in a PDF has to be read from the page image (about 5.5 MB the first time; the browser keeps it). false turns that off." },
      { name: "onConvert", type: "(file: ConvertedFile) => void", description: "Called after every download with { source, from, to, fileName, blob }." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Empty", "Drag over", "Paste text open", "Reading with progress", "Reading Bangla with OCR", "Ready", "Password needed", "Wrong password", "File too big (only with maxFileMB)", "Could not read", "Scanned PDF warning", "Preview: what was read", "Preview: output", "Converting", "Downloaded", "Several files / Download all"],
    accessibility: [
      "The drop area has real Choose files and Paste text buttons, so nothing needs a mouse or drag and drop.",
      "Output formats are a fieldset of radio buttons with a legend, each with a visible focus ring.",
      "Reading progress uses role=\"progressbar\" with the page count (and says in words when OCR is running), and each file can be cancelled.",
      "Errors use role=\"alert\"; ready, saved and password messages are announced through a polite live region.",
      "The password field has a label, says when the password was wrong and gets the cursor back for the next try.",
      "The preview uses tabs with aria-selected, and pictures from the document keep their alt text.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called DocumentConverter: a file converter that runs fully in the browser, with no upload and no file size limit. Dependencies: pdfjs-dist for reading PDFs (its legacy build, so PDFs also open in older browsers) and tesseract.js for Bangla that a PDF stores with the wrong letters.

Formats: read and write PDF, Word (.docx), Markdown, HTML, TXT and CSV, so any format can become any other (PDF to Markdown, Markdown to PDF, Word to PDF and so on).

How: read every file into one shared document model: headings, paragraphs with bold / italic / strike / code / links, nested and task lists, tables with alignment, code blocks, quotes, pictures, rules and page breaks. Then write the model out to the chosen format.
- Markdown: full GFM (tables, task lists, front matter, reference links); pictures from data URLs, dropped image files or a zip.
- HTML: use DOMParser, keep Google Docs bold / italic styles, lists, tables with colspan.
- Word: unzip with DecompressionStream and read document.xml, styles, numbering, links, pictures and tables.
- PDF: use pdf.js and rebuild the structure from the layout: lines from text positions, headings from font size, lists from markers and indents, tables from aligned columns, two-column pages and side-by-side blocks in reading order, remove repeated headers / footers / page numbers and slide decorations, join words split with a hyphen, keep links and pictures (encode them with my own PNG encoder so big files stay fast). Ask for the password on locked PDFs and warn about scanned pages.
- Bangla in PDFs: use the ActualText that Chrome / Edge / Google Docs PDFs keep for each letter cluster (pdf.js skips it, so read the content stream myself). When a font's Bangla is clearly wrong (vowel signs with no letter, junk characters, no ি at all), draw those lines, read them with tesseract.js (Bangla + English) and put each word back where it sits, with a note to check names and figures.
- Write PDF and Word with my own writers (no libraries): page numbers, bookmarks from headings, clickable links, tables that repeat their header row, pictures, and Bangla text drawn as images so it never turns into boxes.

UI: drop zone with Choose files, Paste text and Try a sample (Markdown / PDF / Word), the output format as radio chips, page size A4 / Letter, a list of files with size, summary, progress and Cancel, per-file Download plus Download all as zip, and a preview with "What was read" and the output. Read big files one by one so memory stays low.

Props: title, formats, defaultFormat, defaultPageSize, maxFileMB (empty = no limit), multiple, samples, initialText, initialTextName, pdfWorkerSrc, pdfAssetsUrl, pdfOcr, onConvert(file), className. Container query layout, light and dark mode, labelled controls, role=alert for errors and a live region for status.`,
  },
  {
    slug: "qr-studio",
    name: "QR Code Studio",
    type: "card",
    week: 9,
    addedOn: "2026-12-09",
    summary: "Paste a link, email, phone number or text and get a styled QR code that scans, ready to download or share.",
    description:
      "A QR code maker for clients. Paste or type anything into one box and the studio works out what it is: a link (example.com becomes https://example.com), an email address (opens a new email, with an optional subject and message), a phone number (call, SMS or a WhatsApp chat) or plain text, Bangla included. The code updates as you type. Pick a style (Classic, Ink, Ocean, Sunset, Forest, Grape) or set the dots, corners, colours with an optional fade, a logo badge or your own image in the middle, and a frame with a caption such as the domain or \"Scan to call\". A scan check warns about low contrast, light-on-dark codes and very dense codes, and shows the smallest print size. Download PNG (512 to 2048 px) or SVG, copy the image, share it, or copy a link that opens the page with the same code ready. The QR encoder is written from the standard with no library, and was checked module by module against a reference encoder for all 40 versions and 4 error correction levels. `encodeQr` and `qrToSvg` are exported for use without the UI.",
    sourcePath: "src/components/gallery/qr-studio.tsx",
    extraSourcePaths: ["src/components/gallery/qr-studio-encoder.ts", "src/components/gallery/qr-studio-svg.ts"],
    usage: `import { QrStudio } from "@/components/gallery/qr-studio";

<QrStudio
  defaultValue="riocoffee.com"
  defaultPreset="ink"
  defaultLogo="badge"
  urlParam="qr" // /page?qr=hello@riocoffee.com opens with that code
  onChange={(qr) => console.log(qr?.kind, qr?.payload)}
/>

// Or without the UI:
import { encodeQr, qrToSvg } from "@/components/gallery/qr-studio";

const qr = encodeQr("https://riocoffee.com", { ecl: "M" });
const { svg } = qrToSvg(qr, { style: { dots: "rounded", eyes: "rounded", fg: "#1e1b4b", bg: "#ffffff" } });`,
    props: [
      { name: "title", type: "string", default: `"QR Code Studio"`, description: "Heading and accessible name of the section." },
      { name: "description", type: "string", description: "Line under the title. Pass an empty string to hide it." },
      { name: "defaultValue", type: "string", default: `""`, description: "Starting content: a link, email address, phone number or any text." },
      { name: "placeholder", type: "string", description: "Placeholder for the content box." },
      { name: "defaultPreset", type: "\"classic\" | \"ink\" | \"ocean\" | \"sunset\" | \"forest\" | \"grape\"", default: `"ink"`, description: "Style picked at the start." },
      { name: "defaultStyle", type: "Partial<QrStyle>", description: "Changes on top of the preset: dots, eyes, fg, fg2 (fade), eye, bg." },
      { name: "defaultLogo", type: "\"none\" | \"badge\" | \"image\"", default: `"none"`, description: "Picture in the middle. Badge follows the content (domain letter, mail, phone or chat icon). Any logo switches to the strongest error correction." },
      { name: "defaultLogoSrc", type: "string", description: "Image for the \"image\" logo (data: or same-origin URL). People can also choose their own." },
      { name: "defaultFrame", type: "boolean", default: "true", description: "Frame with a caption under the code." },
      { name: "defaultCaption", type: "string", description: "Frame caption. By default it follows the content: the domain, \"Scan to email\", \"Scan to call\" and so on." },
      { name: "defaultPhoneAction", type: "\"call\" | \"sms\" | \"whatsapp\"", default: `"call"`, description: "What a phone number code does at the start." },
      { name: "showStyle", type: "boolean", default: "true", description: "Shows the style panel (presets, dots, corners, colours, logo, frame)." },
      { name: "urlParam", type: "string", description: "Reads the content from this URL parameter and adds Copy share link, which builds a link that opens with the same code." },
      { name: "fileName", type: "string", description: "Download name without the extension. By default it follows the content, e.g. qr-riocoffee-com." },
      { name: "onChange", type: "(result: QrStudioResult | null) => void", description: "Called when the code changes with { kind, payload, version, size, ecl }, or null when there is nothing to encode." },
    ],
    states: ["Empty", "Link (auto-detected)", "Email with subject", "Phone: call / SMS / WhatsApp", "Plain text", "Type chosen by hand", "Badge or image logo", "Framed with caption", "Scans well", "Low contrast warning", "Light-on-dark warning", "Dense code warning", "Too long", "Saved / copied / shared"],
    accessibility: [
      "The content box, email fields, message field and caption all have labels.",
      "Type, phone action, dots, corners, logo and PNG size are radio groups with arrow-key movement and one tab stop each; types that don't fit the content are marked aria-disabled with a reason.",
      "The preview is role=\"img\" with a label that says the type and the exact content stored in the code.",
      "The scan check is written out in words, not only shown as a colour.",
      "Saved, copied and shared messages are announced through a polite live region.",
      "Visible focus rings everywhere, in light and dark mode.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called QrStudio that turns a link, email, phone number or text into a styled QR code, with no QR library.

Encoder: write it from the QR standard (ISO 18004): versions 1-40, error correction L/M/Q/H, numeric / alphanumeric / byte (UTF-8) mode, Reed-Solomon over GF(256), block interleaving, alignment and version patterns, format bits, all 8 masks with the penalty rules. Pick the smallest version and raise the error correction when it is free. Check it module by module against a reference encoder.

Detection: one box. Email → mailto: (optional subject and message). example.com or https://… → a link (add https://). A phone number (7-15 digits, 00 → +) → tel:, SMSTO: or a wa.me WhatsApp link with an optional message. Anything else → plain text. Show the type as chips, auto-detected but changeable by hand.

Style: presets (Classic, Ink, Ocean, Sunset, Forest, Grape), dots (square, rounded and joined, dots, soft), corners (square, rounded, dot, leaf), code / fade / corner / background colours, a logo in the middle (a badge from the content or an uploaded image, with the strongest error correction and the modules under it cleared) and a frame with a caption. Render to SVG. Scan check: contrast, light on dark, dense code, print size.

Actions: download PNG (512 / 1024 / 2048) or SVG, copy image, Web Share, and a share link (?qr=) that opens the page with the same code. Props: title, description, defaultValue, placeholder, defaultPreset, defaultStyle, defaultLogo, defaultLogoSrc, defaultFrame, defaultCaption, defaultPhoneAction, showStyle, urlParam, fileName, onChange. Export encodeQr and qrToSvg. Container query layout, light and dark mode, labelled controls, radio groups with arrow keys, a live region for status.`,
  },
  {
    slug: "gold-price",
    name: "Gold Price Calculator",
    type: "form",
    week: 10,
    addedOn: "2026-12-18",
    summary: "Today's BAJUS gold rate, read live, with the price of any weight in bhori or grams, what a budget buys, and what old gold is worth.",
    description:
      "A gold and silver price calculator for Bangladesh that never needs the rate typed in. The gold price changes often, sometimes twice in a day, so it reads the official BAJUS rate through a small server route that checks again every 30 minutes: from bajus.org, or from bajus.info (which copies every BAJUS notice) when the bajus.org firewall turns the server away, and the open page checks again every 30 minutes and whenever you come back to it. It shows which day the rate took effect, how long it has been unchanged, and how much it moved since the last rate you saw. If BAJUS can't be reached it says so and shows the last known rate. Pick 22K, 21K, 18K or traditional and work out three things. Buy: weight in bhori, ana, roti and point or in grams (1 bhori = 16 ana = 96 roti = 11.664 g), the making charge (BAJUS minimum 8%, with a warning below it) and stones, with the total in figures and in words (lakh and crore). VAT is already in the BAJUS rate, so it isn't added again. Budget: the most each purity buys for your money, making charge included. Sell or exchange: old jewellery from the same shop valued on the gold only, minus 15% to sell or 9% to exchange, and what you pay or get back against the new piece. One bhori always costs exactly what BAJUS announces (the gram rate × 11.664, cut to whole taka). A shop's own rate can be used instead. `parseBajusPage`, `parseMirrorPage`, `buyQuote`, `budgetWeight`, `oldGoldQuote`, `bhoriToGrams` and `gramsToBhori` are exported for use without the UI.",
    sourcePath: "src/components/gallery/gold-price.tsx",
    extraSourcePaths: ["src/components/gallery/gold-price-bajus.ts"],
    usage: `import { GoldPriceCalculator } from "@/components/gallery/gold-price";

<GoldPriceCalculator
  rateUrl="/api/gold-price" // reads today's BAJUS rate
  defaultPurity="22k"
  defaultMaking={10}
  onChange={(r) => console.log(r.buy?.total, r.rates?.effectiveDate)}
/>

// app/api/gold-price/route.ts: reads bajus.org, at most every 30 minutes
import { fetchBajusRates, SAVED_RATES } from "@/components/gallery/gold-price-bajus";

export const revalidate = 1800;

export async function GET() {
  try {
    return Response.json(await fetchBajusRates());
  } catch (error) {
    if (process.env.NEXT_PHASE === "phase-production-build") return Response.json(SAVED_RATES);
    throw error; // keeps serving the last good rate
  }
}`,
    props: [
      { name: "rateUrl", type: "string | null", default: `"/api/gold-price"`, description: "Where to read today's rate. null turns fetching off and shows the saved rate." },
      { name: "rates", type: "MetalRates", description: "Fixed rates (taka per gram for gold and silver). Nothing is fetched." },
      { name: "refreshMinutes", type: "number", default: "30", description: "How often the open page checks the rate again. It also checks when you come back to the tab." },
      { name: "defaultMetal", type: `"gold" | "silver"`, default: `"gold"`, description: "Metal at the start." },
      { name: "defaultPurity", type: `"22k" | "21k" | "18k" | "traditional"`, default: `"22k"`, description: "Purity at the start." },
      { name: "defaultMode", type: `"buy" | "budget" | "old"`, default: `"buy"`, description: "Tab at the start: buy, my budget, or sell or exchange." },
      { name: "defaultGrams", type: "number", default: "11.664", description: "Starting weight in grams (1 bhori)." },
      { name: "makingPresets", type: "number[]", default: "[8, 10, 12, 15]", description: "Making charge chips, in percent. Other opens a free field." },
      { name: "defaultMaking", type: "number", default: "8", description: "Making charge at the start, in percent." },
      { name: "minimumMaking", type: "number", default: "8", description: "BAJUS minimum making charge. Anything lower shows a warning." },
      { name: "vatPercent", type: "number", default: "0", description: "VAT added on top. 0 because the BAJUS rate already includes VAT." },
      { name: "sellDeduction", type: "number", default: "15", description: "Percent taken off when selling old jewellery back to the shop." },
      { name: "exchangeDeduction", type: "number", default: "9", description: "Percent taken off when exchanging old jewellery for new." },
      { name: "defaultBudget", type: "number", default: "100000", description: "Starting budget in taka." },
      { name: "showSilver", type: "boolean", default: "true", description: "Shows the gold / silver switch." },
      { name: "rememberRates", type: "boolean", default: "true", description: "Keeps the last rate on the device so it shows at once and a change can be shown." },
      { name: "onChange", type: "(result: GoldPriceResult) => void", description: "Called with { metal, mode, rates, status, buy, budget, old } on every change." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Checking the rate", "Live BAJUS rate (changed today / unchanged for N days)", "Rate moved since your last visit", "BAJUS can't be reached: last known rate", "Shop's own rate", "Buy in bhori-ana-roti or grams", "Stones added", "Making charge under the minimum", "Budget by purity", "Sell (−15%)", "Exchange (−9%): you pay / the shop pays", "Gold / silver", "Copied"],
    accessibility: [
      "The rate line is a status region, so a new rate or a failed check is announced.",
      "Purity cards, metal, making charge and sell or exchange are radio groups; each purity card names its price a bhori and a gram.",
      "The three tasks are tabs with a labelled tab panel.",
      "Bhori, ana, roti and point are separate labelled fields inside a fieldset, with the same weight in grams read out under them.",
      "The total is a polite live region and is also written in words.",
      "A making charge under the BAJUS minimum is a role=alert message, not only a colour.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called GoldPriceCalculator for Bangladesh, with no dependencies. The gold price changes often, so it must read today's rate itself.

Rate: a server route /api/gold-price reads https://www.bajus.org/gold-price (taka per gram for 22K, 21K, 18K and traditional gold and silver) and the date from the notice PDF name, and falls back to the price table on bajus.info when bajus.org blocks the server. Cache it for 30 minutes; if BAJUS fails, keep serving the last good rate. Reject the page if any price is missing or out of order. The component fetches the route, checks again every 30 minutes and when the tab comes back, keeps the last rate on the device, and shows: the day it took effect, how long it has been unchanged, the change since the last rate seen, and a clear message with the last known rate when BAJUS can't be reached. Allow a shop's own rate.

Maths: 1 bhori = 16 ana = 96 roti = 960 point = 11.664 g. Price a bhori = gram rate × 11.664 cut to whole taka, so it matches the BAJUS announcement. VAT is in the rate. Making charge from 8% (BAJUS minimum, warn below). Old jewellery from the same shop: gold value only, minus 15% to sell or 9% to exchange.

UI: purity cards with today's price a bhori and a gram, gold / silver switch, and three tabs. Buy: weight in bhori-ana-roti-point or grams, quick weights, making charge chips, stones, a receipt and the total in figures and words (lakh, crore). Budget: what each purity buys, making charge included. Sell or exchange: what you get, or what you pay against the new piece. Copy the result. Elegant serif numbers, gold accents, light and dark mode, container queries, labelled fields, radio groups, live regions. Export the maths and the page reader.`,
  },
  {
    slug: "leave-planner",
    name: "Leave Planner 2027",
    type: "table",
    week: 10,
    addedOn: "2026-12-18",
    summary: "Bangladesh's 2027 public holidays in a year table, with the leave days that turn them into the longest breaks.",
    description:
      "A leave planner for 2027 built on the holiday list the cabinet approved on 2 November 2026: 28 dates, every day of the Eid and Puja breaks included, with the Islamic holidays marked because they follow the moon. Enter how many leave days you have and your weekly days off (Friday and Saturday by default; Friday only or Saturday and Sunday work too), and it finds where leave joins weekends and holidays into breaks. Most days off puts each leave day where it adds the most days off (10 days give 52 days off in 2027, mostly long weekends), Week-long breaks only counts stretches of 7 days or more (10 days give both Eids as 10-day breaks plus two 9-day ones), and One long trip puts all the leave into the longest single break (24 days for 10). The planner checks every choice with dynamic programming, so the answer is the best possible, not a guess. The year is a real table, months by days, with holidays, weekends, the leave to take and a gold line under each break. Tap a working day to mark leave you already have, tap a suggested day to drop it, or skip a whole break, and it plans again. A second table lists the breaks with the leave dates and the holidays inside. Download the breaks as a calendar file or copy the plan as text. Hill district workers can add Chaitra Sankranti. `planLeave`, `planToIcs` and the holiday list are exported for use without the UI.",
    sourcePath: "src/components/gallery/leave-planner.tsx",
    extraSourcePaths: ["src/components/gallery/leave-planner-holidays.ts"],
    usage: `import { LeavePlanner, planLeave, BD_HOLIDAYS_2027 } from "@/components/gallery/leave-planner";

<LeavePlanner
  defaultLeaveDays={14}
  defaultWeekend={["fri", "sat"]}
  defaultStyle="most" // "week" | "trip"
  onChange={(plan) => console.log(plan.daysOff, plan.breaks)}
/>

// Or without the UI:
const plan = planLeave({
  year: 2027,
  holidays: BD_HOLIDAYS_2027,
  weekend: ["fri"],
  leaveDays: 10,
});`,
    props: [
      { name: "title", type: "string", default: `"Leave planner"`, description: "Heading. The year is added after it." },
      { name: "year", type: "number", default: "2027", description: "Year to plan." },
      { name: "holidays", type: "Holiday[]", default: "BD_HOLIDAYS_2027", description: "Holidays: { date, name, nameBn?, kind, moon?, regional? }. Pass another country's or year's list." },
      { name: "defaultLeaveDays", type: "number", default: "10", description: "Leave days at the start." },
      { name: "maxLeaveDays", type: "number", default: "60", description: "Most leave days that can be entered." },
      { name: "defaultWeekend", type: "Weekday[]", default: `["fri", "sat"]`, description: "Weekly days off at the start." },
      { name: "defaultStyle", type: `"most" | "week" | "trip"`, default: `"most"`, description: "Most days off, week-long breaks (7 days or more only), or one long trip." },
      { name: "weekStart", type: "Weekday", default: `"sat"`, description: "First day in the weekly days off picker." },
      { name: "showRegional", type: "boolean", default: "true", description: "Shows the switch for holidays only some districts get (Chaitra Sankranti in the hill districts)." },
      { name: "defaultRegional", type: "boolean", default: "false", description: "Counts those regional holidays at the start." },
      { name: "from", type: "string (YYYY-MM-DD)", description: "First day to plan. Default: today, or 1 January if the year hasn't started." },
      { name: "onChange", type: "(plan: LeavePlan) => void", description: "Called with { days, breaks, leaveUsed, leaveLeft, daysOff, freeDays, problem } on every change." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Most days off", "Week-long breaks", "One long trip", "Leave you already have", "Suggested day dropped", "Break skipped", "Plan from a later date (earlier days faded)", "Friday-only or Sat + Sun weekend", "Hill districts", "No leave days", "More marked days than leave", "Copied / calendar saved"],
    accessibility: [
      "The year is a real table with a caption, a column header for each day and a row header for each month; it scrolls sideways in a labelled, focusable region with the month column fixed.",
      "Every day has a full description for screen readers, for example \"Wednesday 10 March: Eid-ul-Fitr (depends on the moon), part of a 10-day break\".",
      "Days you can change are buttons with aria-pressed, so marking your own leave works with the keyboard.",
      "Colour is never the only signal: the legend names each colour, moon holidays carry a ☾, and the breaks table spells everything out.",
      "Weekly days off are toggle buttons named in full, and the plan style is a radio group.",
      "The summary is a polite live region; problems use role=alert and confirmations role=status.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 component called LeavePlanner, with no dependencies: a 2027 leave planner for Bangladesh.

Data: the 2027 public holidays the cabinet approved on 2 November 2026, one entry per day (Eid-ul-Fitr 8-12 March, Eid-ul-Azha 15-20 May, Durga Puja 9-10 October and the rest), with Bangla names, general or executive order, moon (Islamic holidays can move a day) and regional (Chaitra Sankranti, hill districts only).

Planner: export a pure function planLeave({ year, holidays, weekend, leaveDays, from, style, pinned, blocked }). A break is a run of weekends, holidays and leave days with a working day on each side. Use dynamic programming over the days and the leave left to get the most days off in breaks, preferring fewer leave days on a tie. Styles: most days off, week-long breaks (only breaks of 7 days or more), one long trip (the single longest break). Pinned days are leave the person already has and count against the total; blocked days can't be leave. Check it against an exhaustive search for small totals.

UI: leave days stepper, weekly days off toggles (Friday and Saturday by default), plan style, a hill districts switch. A summary: X leave days → Y days off. The year as a real table, months by days 1-31: holidays, weekends, leave to take, your own leave, a gold line under each break, faded past days. Tap a working day to mark your leave, tap a suggested day to drop it. A breaks table with dates, days off, leave dates and holidays, and Skip on each. Download an .ics calendar and copy the plan as text. Light and dark mode, container queries, sticky month column, sideways scroll on phones, labels for every cell.`,
  },
  {
    slug: "cash-out-charge",
    name: "Cash-out Charge Calculator",
    type: "card",
    week: 11,
    addedOn: "2026-12-18",
    summary: "How much to send on bKash, Nagad, Rocket or Upay so they get the full amount in hand after cashing out, side by side, with the cheapest marked.",
    description:
      "Sending money home \"khoroch shoho\" (charge included) usually means guessing the cash-out charge. Type what the other person should get in hand and each wallet's card shows exactly what to send: the amount plus that wallet's cash-out charge, rounded up to whole taka, with the paisa left in their wallet. Switch to \"I'm sending\" for the other way round: the most they can cash out of what you send. Every card has its own way of cashing out (agent, bKash Priyo Agent, Nagad app or *167#, bKash, DBBL or UCB ATM), the cheapest card is marked, and the others say how much more they cost. Limits the wallets publish are flagged: cash-out starts at ৳50 (৳500 at a UCB ATM), Upay allows ৳30,000 a cash-out, and the Priyo and Upay discounted rates cover ৳50,000 and ৳30,000 a month. The amount box takes English or Bangla digits, and each card copies a ready message in Bangla or English (\"বিকাশ-এ খরচসহ ৫,০৯৩ টাকা পাঠালাম…\"). Charges are the ones each wallet publishes on its own website, checked 18 Dec 2026: bKash ৳18.50 per thousand at agents, ৳13.95 at Priyo Agents, ৳14.90 at ATMs; Nagad ৳12.99 with the app, ৳15 with *167#; Rocket 1.67% at agents, 0.9% at DBBL ATMs; Upay 1.199% at agents, 0.8% at UCB ATMs. Pass `providers` to update them. `sendFor`, `receiveFor`, `quoteAll` and `PROVIDERS` are exported for use without the UI.",
    sourcePath: "src/components/gallery/cash-out-charge.tsx",
    extraSourcePaths: ["src/components/gallery/cash-out-charge-rates.ts"],
    usage: `import { CashOutCalculator, sendFor } from "@/components/gallery/cash-out-charge";

<CashOutCalculator
  defaultMode="receive" // or "send"
  defaultAmount={5000}
  defaultMethods={{ bkash: "priyo", upay: "atm" }}
  messageLanguage="bn"
  onChange={(r) => console.log(r.best, r.quotes.map((q) => q.send))}
/>

sendFor(5000, 18.5); // { send: 5093, receive: 5000, charge: 92.5, spare: 0.5 }`,
    props: [
      { name: "defaultMode", type: `"receive" | "send"`, default: `"receive"`, description: "receive: the amount is what they should get in hand. send: the amount is what you send." },
      { name: "defaultAmount", type: "number", default: "5000", description: "Amount at the start, in taka." },
      { name: "defaultMethods", type: "Partial<Record<ProviderId, string>>", default: "{}", description: "How each wallet is cashed out at first: agent, priyo, atm, app or ussd. Each defaults to an ordinary agent." },
      { name: "providers", type: "Provider[]", default: "PROVIDERS", description: "Wallets and charges to compare. Defaults to bKash, Nagad, Rocket and Upay as published on 18 Dec 2026." },
      { name: "quickAmounts", type: "number[]", default: "[1000, 2000, 5000, 10000, 20000]", description: "Amount chips." },
      { name: "messageLanguage", type: `"bn" | "en"`, default: `"bn"`, description: "Language of the message each card copies." },
      { name: "onChange", type: "(result: CashOutResult) => void", description: "Called with { mode, amount, quotes, best } on every change." },
      { name: "title", type: "string", default: `"Cash-out charge"`, description: "Heading." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["They get in hand → send", "I'm sending → they get", "Cheapest marked, others show how much more", "Agent, Priyo Agent, app, *167# or ATM per wallet", "Paisa left in the wallet", "Under the ৳50 (or ৳500 ATM) minimum", "Over a cash-out or monthly limit", "Bangla digits typed", "Empty or unreadable amount", "Copied (Bangla or English)"],
    accessibility: [
      "What the amount means and the message language are radio groups.",
      "The amount field is labelled, takes English or Bangla digits, and is marked invalid with a written hint when it can't be read.",
      "Each wallet is an article named by its heading, with a labelled select for how it is cashed out.",
      "The cheapest is said in words (a badge and the summary), not only by colour.",
      "The summary is a polite live region, so a new answer is read out.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 card called CashOutCalculator for Bangladesh, with no dependencies. People send money home "khoroch shoho": enough that the other person gets the full amount after the cash-out charge.

Charges, as each wallet publishes them (checked 18 Dec 2026): bKash ৳18.50 per 1,000 at agents, ৳13.95 at Priyo Agents (up to ৳50,000 a month), ৳14.90 at ATMs; Nagad ৳12.99 with the app, ৳15 with *167#; Rocket 1.67% at agents, 0.9% at DBBL ATMs; Upay 1.199% at agents (discounted up to ৳30,000 a month, ৳30,000 a cash-out), 0.8% at UCB ATMs (৳500 minimum). Cash-out starts at ৳50.

Two ways: they get X → send X + charge, rounded up to whole taka; I send S → the most whole taka whose charge still fits. One card per wallet with a select for how it is cashed out, the amount to send (or get), the charge, paisa left in the wallet, limit warnings, and how much more it costs than the cheapest, which is marked. Amount field with English or Bangla digits and quick chips. Copy a message in Bangla or English. Link each wallet's charge page. Serif numbers, light and dark mode, container queries, radio groups, a live summary. Export the maths.`,
  },
  {
    slug: "biye-budget",
    name: "Biye Budget Planner",
    type: "form",
    week: 11,
    addedOn: "2026-12-18",
    summary: "One wedding budget in: every program planned with guests to invite, the usual Bangladeshi items, gold at today's BAJUS rate, and an estimate for the client.",
    description:
      "A wedding planner's form for Bangladesh that starts from the only thing the client gives: the total budget. Pick Muslim or Hindu and the programs. Muslim weddings start with Biye (bride's side) and Bou-bhat / Walima, the reception (groom's side), with Gaye Holud, Akd / engagement and Mehendi night to add; Hindu weddings have Ashirbad, Gaye Holud, Rong khela (colour fest) and Biye on the bride's side and Bou-bhat with Phulshojja on the groom's, with Patipatra / Paka dekha, Aiburobhat, the groom's own Gaye Holud and Bashi biye to add, and no beef on any Hindu menu. Any other program can be added by name. The planner first sets aside the bride's gold, a share of the budget priced at today's BAJUS rate (read live through the same /api/gold-price route as the Gold Price Calculator, with the 8% minimum making charge), and shows exactly how much gold that buys in bhori, ana and roti. A buffer for surprises is kept back. The rest is shared between the programs; each program's food share and food cost a guest give the number of guests to invite, split between the two families (the groom's side comes to the bride's programs, as the barjatri at Biye, and the bride's family to Bou-bhat), and what is left is split over the items Bangladeshi families pay for: community centre, stage and gate, lighting, photos and video, the bride's saree and makeup, kazi and kabin, invitation cards, holud dala and kula, dhak and DJ, purohit and puja items, chhadnatala, benarasi and shakha-pola, and more, each in English and Bangla. Change a program's share or food rate, or switch items off, and everything is worked out again; the total always equals the budget. It shows what the bride's and groom's sides each hold, then makes an estimated invoice for the client (estimate number, date, valid until, each program with its guests and items, the gold, the buffer, the total in figures and words) to print, save as PDF or copy as text. `planBudget`, `planToHtml` and `planToText` are exported for use without the UI.",
    sourcePath: "src/components/gallery/biye-budget.tsx",
    extraSourcePaths: ["src/components/gallery/biye-budget-plan.ts", "src/components/gallery/gold-price-bajus.ts"],
    usage: `import { BiyeBudget } from "@/components/gallery/biye-budget";

<BiyeBudget
  defaultTradition="hindu" // or "muslim"
  defaultBudget={500000}
  defaultGoldPercent={25}
  goldRateUrl="/api/gold-price" // today's BAJUS rate (see Gold Price Calculator)
  preparedBy="Shapla Wedding Planners"
  client="Rehana Akter"
  onChange={(plan) => console.log(plan.programs.map((p) => p.guests), plan.gold.bought?.weight)}
/>`,
    props: [
      { name: "defaultTradition", type: `"muslim" | "hindu"`, default: `"muslim"`, description: "Which programs and items it starts with." },
      { name: "defaultBudget", type: "number", default: "500000", description: "The client's total budget, in taka." },
      { name: "defaultPrograms", type: "string[]", description: "Program ids picked at first (holud, akd, mehendi, biye, boubhat; patipatra, ashirbad, aiburobhat, holud, holud-groom, colour, biye, bashi, boubhat). Defaults to the main ones." },
      { name: "programs", type: "Partial<Record<Tradition, ProgramTemplate[]>>", description: "Your own programs, items, shares and food rates for a tradition." },
      { name: "defaultGoldPercent", type: "number", default: "25", description: "Share of the budget for the bride's gold." },
      { name: "defaultPurity", type: `"22k" | "21k" | "18k" | "traditional"`, default: `"22k"`, description: "Gold purity." },
      { name: "defaultMaking", type: "number", default: "8", description: "Making charge on the gold, in percent (BAJUS minimum 8)." },
      { name: "defaultBufferPercent", type: "number", default: "5", description: "Share kept back for surprises." },
      { name: "goldRates", type: "MetalRates", description: "Fixed gold rates. Nothing is fetched." },
      { name: "goldRateUrl", type: "string", default: `"/api/gold-price"`, description: "Where today's BAJUS rate is read." },
      { name: "preparedBy / client / couple / weddingDate", type: "string", description: "Filled into the estimate. All can be typed in the form too." },
      { name: "validDays", type: "number", default: "15", description: "How long the estimate holds." },
      { name: "onChange", type: "(plan: BudgetPlan) => void", description: "Called with the whole plan: programs, guests, items, gold, buffer, sides." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Muslim: Biye and Bou-bhat", "Hindu: five programs, four more to add", "Guests from both families", "Extra programs added or removed", "Program share or food rate changed", "Item switched off", "Gold loading / live BAJUS / last known rate", "No gold", "Making charge under 8%", "Budget too small for the guests", "Bride's and groom's side totals", "Estimate: print, save as PDF, copy"],
    accessibility: [
      "Tradition, gold purity and buffer are radio groups; programs are toggle buttons with aria-pressed.",
      "Every field is labelled: the budget, each program's share slider and food rate, and each item's checkbox.",
      "Each program is an article named by its heading, with its guests and total in text.",
      "The money bar has a text label with every part, and a written legend.",
      "The gold rate line is a status region; warnings (making charge, too few guests) are role=alert.",
      "The estimate is a titled iframe holding a plain HTML document, so it reads and prints on its own.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 form called BiyeBudget for Bangladeshi weddings. The client gives only a total budget; the form plans the whole wedding.

Programs: Muslim = Biye (bride's side) and Bou-bhat / Walima reception (groom's side), with Gaye Holud, Akd and Mehendi to add. Hindu = Ashirbad, Gaye Holud, Rong khela (colour fest), Biye (bride's side) and Bou-bhat with Phulshojja (groom's side), with Patipatra / Paka dekha, Aiburobhat, the groom's Gaye Holud and Bashi biye to add; no beef on Hindu menus. Let the user add any other program.

Plan: set aside a share for the bride's gold, priced at today's BAJUS rate from /api/gold-price (8% making), and show how much it buys in bhori-ana-roti. Keep a buffer. Share the rest between the programs; in each, food share ÷ food cost a guest = guests to invite, counting both families (the barjatri at Biye, the bride's family at Bou-bhat), and split the rest over the usual Bangladeshi items (venue, stage, lighting, photos, bridal outfit and makeup, kazi, cards, holud dala, purohit, chhadnatala…), in English and Bangla. Shares, food rates and items can be changed; the total always equals the budget. Show the bride's and groom's side totals.

Output an estimated invoice for the client: number, date, valid until, programs with guests and items, gold, buffer, total in words; print, save as PDF, copy as text. Light and dark mode, labelled fields. Export the plan maths.`,
  },
  {
    slug: "cgpa-planner",
    name: "CGPA Target Planner",
    type: "chart",
    week: 12,
    addedOn: "2026-12-22",
    summary: "Your results and a target CGPA in: the GPA needed in every semester left, as a chart you can drag, on your own university's grading.",
    description:
      "A chart for university students in Bangladesh. Add the GPA of each finished semester (or only the CGPA) and a target, and it works out the GPA needed in every semester left, and what that means in real grades: 3.62 over five courses is 3 × A and 2 × A−. The chart shows each semester's GPA as a dot, the CGPA as a line, the target, and a shaded range of where the CGPA can still end. Drag a dot of a semester to come, or move it with the arrow keys, and the other semesters change to keep the target. It says plainly when a target is already safe or out of reach, with the highest CGPA still possible. Every university grades differently, so UGC's scale, AIUB, UIU and the NSU / BRAC / IUB scale are built in, and any other can be uploaded: a photo or screenshot of the grading table, a PDF, Word, Excel or CSV file, or pasted text. The table is read whatever its column order, shown for correction, then used. Results can be uploaded too, semester by semester or course by course with letter grades. Everything is read on the device. `planCgpa`, `gradeMix`, `readScale` and `readResults` are exported for use without the UI.",
    sourcePath: "src/components/gallery/cgpa-planner.tsx",
    extraSourcePaths: [
      "src/components/gallery/cgpa-planner-chart.tsx",
      "src/components/gallery/cgpa-planner-plan.ts",
      "src/components/gallery/cgpa-planner-upload.tsx",
      "src/components/gallery/cgpa-planner-import.ts",
      "src/components/gallery/document-converter-engine.ts",
    ],
    usage: `import { CgpaPlanner } from "@/components/gallery/cgpa-planner";

<CgpaPlanner
  defaultResults={[{ gpa: 3.1 }, { gpa: 3.25 }, { gpa: 3.4 }, { gpa: 3.3 }]}
  defaultSemesters={8}
  defaultTarget={3.5}
  defaultScale="ugc" // "nsu", "uiu", "aiub", or upload another
  onChange={(plan) => console.log(plan.status, plan.needed, plan.highest)}
/>`,
    props: [
      { name: "defaultResults", type: "{ gpa: number; credits?: number }[]", default: "[]", description: "Results so far, one a semester." },
      { name: "defaultKnown", type: "{ cgpa: number; credits: number; semesters: number }", description: "Start from the CGPA alone." },
      { name: "defaultSemesters", type: "number", default: "8", description: "Semesters in the whole degree, up to 16." },
      { name: "defaultTarget", type: "number", default: "3.5", description: "The CGPA to finish on." },
      { name: "defaultCredits", type: "number", default: "20", description: "Credits in a semester, unless one says otherwise." },
      { name: "defaultFixed", type: "Record<number, number>", description: "GPAs already decided for semesters to come, by semester number." },
      { name: "defaultCourses", type: "number", default: "5", description: "Courses in a semester, for the grades needed." },
      { name: "scales", type: "GradeScale[]", default: "SCALES", description: "Grading scales to choose from, each with its letters and points, best first." },
      { name: "defaultScale", type: "string", description: "Id of the scale to start on. Defaults to the first." },
      { name: "defaultUpload", type: `{ kind: "scale" | "results"; text: string }`, description: "Opens the upload panel with this text already read." },
      { name: "targets", type: "number[]", default: "[3, 3.25, 3.5, 3.75]", description: "Quick targets." },
      { name: "onChange", type: "(plan: CgpaPlan) => void", description: "Called with the plan: status, needed GPA, highest and lowest CGPA, and every semester." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Reachable", "Semesters fixed by you", "Out of reach, with the highest possible", "Already safe", "All semesters finished", "A GPA missing or too high", "Only the CGPA known", "Grading list uploaded and corrected", "Results uploaded", "File unreadable"],
    accessibility: [
      "Each open dot is a slider: arrow keys move it by 0.05, Page Up and Down by 0.25, Delete lets it go, and its value is read with the CGPA after it.",
      "The table under the chart holds every number and takes the same input, so the chart is never the only way in.",
      "The answer is a status region, so it is read out when a number changes.",
      "GPA and CGPA differ by shape as well as colour (dots and a line); the two colours were checked for colour blindness in both themes.",
      "File reading reports its progress in a status region and problems as alerts; the scale and entry pickers are labelled.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 chart called CgpaPlanner for university students in Bangladesh.

Input: the GPA (and credits) of each finished semester, or only the CGPA, plus the target CGPA and the number of semesters in the degree. Output: the GPA needed in every semester left, rounded up so the target is always met, and the same thing in real grades over n equal courses (3 × A and 2 × A−).

Chart (plain SVG, no library): a dot for each semester's GPA, a line for the CGPA, a dashed target line, and a shaded range from bare passes to top grades showing where the CGPA can still end. Dots of semesters to come can be dragged or moved with the arrow keys; the other semesters are worked out again to keep the target. Hover and focus show the numbers, and a table below holds all of them. Say clearly when the target is safe or out of reach, with the highest CGPA possible.

Grading: each university has its own. Build in UGC, AIUB, UIU and NSU / BRAC / IUB, and let students upload their own grading table (photo, PDF, Word, Excel, CSV or pasted text) whatever the column order, correct what was read, and use it. Let them upload results too, by semester or by course. Read files on the device only. Light and dark mode; colour-blind safe. Export the maths.`,
  },
  {
    slug: "new-year-wish",
    name: "New Year Wish 2027",
    type: "card",
    week: 12,
    addedOn: "2026-12-22",
    summary: "Type a name and send a link. It opens with their name in fireworks, a countdown to midnight, and the real show when 2027 begins.",
    description:
      "A New Year card you send as a link. Type who it is for, pick a message in Bangla or English (or write your own) and a sky, then copy the link or send it on WhatsApp. The link opens a full-screen page: a sealed wish, then a night sky over a Dhaka rooftop skyline and river, with the person's name written in sparks and a live countdown. At midnight on the reader's own clock the year bursts into the sky, then their name, then the fireworks keep going, mirrored in the water. The fireworks are drawn on one canvas without a library; the letters are traced from the font, so Bangla names work as well as English ones. The whole wish travels in the part of the link after the #, which browsers never send to a server, so no name or message is stored. The canvas rests when it is off screen or the tab is hidden, and with reduced motion it draws a still picture instead. `NewYearWishScene` shows a wish anywhere, `NewYearWishFromLink` reads one from the address, and `wishToHash` / `wishFromHash` make and read links.",
    sourcePath: "src/components/gallery/new-year-wish.tsx",
    extraSourcePaths: [
      "src/components/gallery/new-year-wish-scene.tsx",
      "src/components/gallery/new-year-wish-fireworks.ts",
      "src/components/gallery/new-year-wish-link.ts",
    ],
    usage: `import { NewYearWish } from "@/components/gallery/new-year-wish";

// Where people write a wish
<NewYearWish defaultLanguage="bn" year={2027} linkBase="/wish" />

// app/wish/page.tsx: the page the link opens
import { NewYearWishFromLink } from "@/components/gallery/new-year-wish-scene";

<main className="fixed inset-0">
  <NewYearWishFromLink makeHref="/" />
</main>`,
    props: [
      { name: "defaultTo / defaultFrom", type: "string", default: `""`, description: "The two names, up to 24 characters. Both can stay empty." },
      { name: "defaultLanguage", type: `"bn" | "en"`, default: `"bn"`, description: "Language of the wish, its digits and its ready messages." },
      { name: "defaultMessage", type: "number | string", default: "0", description: "A ready message by index, or your own words (up to 160 characters)." },
      { name: "defaultTheme", type: `"gold" | "rose" | "aqua"`, default: `"gold"`, description: "Colours of the sky and the sparks." },
      { name: "year", type: "number", default: "2027", description: "The year that is about to begin." },
      { name: "linkBase", type: "string", default: `"/wish"`, description: "The page that shows a wish." },
      { name: "defaultMoment", type: `"live" | "midnight"`, default: `"live"`, description: "What the preview starts on." },
      { name: "still", type: "boolean", default: "false", description: "A still preview, without moving fireworks." },
      { name: "onChange", type: "(wish: Wish) => void", description: "Called with the wish on every change." },
      { name: "className", type: "string", description: "Extra classes for the section." },
    ],
    states: ["Sealed", "Counting down", "Midnight", "After the new year has begun", "Bangla and English", "Three skies", "Own message", "No names", "Link cut short", "Reduced motion: a still picture"],
    accessibility: [
      "The canvas is decoration and hidden from screen readers; the name, countdown and message are real text in the right language.",
      "Until it is opened, only the cover can be reached; after that, only the wish.",
      "The countdown is a timer, so it can be read but is not announced every second.",
      "prefers-reduced-motion gets one still picture with no flashes, and the text appears in place.",
      "Messages, language and sky are radio groups; the result of copying is a status message.",
    ],
    prompt: `Build a reusable React 19 + TypeScript + Tailwind v4 card called NewYearWish. Someone types a name, picks a message in Bangla or English (or writes one) and a sky colour, and gets a link to send on WhatsApp.

The link opens a full-screen page: a sealed cover with the person's name and one button, then a night sky over a Dhaka rooftop skyline (water tanks, a mosque, a cable-stayed bridge, palms) and a river with a small boat. A rocket goes up and its sparks fly into the shape of their name, then fall. Below it: a live countdown to 1 January 2027 at midnight on the reader's own clock, the message and the sender's name. At midnight: the year in sparks, the name again, then fireworks reflected in the river.

Draw the fireworks on one canvas with no library, and trace the letters from the font so Bangla names work. Put the whole wish in the link after the # so nothing reaches a server, and handle links that are cut short. Rest the canvas off screen and in hidden tabs. With reduced motion, show a still picture. Calm and elegant, readable text over the sky, works from a small phone to a desktop.`,
  },
];

export function getComponent(slug: string) {
  return components.find((c) => c.slug === slug);
}

export function getNeighbours(slug: string) {
  const index = components.findIndex((c) => c.slug === slug);
  return {
    prev: index > 0 ? components[index - 1] : undefined,
    next: index >= 0 && index < components.length - 1 ? components[index + 1] : undefined,
  };
}

export function countByType(): Record<ComponentType, number> {
  const counts = Object.fromEntries(COMPONENT_TYPES.map((t) => [t, 0])) as Record<ComponentType, number>;
  for (const c of components) counts[c.type] += 1;
  return counts;
}

export function currentWeek() {
  return components.reduce((max, c) => Math.max(max, c.week), 1);
}
