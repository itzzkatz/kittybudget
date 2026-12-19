import {
  addBuilderTransaction,
  addPlanNote,
  addWidget,
  clearBuilderWorkspace,
  configureLayout,
  contributeToBuilderGoal,
  createSavingsGoal,
  deleteBudgetCategory,
  deleteBuilderTransaction,
  deletePlanNote,
  deleteSavingsGoal,
  getBuilderWorkspaceState,
  hydrateBuilderWorkspace,
  removeWidget,
  reorderBuilderGoals,
  sanitizeWorkspaceId,
  setWorkspaceProfile,
  togglePlanNote,
  updateSavingsGoal,
  upsertBudgetCategory,
  type BuilderWidgetType,
  type BuilderWorkspace,
} from "@/lib/builder/store";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "kb_ws_id";

function parseCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function resolveWorkspaceId(request: Request): { wsId: string; isNew: boolean } {
  const fromHeader = request.headers.get("x-workspace-id");
  const fromCookie = parseCookie(request.headers.get("cookie"), COOKIE_NAME);
  const candidate = fromHeader || fromCookie;
  if (candidate && sanitizeWorkspaceId(candidate) !== "default") {
    return { wsId: sanitizeWorkspaceId(candidate), isNew: !fromCookie };
  }
  const generated = "ws_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  return { wsId: generated, isNew: true };
}

function jsonWithCookie(data: unknown, wsId: string, setCookie: boolean, status = 200) {
  const res = NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "x-workspace-id": wsId },
  });
  if (setCookie) {
    res.cookies.set(COOKIE_NAME, wsId, {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
      httpOnly: false,
    });
  }
  return res;
}

export async function GET(request: Request) {
  const { wsId, isNew } = resolveWorkspaceId(request);
  const state = await getBuilderWorkspaceState(wsId);
  return jsonWithCookie(state, wsId, isNew);
}

export async function PUT(request: Request) {
  const { wsId, isNew } = resolveWorkspaceId(request);
  try {
    const body = (await request.json()) as Partial<BuilderWorkspace>;
    const state = await hydrateBuilderWorkspace(wsId, body);
    return jsonWithCookie(state, wsId, isNew);
  } catch (error) {
    return jsonWithCookie(
      { error: error instanceof Error ? error.message : String(error) },
      wsId,
      isNew,
      400,
    );
  }
}

type PostBody = {
  action?: string;
  id?: string;
  ids?: string[];
  widget?: string;
  span?: 1 | 2;
  position?: number;
  order?: BuilderWidgetType[];
  spans?: Partial<Record<BuilderWidgetType, 1 | 2>>;
  collapsed?: Partial<Record<BuilderWidgetType, boolean>>;
  splitRatio?: number;
  swapped?: boolean;
  title?: string;
  monthlyIncome?: number;
  currency?: string;
  focusSummary?: string;
  name?: string;
  target?: number;
  saved?: number;
  accent?: string;
  targetDate?: string | null;
  note?: string | null;
  goal?: string;
  amount?: number;
  category?: string;
  limit?: number;
  spent?: number;
  color?: string;
  description?: string;
  type?: "income" | "expense";
  date?: string;
  text?: string;
  tag?: string;
  done?: boolean;
};

export async function POST(request: Request) {
  const { wsId, isNew } = resolveWorkspaceId(request);
  let body: PostBody;
  try {
    body = (await request.json()) as PostBody;
  } catch {
    return jsonWithCookie({ error: "Invalid JSON body" }, wsId, isNew, 400);
  }
  try {
    let out: { state: unknown };
    switch (body.action) {
      case "set_profile":
        out = await setWorkspaceProfile(wsId, {
          title: body.title,
          monthlyIncome: body.monthlyIncome,
          currency: body.currency,
          focusSummary: body.focusSummary,
        });
        break;
      case "add_widget":
        if (!body.widget) throw new Error("live card is required");
        out = await addWidget(wsId, body.widget, { span: body.span, position: body.position });
        break;
      case "remove_widget":
        if (!body.widget) throw new Error("live card is required");
        out = await removeWidget(wsId, body.widget);
        break;
      case "configure_layout":
        out = await configureLayout(wsId, {
          order: body.order,
          spans: body.spans,
          collapsed: body.collapsed,
          splitRatio: body.splitRatio,
          swapped: body.swapped,
        });
        break;
      case "create_goal":
        out = await createSavingsGoal(wsId, {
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
        out = await updateSavingsGoal(wsId, {
          id: body.id,
          name: body.name,
          target: body.target !== undefined ? Number(body.target) : undefined,
          saved: body.saved !== undefined ? Number(body.saved) : undefined,
          accent: body.accent,
          targetDate: body.targetDate,
          note: body.note,
        });
        break;
      case "contribute_to_goal":
        if (!body.goal) throw new Error("goal is required");
        out = await contributeToBuilderGoal(wsId, body.goal, Number(body.amount));
        break;
      case "delete_goal":
        if (!body.id) throw new Error("id is required");
        out = await deleteSavingsGoal(wsId, body.id);
        break;
      case "reorder_goals":
        if (!Array.isArray(body.ids)) throw new Error("ids array is required");
        out = await reorderBuilderGoals(wsId, body.ids);
        break;
      case "upsert_budget":
        out = await upsertBudgetCategory(wsId, {
          category: body.category ?? "",
          limit: Number(body.limit),
          spent: body.spent !== undefined ? Number(body.spent) : undefined,
          color: body.color,
        });
        break;
      case "delete_budget":
        if (!body.id && !body.category) throw new Error("id or category is required");
        out = await deleteBudgetCategory(wsId, body.id ?? body.category ?? "");
        break;
      case "add_transaction":
        out = await addBuilderTransaction(wsId, {
          description: body.description ?? "",
          amount: Number(body.amount),
          category: body.category ?? "",
          type: body.type,
          date: body.date,
        });
        break;
      case "delete_transaction":
        if (!body.id) throw new Error("id is required");
        out = await deleteBuilderTransaction(wsId, body.id);
        break;
      case "add_note":
        out = await addPlanNote(wsId, {
          text: body.text ?? "",
          tag: body.tag,
          done: body.done,
        });
        break;
      case "toggle_note":
        if (!body.id) throw new Error("id is required");
        out = await togglePlanNote(wsId, body.id);
        break;
      case "delete_note":
        if (!body.id) throw new Error("id is required");
        out = await deletePlanNote(wsId, body.id);
        break;
      case "clear_workspace":
        out = await clearBuilderWorkspace(wsId);
        break;
      default:
        return jsonWithCookie({ error: `Unknown action "${body.action}"` }, wsId, isNew, 400);
    }
    return jsonWithCookie(out.state, wsId, isNew);
  } catch (error) {
    return jsonWithCookie(
      { error: error instanceof Error ? error.message : String(error) },
      wsId,
      isNew,
      400,
    );
  }
}
