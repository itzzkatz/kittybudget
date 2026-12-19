"use client";

import KittyOfficeChat from "@/components/kitty-office-chat";

export default function CloudChat({ onReplyDone }: { onReplyDone: () => void }) {
  return (
    <KittyOfficeChat
      endpoint="/api/chat"
      brandSubtitle="KittyBudget Desk"
      welcomeTitle="Hi! I'm Office Kitty ♡"
      welcomeDescription="Ask me about your spending, budgets, or savings goals — I'll reply with live OpenUI charts & cards and update your tracker below."
      placeholder="Ask Kitty about your spending, budgets, or goals…"
      toolRunningLabel="Kitty is updating your finance tracker…"
      onReplyDone={onReplyDone}
    />
  );
}
