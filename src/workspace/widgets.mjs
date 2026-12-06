export const byId = id => document.getElementById(id);

export function node(tag, text, attributes = {}) {
  const result = document.createElement(tag);
  if (text !== undefined && text !== null) result.textContent = text;
  for (const [key, value] of Object.entries(attributes)) result.setAttribute(key, value);
  return result;
}

export function button(text, callback, className = "") {
  const result = node("button", text, { type: "button", class: className });
  result.addEventListener("click", callback);
  return result;
}

export function field(kind, value, attributes = {}) {
  const result = node("input", null, { type: kind, ...attributes });
  result.value = value ?? "";
  return result;
}

export function label(text, input) {
  const result = node("label", text, { class: "ft-field" });
  result.append(input);
  return result;
}

export function select(options, value = "") {
  const result = node("select");
  populate(result, options, value);
  return result;
}

export function populate(select, options, value) {
  select.replaceChildren(...options.map(([id, title]) => new Option(title, id, false, String(id) === String(value))));
  select.disabled = !options.length;
}

export function table(columns, rows) {
  const wrapper = node("div", null, { class: "ft-wrap" });
  const result = node("table", null, { class: "ft-table" });
  wrapper.append(result);
  const headline = result.createTHead().insertRow();
  for (const item of columns) headline.append(node("th", item, { scope: "col" }));
  const records = result.createTBody();
  for (const row of rows) {
    const line = records.insertRow();
    for (const value of row) {
      const cell = line.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value ?? "—";
    }
  }
  return wrapper;
}

export function dialogTitle(dialog, title, description, close) {
  const frame = node("header", null, { class: "ft-heading" });
  const content = node("div");
  content.append(node("h2", title), node("p", description));
  frame.append(content, button("关闭", close ?? (() => dialog.close())));
  dialog.setAttribute("aria-label", title);
  dialog.replaceChildren(frame);
}

export function status(target, text, error = false) {
  target.textContent = text;
  target.dataset.error = String(error);
}

export function metric(title, text) {
  const view = node("div", null, { class: "ft-stat" });
  view.append(node("span", title), node("strong", text));
  return view;
}

export function save(name, content, mime) {
  const address = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = node("a", null, { download: name, href: address });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(address), 1500);
}

export function seconds(value) {
  return ((value ?? 0) / 1000).toFixed(3);
}

export function time(start, end) {
  return seconds(start) + "–" + seconds(end) + " 秒";
}
