"use client";

import type { ComponentType } from "react";
import { OrbitLoaderCard, OrbitLoaderPlayground, OrbitLoaderStates } from "./orbit-loader-demo";
import {
  HoldToConfirmButtonCard,
  HoldToConfirmButtonPlayground,
  HoldToConfirmButtonStates,
} from "./hold-to-confirm-button-demo";
import { SignalInputCard, SignalInputPlayground, SignalInputStates } from "./signal-input-demo";
import {
  ConversationalFormCard,
  ConversationalFormPlayground,
  ConversationalFormStates,
} from "./conversational-form-demo";
import { DynamicIslandNavCard, DynamicIslandNavPlayground, DynamicIslandNavStates } from "./dynamic-island-nav-demo";
import { FlipInvitationCard, FlipInvitationPlayground, FlipInvitationStates } from "./flip-invitation-demo";
import { DayNightMapCard, DayNightMapPlayground, DayNightMapStates } from "./day-night-map-demo";
import { EmiCalculatorCard, EmiCalculatorPlayground, EmiCalculatorStates } from "./emi-calculator-demo";
import { PhotoResizerCard, PhotoResizerPlayground, PhotoResizerStates } from "./photo-resizer-demo";
import { SunCompassCard, SunCompassPlayground, SunCompassStates } from "./sun-compass-demo";
import { MoodEmojiCard, MoodEmojiPlayground, MoodEmojiStates } from "./mood-emoji-demo";
import { StudyRoutineCard, StudyRoutinePlayground, StudyRoutineStates } from "./study-routine-demo";
import {
  DocumentConverterCard,
  DocumentConverterPlayground,
  DocumentConverterStates,
} from "./document-converter-demo";
import { QrStudioCard, QrStudioPlayground, QrStudioStates } from "./qr-studio-demo";
import { GoldPriceCard, GoldPricePlayground, GoldPriceStates } from "./gold-price-demo";
import { LeavePlannerCard, LeavePlannerPlayground, LeavePlannerStates } from "./leave-planner-demo";
import { CashOutChargeCard, CashOutChargePlayground, CashOutChargeStates } from "./cash-out-charge-demo";
import { BiyeBudgetCard, BiyeBudgetPlayground, BiyeBudgetStates } from "./biye-budget-demo";
import { CgpaPlannerCard, CgpaPlannerPlayground, CgpaPlannerStates } from "./cgpa-planner-demo";
import { NewYearWishCard, NewYearWishPlayground, NewYearWishStates } from "./new-year-wish-demo";
import { GhostSnakeCard, GhostSnakePlayground, GhostSnakeStates } from "./ghost-snake-demo";
import { CommandPaletteCard, CommandPalettePlayground, CommandPaletteStates } from "./command-palette-demo";
import { ReceiptCardCard, ReceiptCardPlayground, ReceiptCardStates } from "./receipt-card-demo";
import {
  MorphingAreaChartCard,
  MorphingAreaChartPlayground,
  MorphingAreaChartStates,
} from "./morphing-area-chart-demo";

type DemoView = "playground" | "states" | "card";

const DEMOS: Record<string, Record<DemoView, ComponentType>> = {
  "orbit-loader": { playground: OrbitLoaderPlayground, states: OrbitLoaderStates, card: OrbitLoaderCard },
  "signal-input": { playground: SignalInputPlayground, states: SignalInputStates, card: SignalInputCard },
  "hold-to-confirm-button": {
    playground: HoldToConfirmButtonPlayground,
    states: HoldToConfirmButtonStates,
    card: HoldToConfirmButtonCard,
  },
  "morphing-area-chart": {
    playground: MorphingAreaChartPlayground,
    states: MorphingAreaChartStates,
    card: MorphingAreaChartCard,
  },
  "command-palette": { playground: CommandPalettePlayground, states: CommandPaletteStates, card: CommandPaletteCard },
  "receipt-card": { playground: ReceiptCardPlayground, states: ReceiptCardStates, card: ReceiptCardCard },
  "dynamic-island-nav": {
    playground: DynamicIslandNavPlayground,
    states: DynamicIslandNavStates,
    card: DynamicIslandNavCard,
  },
  "conversational-form": {
    playground: ConversationalFormPlayground,
    states: ConversationalFormStates,
    card: ConversationalFormCard,
  },
  "flip-invitation": { playground: FlipInvitationPlayground, states: FlipInvitationStates, card: FlipInvitationCard },
  "day-night-map": { playground: DayNightMapPlayground, states: DayNightMapStates, card: DayNightMapCard },
  "ghost-snake": { playground: GhostSnakePlayground, states: GhostSnakeStates, card: GhostSnakeCard },
  "emi-calculator": { playground: EmiCalculatorPlayground, states: EmiCalculatorStates, card: EmiCalculatorCard },
  "photo-resizer": { playground: PhotoResizerPlayground, states: PhotoResizerStates, card: PhotoResizerCard },
  "sun-compass": { playground: SunCompassPlayground, states: SunCompassStates, card: SunCompassCard },
  "mood-emoji": { playground: MoodEmojiPlayground, states: MoodEmojiStates, card: MoodEmojiCard },
  "study-routine": { playground: StudyRoutinePlayground, states: StudyRoutineStates, card: StudyRoutineCard },
  "document-converter": {
    playground: DocumentConverterPlayground,
    states: DocumentConverterStates,
    card: DocumentConverterCard,
  },
  "qr-studio": { playground: QrStudioPlayground, states: QrStudioStates, card: QrStudioCard },
  "gold-price": { playground: GoldPricePlayground, states: GoldPriceStates, card: GoldPriceCard },
  "leave-planner": { playground: LeavePlannerPlayground, states: LeavePlannerStates, card: LeavePlannerCard },
  "cash-out-charge": { playground: CashOutChargePlayground, states: CashOutChargeStates, card: CashOutChargeCard },
  "biye-budget": { playground: BiyeBudgetPlayground, states: BiyeBudgetStates, card: BiyeBudgetCard },
  "cgpa-planner": { playground: CgpaPlannerPlayground, states: CgpaPlannerStates, card: CgpaPlannerCard },
  "new-year-wish": { playground: NewYearWishPlayground, states: NewYearWishStates, card: NewYearWishCard },
};

/** Client-side lookup so server pages can render a demo by slug. */
export function Demo({ slug, view }: { slug: string; view: DemoView }) {
  const Component = DEMOS[slug]?.[view];
  if (!Component) return null;
  return <Component />;
}
