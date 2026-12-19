import { NextResponse } from "next/server";
import {
  addGoal,
  addTransaction,
  contributeToGoal,
  deleteGoal,
  deleteTransaction,
  getFinanceState,
  reorderGoals,
  updateBudget,
  updateGoal,
  updateMonthlyIncome,
} from "@/lib/finance/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getFinanceState(), { headers: { "Cache-Control": "no-store" } });
}

type Body = {
  action?: string;
  id?: string;
  ids?: string[];
  description?: string;
  amount?: number;
  category?: string;
  type?: "income" | "expense";
  date?: string;
  limit?: number;
  goal?: string;
  name?: string;
  target?: number;
  saved?: number;
  accent?: string;
  targetDate?: string | null;
  note?: string | null;
};

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  try {
    switch (body.action) {
      case "add_transaction":
        await addTransaction({
          description: body.description ?? "",
          amount: Number(body.amount),
          category: body.category ?? "",
          type: body.type,
          date: body.date,
        });
        break;
      case "delete_transaction":
        if (!body.id) throw new Error("id is required");
        await deleteTransaction(body.id);
        break;
      case "update_budget":
        if (!body.category) throw new Error("category is required");
        await updateBudget(body.category, Number(body.limit));
        break;
      case "update_income":
        await updateMonthlyIncome(Number(body.amount));
        break;
      case "contribute_to_goal":
        if (!body.goal) throw new Error("goal is required");
        await contributeToGoal(body.goal, Number(body.amount));
        break;
      case "add_goal":
        await addGoal({
          name: body.name ?? "",
          target: Number(body.target),
          saved: body.saved !== undefined ? Number(body.saved) : 0,
          accent: body.accent,
          targetDate: body.targetDate ?? undefined,
          note: body.note ?? undefined,
        });
        break;
      case "update_goal":
        if (!body.id) throw new Error("id is required");
        await updateGoal({
          id: body.id,
          name: body.name,
          target: body.target !== undefined ? Number(body.target) : undefined,
          saved: body.saved !== undefined ? Number(body.saved) : undefined,
          accent: body.accent,
          targetDate: body.targetDate,
          note: body.note,
        });
        break;
      case "delete_goal":
        if (!body.id) throw new Error("id is required");
        await deleteGoal(body.id);
        break;
      case "reorder_goals":
        if (!Array.isArray(body.ids)) throw new Error("ids array is required");
        await reorderGoals(body.ids);
        break;
      default:
        return NextResponse.json({ error: `Unknown action "${body.action}"` }, { status: 400 });
    }
    return NextResponse.json(await getFinanceState());
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
