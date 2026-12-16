export function worldSeed(fallback) {
  const value = Number(location.hash.slice(1));
  const n =
    Number.isInteger(value) && value > 0 && value <= 4294967295
      ? value
      : fallback;
  history.replaceState(null, "", "#" + n);
  const button = document.createElement("button");
  button.textContent = `SEED ${n}  ⟳`;
  button.title = "Enter a seed or leave blank for a new world";
  button.style.cssText =
    "position:fixed;right:4vw;top:calc(4vw + 24px);z-index:5";
  button.onclick = () => {
    const value = prompt(
      "World seed (1–4294967295), or leave blank for random",
    );
    if (value === null) return;
    const id = value.trim()
      ? Number(value)
      : Math.floor(Math.random() * 4294967295) + 1;
    if (!Number.isInteger(id) || id < 1 || id > 4294967295)
      return alert("Enter a valid positive 32-bit integer.");
    location.hash = id;
    location.reload();
  };
  document.body.append(button);
  return n;
}
