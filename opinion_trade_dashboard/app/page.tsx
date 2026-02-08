"use client";

import { useMemo, useState } from "react";

type ScanResponse = {
  ok: boolean;
  minBothSides?: number;
  results?: Array<{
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
  error?: string;
};

function fmt(n: number | undefined) {
  if (typeof n !== "number" || !Number.isFinite(n)) return "-";
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

export default function Home() {
  const [topicIdsText, setTopicIdsText] = useState("75\n97");
  const [minBothSides, setMinBothSides] = useState(3000);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ScanResponse | null>(null);

  const topicIds = useMemo(() => {
    return topicIdsText
      .split(/[^0-9]+/g)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => Number.parseInt(x, 10))
      .filter((x) => Number.isFinite(x));
  }, [topicIdsText]);

  async function run() {
    setLoading(true);
    setData(null);
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ topicIds, minBothSides }),
      });
      const json = (await res.json()) as ScanResponse;
      setData(json);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen p-6 max-w-6xl mx-auto">
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-semibold">Opinion.trade — Bonus + Liquidity Scanner</h1>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="border rounded-lg p-4">
            <div className="font-medium mb-2">Topic IDs (one per line)</div>
            <textarea
              className="w-full h-40 border rounded p-2 font-mono"
              value={topicIdsText}
              onChange={(e) => setTopicIdsText(e.target.value)}
            />
          </div>

          <div className="border rounded-lg p-4 flex flex-col gap-3">
            <div className="font-medium">Filters</div>
            <label className="flex items-center gap-2">
              <span className="w-56">Min depth BOTH sides (bids+asks)</span>
              <input
                className="border rounded p-2 w-32 font-mono"
                type="number"
                value={minBothSides}
                onChange={(e) => setMinBothSides(Number(e.target.value))}
              />
            </label>
            <button
              className="bg-black text-white rounded px-4 py-2 w-fit disabled:opacity-50"
              onClick={run}
              disabled={loading || topicIds.length === 0}
            >
              {loading ? "Scanning…" : "Scan"}
            </button>

            <div className="text-sm text-gray-600">
              BONUS rule: incentiveFactor is an object (even {"{}"}) → BONUS. null/missing → no bonus.
            </div>
          </div>
        </div>

        {data && !data.ok && (
          <div className="border border-red-400 bg-red-50 text-red-800 rounded p-3">
            Error: {data.error}
          </div>
        )}

        {data?.ok && data.results && (
          <div className="flex flex-col gap-6">
            {data.results.map((r) => (
              <div key={r.topicId} className="border rounded-lg p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold">
                    Topic {r.topicId}: {r.title}
                  </div>
                  <div
                    className={
                      "px-2 py-1 rounded text-sm " +
                      (r.bonus ? "bg-green-100 text-green-900" : "bg-gray-100 text-gray-700")
                    }
                  >
                    {r.bonus ? "BONUS" : "NO BONUS"}
                  </div>
                </div>

                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="text-left border-b">
                        <th className="py-2 pr-2">Outcome</th>
                        <th className="py-2 pr-2">BONUS</th>
                        <th className="py-2 pr-2">Bid depth</th>
                        <th className="py-2 pr-2">Ask depth</th>
                        <th className="py-2 pr-2">Both ≥ {data.minBothSides}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.outcomes.map((o) => (
                        <tr key={o.topicId} className="border-b last:border-b-0">
                          <td className="py-2 pr-2 font-medium">
                            {o.title} <span className="text-gray-500">({o.topicId})</span>
                          </td>
                          <td className="py-2 pr-2">
                            <span
                              className={
                                "px-2 py-1 rounded text-xs " +
                                (o.bonus
                                  ? "bg-green-100 text-green-900"
                                  : "bg-gray-100 text-gray-700")
                              }
                            >
                              {o.bonus ? "BONUS" : "NO"}
                            </span>
                          </td>
                          <td className="py-2 pr-2 font-mono">{fmt(o.yesDepth?.bidValue)}</td>
                          <td className="py-2 pr-2 font-mono">{fmt(o.yesDepth?.askValue)}</td>
                          <td className="py-2 pr-2">
                            {o.yesDepth ? (
                              <span
                                className={
                                  "px-2 py-1 rounded text-xs " +
                                  (o.yesDepth.bothSidesOk
                                    ? "bg-green-100 text-green-900"
                                    : "bg-yellow-100 text-yellow-900")
                                }
                              >
                                {o.yesDepth.bothSidesOk ? "OK" : "LOW"}
                              </span>
                            ) : (
                              <span className="text-gray-400">n/a</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
