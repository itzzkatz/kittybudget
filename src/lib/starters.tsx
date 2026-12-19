import { BowIcon, HeartIcon, StarIcon } from "@/components/sanrio-icons";

// Kitty bow logo for both themes.
export const KITTY_LOGO = "/kitty-bow.svg";

export const STARTERS = [
  {
    displayText: "Show my spending breakdown this month",
    prompt: "Show my spending breakdown this month",
    icon: <StarIcon size={16} />,
  },
  {
    displayText: "Am I over budget anywhere?",
    prompt: "Am I over budget anywhere?",
    icon: <BowIcon size={14} />,
  },
  {
    displayText: "Log a $6.50 strawberry matcha at Boba Cat",
    prompt: "Log a $6.50 strawberry matcha at Boba Cat under Dining & Boba",
    icon: <HeartIcon size={16} />,
  },
  {
    displayText: "How close am I to my Tokyo Puroland goal?",
    prompt: "How close am I to my Tokyo Sanrio Puroland Trip savings goal?",
    icon: <StarIcon size={16} color="#C6A8FF" />,
  },
];
