import { type Preview, preview, short } from "./preview.js";
import { sampleEnvelope } from "./sample.js";

const input = document.querySelector<HTMLTextAreaElement>("#envelope")!;
const output = document.querySelector<HTMLElement>("#result")!;

// Everything decoded is untrusted, so it only ever goes in as text.
function el(tag: string, text = "", className = ""): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function render(p: Preview): Node[] {
  const list = el("ol");
  for (const step of p.steps) {
    const item = el("li", step.text, step.warning ? "warn" : "");
    if (step.warning) item.append(el("strong", step.warning));
    if (step.approves.length > 0) {
      const calls = el("ul");
      calls.append(...step.approves.map((c) => el("li", c)));
      item.append(calls);
    }
    list.append(item);
  }
  const facts = el("dl");
  const rows: [string, string][] = [
    ["Account", short(p.source)],
    ["Highest fee", `${p.maxFee}, paid by ${short(p.feePayer)}`],
    ["Memo", p.memo || "none"],
    ["Expires", p.expires ? p.expires.toLocaleString() : "never"],
  ];
  for (const [name, value] of rows) facts.append(el("dt", name), el("dd", value));
  return [el("h2", `If you sign, ${p.steps.length === 1 ? "this happens" : `these ${p.steps.length} things happen`}`), list, facts];
}

function update(): void {
  if (input.value.trim() === "") return output.replaceChildren();
  try {
    output.replaceChildren(...render(preview(input.value)));
  } catch {
    output.replaceChildren(el("p", "That isn't a transaction I can read. Paste the whole base64 envelope.", "error"));
  }
}

input.addEventListener("input", update);
document.querySelector("#sample")!.addEventListener("click", () => {
  input.value = sampleEnvelope();
  update();
});
