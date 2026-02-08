import { NextResponse } from "next/server";

export const runtime = "nodejs";

const PROXY_BASE = "https://proxy.opinion.trade:8443/api/bsc/api";

type DepthSide = Array<[string, string]>; // [price, quantity]

type Topic = {
  topicId: number;
  title?: string;
  titleShort?: string;
  incentiveFactor?: Record<string, unknown> | null;
  childList?: Topic[];
  questionId?: string;
  yesPos?: string;
  noPos?: string;
  status?: number;
};

type MutilResponse = {
  errno: number;
  errmsg?: string;
  result?: Topic;
};

type DepthResponse = {
  errno: number;
  errmsg?: string;
  result?: {
    asks?: DepthSide;
    bids?: DepthSide;
  };
};

function isBonus(incentiveFactor: unknown): boolean {
  // Rule (per Dmitry): {} means BONUS; null/missing means NO BONUS.
  // Treat any non-null object as BONUS, even if empty.
  return typeof incentiveFactor === "object" && incentiveFactor !== null;
}

function sumNotional(side: DepthSide | undefined): number {
  if (!side?.length) return 0;
  let total = 0;
  for (const [priceStr, qtyStr] of side) {
    const p = Number.parseFloat(priceStr);
    const q = Number.parseFloat(qtyStr);
    if (!Number.isFinite(p) || !Number.isFinite(q)) continue;
    total += p * q;
  }
  return total;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    // avoid caching across deploys/requests
    cache: "no-store",
    headers: {
      accept: "application/json",
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} for ${url}`);
  }
  return (await res.json()) as T;
}

async function fetchTopicMutil(topicId: number): Promise<Topic> {
  const url = `${PROXY_BASE}/v2/topic/mutil/${topicId}`;
  const data = await fetchJson<MutilResponse>(url);
  if (data.errno !== 0 || !data.result) {
    throw new Error(`topic/mutil errno=${data.errno} ${data.errmsg || ""}`);
  }
  return data.result;
}

async function fetchDepth(params: {
  question_id: string;
  symbol: string;
  symbol_types: 0 | 1;
}): Promise<{ bidValue: number; askValue: number }> {
  const qs = new URLSearchParams({
    question_id: params.question_id,
    symbol: params.symbol,
    symbol_types: String(params.symbol_types),
  });

  const url = `${PROXY_BASE}/v2/order/market/depth?${qs.toString()}`;
  const data = await fetchJson<DepthResponse>(url);
  if (data.errno !== 0 || !data.result) {
    throw new Error(`order/market/depth errno=${data.errno} ${data.errmsg || ""}`);
  }

  const askValue = sumNotional(data.result.asks);
  const bidValue = sumNotional(data.result.bids);
  return { askValue, bidValue };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      topicIds?: number[];
      minBothSides?: number;
    };

    const topicIds = Array.isArray(body.topicIds) ? body.topicIds : [];
    const minBothSides =
      typeof body.minBothSides === "number" && Number.isFinite(body.minBothSides)
        ? body.minBothSides
        : 3000;

    const results = [] as Array<{
      topicId: number;
      title: string;
      bonus: boolean;
      outcomes: Array<{
        topicId: number;
        title: string;
        bonus: boolean;
        yesDepth?: { bidValue: number; askValue: number; bothSidesOk: boolean };
      }>;
    }>;

    for (const topicId of topicIds) {
      const root = await fetchTopicMutil(topicId);

      const outcomes: Topic[] = root.childList?.length ? root.childList : [root];

      const mappedOutcomes = [] as Array<{
        topicId: number;
        title: string;
        bonus: boolean;
        yesDepth?: { bidValue: number; askValue: number; bothSidesOk: boolean };
      }>;

      for (const o of outcomes) {
        const bonus = isBonus(o.incentiveFactor);
        const title = o.titleShort || o.title || `topic ${o.topicId}`;

        // Liquidity check via order book depth for YES token (bids+asks).
        // Params from bundle: symbol_types=+(type!==YES) => YES => 0
        if (o.questionId && o.yesPos) {
          try {
            const yesDepth = await fetchDepth({
              question_id: o.questionId,
              symbol: o.yesPos,
              symbol_types: 0,
            });
            mappedOutcomes.push({
              topicId: o.topicId,
              title,
              bonus,
              yesDepth: {
                ...yesDepth,
                bothSidesOk: yesDepth.bidValue >= minBothSides && yesDepth.askValue >= minBothSides,
              },
            });
          } catch {
            mappedOutcomes.push({ topicId: o.topicId, title, bonus });
          }
        } else {
          mappedOutcomes.push({ topicId: o.topicId, title, bonus });
        }
      }

      results.push({
        topicId: root.topicId,
        title: root.titleShort || root.title || `topic ${root.topicId}`,
        bonus: isBonus(root.incentiveFactor),
        outcomes: mappedOutcomes,
      });
    }

    return NextResponse.json({ ok: true, minBothSides, results });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
