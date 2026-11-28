// Surligneur de lecture sur les pages du bac à sable (option de l'extension, désactivée par défaut).
//
// Pendant que la voix « Lingago Hausa » lit l'écran, la ligne lue est éclairée et le mot
// prononcé est surligné. On utilise l'API « CSS Custom Highlight » : le texte de la page n'est
// ni modifié, ni déplacé, ni enveloppé — seul un calque de couleur est posé par le navigateur.

(() => {
  if (window.__lingagoHighlighter || !("highlights" in CSS)) return;
  window.__lingagoHighlighter = true;

  const style = document.createElement("style");
  style.textContent =
    "::highlight(lingago-word){background-color:#C9822B;color:#fff;text-decoration:underline}" +
    "::highlight(lingago-line){background-color:rgba(201,130,43,.22)}";
  (document.head || document.documentElement).append(style);

  let previous = null; // dernier nœud surligné : la lecture avance dans l'ordre de la page

  function visibleTextNodes() {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const p = node.parentElement;
        if (!p || !node.nodeValue.trim() || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION)$/u.test(p.tagName)) return NodeFilter.FILTER_REJECT;
        return p.getClientRects().length ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    while (walker.nextNode()) out.push(walker.currentNode);
    return out;
  }

  const common = (a, b) => {
    let n = 0;
    while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
    return n;
  };

  /** Trouve, dans la page, l'occurrence du mot qui correspond le mieux au passage lu. */
  function locate(text, index, length) {
    const word = text.slice(index, index + length);
    if (!word.trim()) return null;
    const after = text.slice(index, index + 40).split("\n")[0];
    const before = [...text.slice(Math.max(0, index - 40), index).split("\n").pop()].reverse().join("");
    const nodes = visibleTextNodes();
    const prevAt = previous ? nodes.indexOf(previous) : -1;
    let best = null;
    nodes.forEach((node, n) => {
      const value = node.nodeValue;
      for (let at = value.indexOf(word); at >= 0; at = value.indexOf(word, at + 1)) {
        let score = common(value.slice(at), after) * 2 + common([...value.slice(0, at)].reverse().join(""), before);
        if (prevAt >= 0 && n >= prevAt) score += 0.5; // à égalité, on avance dans la page
        if (!best || score > best.score) best = { node, at, score };
      }
    });
    return best && best.score >= Math.min(word.length, 3) ? best : null;
  }

  function clear() {
    CSS.highlights.delete("lingago-word");
    CSS.highlights.delete("lingago-line");
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.target !== "lingago-page") return;
    if (msg.type === "clear") {
      clear();
      previous = null;
      return;
    }
    if (msg.type !== "word") return;
    const hit = locate(msg.text, msg.charIndex, msg.length);
    if (!hit) return;
    previous = hit.node;
    const word = new Range();
    word.setStart(hit.node, hit.at);
    word.setEnd(hit.node, hit.at + msg.length);
    const line = new Range();
    line.selectNodeContents(hit.node);
    CSS.highlights.set("lingago-line", new Highlight(line));
    CSS.highlights.set("lingago-word", new Highlight(word));
    const rect = word.getBoundingClientRect();
    if (rect.top < 0 || rect.bottom > innerHeight) hit.node.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
})();
