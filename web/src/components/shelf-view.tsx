import type { ShelfSlot } from "@/lib/shelf-slots";

/** The front of one rack: shelf 1 at the bottom, with the boxes in each bin. */
export function ShelfView({
  rack,
  slots,
  mark,
  onPick,
}: {
  rack: string;
  slots: ShelfSlot[];
  /** A bin code to point out. */
  mark?: string;
  onPick?: (code: string) => void;
}) {
  const shelves = [...new Set(slots.map((s) => s.shelf))].sort((a, b) => b - a);
  const bins = Math.max(1, ...slots.map((s) => s.bin));

  return (
    <div className="space-y-2 rounded-md border p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-900">Shelves of {rack}</p>
        <p className="flex gap-3 text-[11px] text-slate-600">
          <span className="text-green-700">■ Checked in</span>
          <span className="text-amber-600">■ Waiting for check-in</span>
          <span className="text-slate-500">■ Stock without box codes</span>
        </p>
      </div>
      <div className="space-y-1 overflow-x-auto">
        {shelves.map((shelf) => (
          <div key={shelf} className="flex items-stretch gap-1 border-b-4 border-orange-400 pb-1">
            <span className="w-6 shrink-0 self-center font-mono text-slate-500">S{shelf}</span>
            <div
              className="grid flex-1 gap-1"
              style={{ gridTemplateColumns: `repeat(${bins}, minmax(5.5rem, 1fr))` }}
            >
              {Array.from({ length: bins }, (_, i) => {
                const slot = slots.find((s) => s.shelf === shelf && s.bin === i + 1);
                return (
                  <div
                    key={i}
                    role={slot && onPick ? "button" : undefined}
                    tabIndex={slot && onPick ? 0 : undefined}
                    onClick={slot && onPick ? () => onPick(slot.code) : undefined}
                    onKeyDown={slot && onPick ? (e) => e.key === "Enter" && onPick(slot.code) : undefined}
                    title={slot ? [slot.code, ...slot.contents].join("\n") : undefined}
                    className={`min-h-14 rounded border p-1.5 ${onPick ? "cursor-pointer " : ""}${
                      slot && slot.code === mark ? "ring-2 ring-red-600" : ""
                    } ${
                      slot?.checked
                        ? "border-green-500 bg-green-50"
                        : slot?.waiting
                          ? "border-dashed border-amber-500 bg-amber-50"
                          : slot?.loose
                            ? "bg-slate-200"
                            : "bg-slate-50"
                    }`}
                  >
                    <div className="font-mono text-[10px] text-slate-500">B{i + 1}</div>
                    {Boolean(slot?.checked) && (
                      <div className="font-semibold text-green-700">✓ {slot!.checked} box</div>
                    )}
                    {Boolean(slot?.waiting) && (
                      <div className="text-amber-700">{slot!.waiting} waiting</div>
                    )}
                    {slot?.contents.map((line) => (
                      <div key={line} className="truncate text-[10px] text-slate-700">
                        {line}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
