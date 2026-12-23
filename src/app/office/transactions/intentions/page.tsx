"use client";

import { Printer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { formatFullDateLabel, toManilaDateYYYYMMDD } from "@/lib/office/utils";

interface IntentionRow {
  donor: string;
  particulars: string;
}

interface IntentionData {
  date: string;
  time: string;
  slots: string[];
  thanksgiving: IntentionRow[];
  petitions: IntentionRow[];
  souls: IntentionRow[];
  allSouls: IntentionRow[];
}

export default function OfficePrintIntentionPage() {
  const [date, setDate] = useState(toManilaDateYYYYMMDD());
  const [selectedTime, setSelectedTime] = useState("");
  const [data, setData] = useState<IntentionData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (d: string, t: string) => {
    setError(null);
    try {
      const qs = new URLSearchParams({ date: d });
      if (t) qs.set("time", t);
      const res = await fetch(`/api/office/intentions?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed loading intentions.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading intentions.");
    }
  }, []);

  useEffect(() => {
    load(date, selectedTime);
  }, [date, selectedTime, load]);

  const renderGroup = (title: string, rows: IntentionRow[]) => (
    <div>
      <h3 className="mb-2 border-b border-chiseled pb-1 text-xs font-semibold uppercase tracking-wide text-umber">
        {title} ({rows.length})
      </h3>
      {rows.length === 0 ? (
        <p className="text-xs italic text-muted-stone">None recorded.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-parchment/70">
                <td className="w-3/5 py-1.5 pr-3">{r.particulars}</td>
                <td className="w-2/5 py-1.5 text-muted-stone">{r.donor}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="office-no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal tracking-[-0.02em] text-ink">
            Print Mass Intentions
          </h1>
          <p className="mt-1 text-sm text-muted-stone">
            Select a date and Mass schedule slot to generate the celebrant intention sheet.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          disabled={!selectedTime}
          className="inline-flex items-center gap-1.5 rounded-xl bg-umber px-5 py-2.5 text-sm font-semibold text-walnut-ink hover:bg-umber-hover"
        >
          <Printer className="h-4 w-4" />
          <span>Print Sheet</span>
        </button>
      </div>

      {error && (
        <div className="office-no-print rounded-xl border border-crimson/30 bg-crimson-wash px-4 py-3 text-sm text-crimson-deep">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <section className="office-no-print space-y-4 rounded-2xl border border-chiseled bg-paper p-5 shadow-xs">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-stone">Mass Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSelectedTime("");
              }}
              className="w-full rounded-xl border border-chiseled px-3 py-2 text-sm"
            />
          </label>
          <div>
            <div className="mb-2 text-xs font-medium text-muted-stone">Mass Time Slot</div>
            <div className="space-y-1.5">
              {(data?.slots || []).map((slot) => (
                <label
                  key={slot}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm ${
                    selectedTime === slot
                      ? "border-umber bg-brass-wash/60 font-semibold text-ink"
                      : "border-chiseled bg-paper text-ink-secondary hover:bg-travertine"
                  }`}
                >
                  <input
                    type="radio"
                    name="intentionSlot"
                    checked={selectedTime === slot}
                    onChange={() => setSelectedTime(slot)}
                    className="accent-umber"
                  />
                  <span className="tabular-nums">{slot}</span>
                </label>
              ))}
              {data && data.slots.length === 0 && (
                <p className="text-xs text-muted-stone">No Mass schedules configured for this date.</p>
              )}
            </div>
          </div>
        </section>

        <section className="office-print-sheet space-y-6 rounded-2xl border border-chiseled bg-paper p-6 shadow-xs sm:p-8">
          <div className="border-b border-chiseled pb-4 text-center">
            <div className="text-xs uppercase tracking-widest text-muted-stone">
              San Pedro Bautista Parish
            </div>
            <h2 className="mt-1 font-serif text-2xl font-medium text-ink">
              Mass Intentions Sheet
            </h2>
            <p className="mt-1 text-sm text-muted-stone">
              {formatFullDateLabel(date)}
              {selectedTime ? ` · ${selectedTime}` : " — Select a Mass time"}
            </p>
          </div>

          {!selectedTime ? (
            <p className="py-10 text-center text-sm text-muted-stone">
              Choose a Mass time slot on the left to load intentions.
            </p>
          ) : (
            <div className="space-y-6">
              {renderGroup("Thanksgiving", data?.thanksgiving || [])}
              {renderGroup("Petition and Others", data?.petitions || [])}
              {renderGroup("For the Souls", data?.souls || [])}
              {renderGroup("All Souls", data?.allSouls || [])}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
