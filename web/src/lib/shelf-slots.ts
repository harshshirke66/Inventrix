/** What sits in each shelf position of a rack, for drawing it on the maps. */
export interface ShelfSlot {
  code: string;
  /** 1-based, shelf 1 being the lowest. */
  shelf: number;
  bin: number;
  /** Boxes a worker has checked in here. */
  checked: number;
  /** Boxes booked here that nobody has checked in yet. */
  waiting: number;
  /** Stock without box barcodes. */
  loose: boolean;
  contents: string[];
}

interface BinWithStock {
  code: string;
  rack: string;
  shelf: string;
  bin: string;
  occupied: number;
  inventory: Array<{ quantity: number; product: { id: string; name: string } }>;
  boxes: Array<{ quantity: number; scannedAt: string | null; productId: string }>;
}

const position = (text: string) => Number(/\d+/.exec(text)?.[0] ?? 1);

export function slotsByRack(bins: BinWithStock[]): Record<string, ShelfSlot[]> {
  const racks: Record<string, ShelfSlot[]> = {};
  for (const b of bins) {
    const checked = b.boxes.filter((box) => box.scannedAt).length;
    const boxed = b.boxes.reduce((sum, box) => sum + box.quantity, 0);
    (racks[b.rack] ??= []).push({
      code: b.code,
      shelf: position(b.shelf),
      bin: position(b.bin),
      checked,
      waiting: b.boxes.length - checked,
      loose: b.occupied > boxed,
      contents: b.inventory
        .filter((i) => i.quantity > 0)
        .map((i) => `${i.product.name} × ${i.quantity}`),
    });
  }
  return racks;
}
