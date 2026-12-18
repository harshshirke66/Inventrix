/** Sends the labels to the printer from a hidden frame, one label per 50 × 30 mm page. */
export function printLabels(labels: string[]) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><title>Labels</title><style>
    @page { size: 50mm 30mm; margin: 0 }
    body { margin: 0; font-family: system-ui, sans-serif; text-align: center }
    .label { width: 50mm; height: 30mm; overflow: hidden; page-break-after: always;
      display: flex; flex-direction: column; justify-content: center; align-items: center }
    .name { font-size: 8pt; font-weight: 700; max-width: 46mm; white-space: nowrap; overflow: hidden }
    .meta { font-size: 6pt }
    svg { max-width: 46mm; height: 17mm }
  </style>${labels.map((label) => `<div class="label">${label}</div>`).join("")}`);
  doc.close();
  const view = frame.contentWindow!;
  view.onafterprint = () => frame.remove();
  view.focus();
  view.print();
}
