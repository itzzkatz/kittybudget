"use client";

import KittyOfficeChat from "@/components/kitty-office-chat";
import { useMemo } from "react";

export default function BuilderChat({
  workspaceId,
  onRunningChange,
  onReplyDone,
  queuedPrompt,
  onQueuedPromptConsumed,
}: {
  workspaceId: string;
  onRunningChange: (running: boolean) => void;
  onReplyDone: () => void;
  queuedPrompt: string | null;
  onQueuedPromptConsumed: () => void;
}) {
  const bodyExtra = useMemo(() => ({ workspaceId }), [workspaceId]);

  return (
    <KittyOfficeChat
      endpoint="/api/builder-chat"
      bodyExtra={bodyExtra}
      brandSubtitle="KittyBudget Studio"
      welcomeTitle="Design your KittyBudget ♡"
      welcomeDescription="Tell me your income, expenses, or savings goals — I'll reply with OpenUI insights and build your movable live cards below."
      placeholder="Tell Kitty your income, bills, or savings goals…"
      toolRunningLabel="Kitty is building your custom canvas…"
      onRunningChange={onRunningChange}
      onReplyDone={onReplyDone}
      queuedPrompt={queuedPrompt}
      onQueuedPromptConsumed={onQueuedPromptConsumed}
    />
  );
}
