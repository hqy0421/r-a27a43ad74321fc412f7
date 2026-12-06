import { outputPositions, sourceTime } from "../playback/cue-time.mjs";
import { button, dialogTitle, field, label, node, seconds, select, status, table, time } from "./widgets.mjs";

export function cueDesk(dialog, recording, draft, selected, choose) {
  const mode = select([["source", "用原带时刻查找"], ["output", "用成片时刻查找"]]);
  const timeValue = field("number", seconds(selected[0]), { min: 0, step: ".001", required: true });
  const form = node("form", null, { class: "ft-fields" });
  const notice = node("p", null, { role: "status" });
  const output = node("div");
  const submit = node("button", "查找位置", { type: "submit", class: "primary" });
  form.append(label("已知位置", mode), label("时刻（秒）", timeValue), submit);
  dialogTitle(dialog, "原带与成片位置换算", "核对同一段原带在成片中何处出现，可把位置送回剪辑台。");
  dialog.append(form, notice, output);

  function pick(start, end) {
    const first = Math.min(start, recording.durationMs - 1);
    const last = Math.min(recording.durationMs, Math.max(first + 1, end));
    dialog.close();
    choose(first, last);
  }

  function find() {
    const value = timeValue.valueAsNumber;
    const milliseconds = Math.round(value * 1000);
    try {
      if (mode.value === "output") {
        const result = sourceTime(recording, draft, milliseconds);
        if (!result) {
          status(notice, "该时刻处于成片终点。");
          output.replaceChildren();
          return;
        }
        const active = draft.cuts.find(row => row.id === result.id);
        status(notice, "成片 " + seconds(milliseconds) + " 秒对应原带 " + seconds(result.sourceMs) + " 秒。");
        output.replaceChildren(table(["摘录", "原带起止", "原带时刻", ""], [[
          result.id, time(active.start, active.end), seconds(result.sourceMs),
          button("定位这一时刻", () => pick(result.sourceMs, Math.min(active.end, result.sourceMs + 500))),
        ]]));
      } else {
        const rows = outputPositions(recording, draft, milliseconds);
        status(notice, rows.length ? "这个原带时刻出现在 " + rows.length + " 个成片位置。" : "成片未收录该原带时刻。");
        output.replaceChildren(...(rows.length ? [table(["摘录", "原带范围", "成片时刻", "成片范围", ""],
          rows.map(row => [row.cutId, time(row.start, row.end), seconds(row.output), time(row.outputStart, row.outputEnd),
            button("选中原带段", () => pick(row.start, row.end))]))] : []));
      }
    } catch (error) {
      output.replaceChildren();
      status(notice, error.message, true);
    }
  }
  mode.addEventListener("input", find);
  form.addEventListener("submit", event => { event.preventDefault(); find(); });
  find();
}
