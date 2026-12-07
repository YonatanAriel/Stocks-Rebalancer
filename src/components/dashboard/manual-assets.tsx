"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2, Check, X } from "lucide-react";
import { addManualAsset, updateManualAsset, deleteAsset } from "@/actions/portfolio";
import { Input } from "@/components/ui/input";
import type { Asset } from "@/lib/types";

const ils = (n: number) => `₪${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

/**
 * Values the site cannot look up (pension, keren hishtalmut...). They are typed in by hand, always labelled
 * "manual", counted in net worth, and never part of the rebalancing maths.
 */
export function ManualAssetsPanel({
  portfolioId,
  assets,
  securitiesValue,
}: {
  portfolioId: string;
  assets: Asset[];
  /** Live value of all securities (ON and OFF), excluding manual assets. */
  securitiesValue: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const manualTotal = assets.reduce((sum, a) => sum + (a.manual_value ?? 0), 0);

  const run = (task: () => Promise<unknown>, done?: string) =>
    startTransition(async () => {
      try {
        await task();
        if (done) toast.success(done);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Something went wrong");
      }
    });

  const submitAdd = () => {
    const amount = Number(value.replace(/,/g, ""));
    if (!label.trim() || !Number.isFinite(amount) || amount < 0) {
      toast.error("Enter a label and a value in ₪");
      return;
    }
    run(async () => {
      await addManualAsset(portfolioId, label, amount);
      setLabel("");
      setValue("");
    }, "Manual asset added");
  };

  const submitEdit = (id: string) => {
    const amount = Number(editValue.replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error("Enter a valid value in ₪");
      return;
    }
    run(async () => {
      await updateManualAsset(id, { valueIls: amount });
      setEditingId(null);
    }, "Value updated");
  };

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <div className="text-[10px] uppercase font-black tracking-widest text-muted-foreground">Net worth (all holdings + manual)</div>
        <div className="text-2xl font-black font-mono text-primary">{ils(securitiesValue + manualTotal)}</div>
        <div className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground opacity-70">
          Holdings {ils(securitiesValue)} · Manual {ils(manualTotal)}
        </div>
      </div>

      <div className="space-y-2">
        {assets.length === 0 && (
          <p className="text-xs text-muted-foreground">No manual assets yet. Add pension, keren hishtalmut or anything else the site cannot price.</p>
        )}
        {assets.map((a) => (
          <div key={a.id} className="flex items-center gap-3 border border-border bg-background/50 p-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-black uppercase tracking-tight">{a.name}</span>
                <span className="text-[8px] text-primary font-black uppercase tracking-widest">manual</span>
              </div>
              {a.manual_value_at && (
                <div className="text-[9px] uppercase tracking-widest text-muted-foreground opacity-60">
                  as of {new Date(a.manual_value_at).toLocaleDateString()}
                </div>
              )}
            </div>
            {editingId === a.id ? (
              <>
                <Input
                  autoFocus
                  inputMode="decimal"
                  value={editValue}
                  onChange={(e) => setEditValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitEdit(a.id)}
                  className="h-8 w-28 rounded-none text-right font-mono"
                />
                <button type="button" disabled={pending} onClick={() => submitEdit(a.id)} className="p-1 hover:text-primary" title="Save"><Check className="h-4 w-4" /></button>
                <button type="button" onClick={() => setEditingId(null)} className="p-1 hover:text-primary" title="Cancel"><X className="h-4 w-4" /></button>
              </>
            ) : (
              <>
                <span className="font-mono text-sm font-black">{ils(a.manual_value ?? 0)}</span>
                <button type="button" onClick={() => { setEditingId(a.id); setEditValue(String(a.manual_value ?? 0)); }} className="p-1 hover:text-primary" title="Update value"><Pencil className="h-4 w-4" /></button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => window.confirm(`Remove "${a.name}"?`) && run(() => deleteAsset(a.id), "Removed")}
                  className="p-1 hover:text-red-400"
                  title="Remove"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          submitAdd();
        }}
      >
        <div className="text-[10px] uppercase font-black tracking-widest text-muted-foreground">Add manual asset</div>
        <Input placeholder="Label (e.g. Pension)" maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} className="rounded-none" />
        <div className="flex gap-2">
          <Input placeholder="Value in ₪" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="rounded-none font-mono" />
          <button
            type="submit"
            disabled={pending}
            className="border border-primary/50 px-4 text-[10px] font-black uppercase tracking-widest text-primary hover:bg-primary/10 disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </form>
    </div>
  );
}
