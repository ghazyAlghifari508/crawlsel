import type {
  DesignReviewOverrides,
  ParsingConflict,
} from "~/features/templates/types/design-review";
import {
  isSafeBoxShadow,
  isSafeColor,
  isSafeRadius,
  isSafeSpacingShorthand,
} from "~/lib/css-safety";

export type ReviewTab =
  "colors" | "typography" | "spacing" | "shapes" | "surfaces" | "components" | "conflicts";

export type ReviewEditTarget =
  | {
      category: "color";
      id: string;
      name: string;
      role: string;
      group: string;
      usage: string;
      resolvedValue: string;
      authoredValue: string;
      hasOverride: boolean;
    }
  | {
      category: "typography";
      id: string;
      name: string;
      role: string;
      usage: string;
      hasOverride: boolean;
    }
  | {
      category: "spacing" | "shape" | "elevation";
      id: string;
      name: string;
      usage: string;
      resolvedValue: string;
      authoredValue: string;
      hasOverride: boolean;
    }
  | {
      category: "surface";
      id: string;
      name: string;
      usage: string;
      hasOverride: boolean;
    }
  | {
      category: "component";
      id: string;
      name: string;
      description: string;
      hasOverride: boolean;
    }
  | {
      category: "conflict";
      conflict: ParsingConflict;
      selectedValue: string;
      note: string;
      hasOverride: boolean;
    };

export type ReviewEditSavePayload =
  | {
      category: "color";
      id: string;
      displayName?: string;
      role?: string;
      group?: string;
      usage?: string;
      resolvedValue?: string;
    }
  | { category: "typography"; id: string; name?: string; role?: string; usage?: string }
  | {
      category: "spacing" | "shape" | "elevation";
      id: string;
      name?: string;
      usage?: string;
      resolvedValue?: string;
    }
  | { category: "surface"; id: string; name?: string; usage?: string }
  | { category: "component"; id: string; name?: string; description?: string }
  | { category: "conflict"; conflictId: string; selectedValue: string; note?: string };

export function validateReviewCssOverride(
  category: ReviewEditTarget["category"],
  cssVal: string,
): string | null {
  if (!cssVal) return null;
  if (category === "color" && !isSafeColor(cssVal)) {
    return "Enter a valid CSS color value (for example hex, rgb, hsl, or oklch).";
  }
  if (category === "spacing" && !isSafeSpacingShorthand(cssVal)) {
    return "Enter a valid CSS spacing length value.";
  }
  if (category === "shape" && !isSafeRadius(cssVal)) {
    return "Enter a valid CSS border-radius value.";
  }
  if (category === "elevation" && !isSafeBoxShadow(cssVal)) {
    return "Enter a valid CSS box-shadow value.";
  }
  return null;
}

function upsertById<T extends { targetId: string }>(list: readonly T[] | undefined, entry: T): T[] {
  return [...(list ?? []).filter((item) => item.targetId !== entry.targetId), entry];
}

export function applyReviewSave(
  prev: DesignReviewOverrides,
  payload: ReviewEditSavePayload,
): DesignReviewOverrides {
  if (payload.category === "color") {
    return {
      ...prev,
      colorOverrides: upsertById(prev.colorOverrides, {
        targetId: payload.id,
        displayName: payload.displayName,
        role: payload.role,
        group: payload.group,
        usage: payload.usage,
        resolvedValue: payload.resolvedValue,
        status: "active",
      }),
    };
  }
  if (payload.category === "typography") {
    return {
      ...prev,
      typographyOverrides: upsertById(prev.typographyOverrides, {
        targetId: payload.id,
        name: payload.name,
        role: payload.role,
        usage: payload.usage,
        status: "active",
      }),
    };
  }
  if (payload.category === "spacing") {
    return {
      ...prev,
      spacingOverrides: upsertById(prev.spacingOverrides, {
        targetId: payload.id,
        name: payload.name,
        usage: payload.usage,
        resolvedValue: payload.resolvedValue,
        status: "active",
      }),
    };
  }
  if (payload.category === "shape") {
    return {
      ...prev,
      shapeOverrides: upsertById(prev.shapeOverrides, {
        targetId: payload.id,
        name: payload.name,
        usage: payload.usage,
        resolvedValue: payload.resolvedValue,
        status: "active",
      }),
    };
  }
  if (payload.category === "surface") {
    return {
      ...prev,
      surfaceOverrides: upsertById(prev.surfaceOverrides, {
        targetId: payload.id,
        name: payload.name,
        usage: payload.usage,
        status: "active",
      }),
    };
  }
  if (payload.category === "elevation") {
    return {
      ...prev,
      elevationOverrides: upsertById(prev.elevationOverrides, {
        targetId: payload.id,
        name: payload.name,
        usage: payload.usage,
        resolvedValue: payload.resolvedValue,
        status: "active",
      }),
    };
  }
  if (payload.category === "component") {
    return {
      ...prev,
      componentOverrides: upsertById(prev.componentOverrides, {
        targetId: payload.id,
        name: payload.name,
        description: payload.description,
        status: "active",
      }),
    };
  }
  if (payload.category === "conflict") {
    return {
      ...prev,
      conflictResolutions: [
        ...(prev.conflictResolutions ?? []).filter((r) => r.conflictId !== payload.conflictId),
        {
          conflictId: payload.conflictId,
          selectedValue: payload.selectedValue,
          note: payload.note,
        },
      ],
      resolvedConflictIds: [...new Set([...(prev.resolvedConflictIds ?? []), payload.conflictId])],
    };
  }
  return prev;
}

export function applyReviewReset(
  prev: DesignReviewOverrides,
  target: ReviewEditTarget,
): DesignReviewOverrides {
  if (target.category === "color") {
    return {
      ...prev,
      colorOverrides: prev.colorOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "typography") {
    return {
      ...prev,
      typographyOverrides: prev.typographyOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "spacing") {
    return {
      ...prev,
      spacingOverrides: prev.spacingOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "shape") {
    return {
      ...prev,
      shapeOverrides: prev.shapeOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "surface") {
    return {
      ...prev,
      surfaceOverrides: prev.surfaceOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "elevation") {
    return {
      ...prev,
      elevationOverrides: prev.elevationOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "component") {
    return {
      ...prev,
      componentOverrides: prev.componentOverrides?.filter((x) => x.targetId !== target.id),
    };
  }
  if (target.category === "conflict") {
    return {
      ...prev,
      conflictResolutions: prev.conflictResolutions?.filter(
        (x) => x.conflictId !== target.conflict.id,
      ),
      resolvedConflictIds: prev.resolvedConflictIds?.filter((id) => id !== target.conflict.id),
    };
  }
  return prev;
}
